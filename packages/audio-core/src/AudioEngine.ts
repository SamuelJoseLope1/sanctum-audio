import {
  SongDTO,
  ArrangementDTO,
  SectionDTO,
  BusConfiguration,
  AutomationEventDTO,
  MidiCueDTO,
  calculateSemitoneShift
} from '@sanctum/shared';
import { offlineStorage } from './OfflineStorage';
import { ClickGuideEngine, ClickSoundType, SubdivisionType } from './ClickGuideEngine';
import { PadPlayerEngine, PadPresetType } from './PadPlayerEngine';
import { MIDIService } from './MIDIService';

interface LoadedTrackNode {
  trackId: string;
  name: string;
  buffer: AudioBuffer;
  source: AudioBufferSourceNode | null;
  gainNode: GainNode;
  panNode: StereoPannerNode;
  analyser: AnalyserNode;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  busId: string;
}

export interface EngineTelemetry {
  isPlaying: boolean;
  positionSeconds: number;
  durationSeconds: number;
  activeSectionId: string | null;
  loopSectionId: string | null;
  tempoMultiplier: number;
  semitoneShift: number;
  trackMeters: Record<string, number>; // Nivel RMS 0..1 por pista
  masterMeter: number;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private mergerNode: ChannelMergerNode | null = null;
  private busNodes: Map<string, { gain: GainNode; config: BusConfiguration }> = new Map();
  private masterAnalyser: AnalyserNode | null = null;

  private tracks: Map<string, LoadedTrackNode> = new Map();
  private currentSong: SongDTO | null = null;
  private currentArrangement: ArrangementDTO | null = null;

  private isPlaying = false;
  private startContextTime = 0;
  private pauseOffsetSeconds = 0;
  private tempoMultiplier = 1.0;
  private semitoneShift = 0;
  private loopSection: SectionDTO | null = null;

  private triggeredAutomations: Set<string> = new Set();
  private triggeredMidiCues: Set<string> = new Set();
  private lastSectionId: string | null = null;

  public clickGuide!: ClickGuideEngine;
  public padPlayer!: PadPlayerEngine;
  public midiService: MIDIService = new MIDIService();

  private onTelemetry?: (telemetry: EngineTelemetry) => void;
  private onSongEnded?: () => void;
  private rafId: number | null = null;

  async init(
    buses?: BusConfiguration[],
    onTelemetry?: (telemetry: EngineTelemetry) => void,
    onSongEnded?: () => void
  ) {
    this.onTelemetry = onTelemetry;
    this.onSongEnded = onSongEnded;

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: 'interactive' });

      // Habilitar salidas multicanal físicas si la interfaz USB/Thunderbolt tiene > 2 canales
      const maxChannels = Math.min(32, this.ctx.destination.maxChannelCount || 2);
      this.ctx.destination.channelCount = maxChannels;
      this.ctx.destination.channelInterpretation = 'discrete';

      this.mergerNode = this.ctx.createChannelMerger(maxChannels);
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;

      this.mergerNode.connect(this.masterAnalyser);
      this.mergerNode.connect(this.ctx.destination);

      const defaultBuses: BusConfiguration[] = buses && buses.length > 0 ? buses : [
        { id: 'bus-click', name: 'Click (Músicos)', outputChannelStart: 0, isStereo: false, volume: 1.0, muted: false },
        { id: 'bus-guide', name: 'Guía Vocal (Músicos)', outputChannelStart: 1, isStereo: false, volume: 1.0, muted: false },
        { id: 'bus-rhythm', name: 'Batería y Bajo (FOH)', outputChannelStart: 0, isStereo: true, volume: 1.0, muted: false },
        { id: 'bus-music', name: 'Instrumentos y Pads (FOH)', outputChannelStart: 0, isStereo: true, volume: 1.0, muted: false }
      ];

      this.configureBuses(defaultBuses);

      const clickBus = this.busNodes.get('bus-click')?.gain || this.mergerNode;
      const musicBus = this.busNodes.get('bus-music')?.gain || this.mergerNode;

      this.clickGuide = new ClickGuideEngine(this.ctx, clickBus);
      this.padPlayer = new PadPlayerEngine(this.ctx, musicBus);
      await this.midiService.init();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
  }

  configureBuses(buses: BusConfiguration[]) {
    if (!this.ctx || !this.mergerNode) return;
    this.busNodes.forEach((b) => {
      try { b.gain.disconnect(); } catch {}
    });
    this.busNodes.clear();

    const maxCh = this.ctx.destination.channelCount;

    for (const bus of buses) {
      const gain = this.ctx.createGain();
      gain.gain.value = bus.muted ? 0 : bus.volume;

      const splitter = this.ctx.createChannelSplitter(2);
      gain.connect(splitter);

      const chL = bus.outputChannelStart % maxCh;
      const chR = bus.isStereo ? (bus.outputChannelStart + 1) % maxCh : chL;

      splitter.connect(this.mergerNode, 0, chL);
      splitter.connect(this.mergerNode, 1, chR);

      this.busNodes.set(bus.id, { gain, config: bus });
    }
  }

  setBusVolume(busId: string, volume: number, muted: boolean) {
    const bus = this.busNodes.get(busId);
    if (bus && this.ctx) {
      bus.config.volume = volume;
      bus.config.muted = muted;
      bus.gain.gain.setTargetAtTime(muted ? 0 : volume, this.ctx.currentTime, 0.02);
    }
  }

  async loadSong(song: SongDTO, arrangementId?: string, scheduledKey?: string, scheduledBpm?: number) {
    if (!this.ctx) await this.init();
    this.stop();
    this.clearTracks();

    this.currentSong = song;
    this.currentArrangement =
      song.arrangements.find((a) => a.id === arrangementId) ||
      song.arrangements[0] ||
      null;

    const targetBpm = scheduledBpm || this.currentArrangement?.bpm || song.bpm || 120;
    const targetKey = scheduledKey || this.currentArrangement?.musicalKey || song.originalKey || 'C';

    this.tempoMultiplier = targetBpm / (song.bpm || 120);
    this.semitoneShift = calculateSemitoneShift(song.originalKey, targetKey);

    this.clickGuide.configure({
      bpm: targetBpm,
      timeSignature: this.currentArrangement?.timeSignature || song.timeSignature
    });

    // Descargar y decodificar todas las pistas en paralelo (desde caché offline o red)
    const decodePromises = song.tracks.map(async (track) => {
      const arrayBuffer = await offlineStorage.getAudioArrayBuffer(track.fileKey, track.fileUrl);
      const audioBuffer = await this.ctx!.decodeAudioData(arrayBuffer);

      const gainNode = this.ctx!.createGain();
      const panNode = this.ctx!.createStereoPanner();
      const analyser = this.ctx!.createAnalyser();
      analyser.fftSize = 128;

      gainNode.gain.value = track.defaultMuted ? 0 : track.defaultVolume;
      panNode.pan.value = track.defaultPan;

      gainNode.connect(panNode);
      panNode.connect(analyser);

      const targetBus = this.busNodes.get(track.busId)?.gain || this.mergerNode!;
      analyser.connect(targetBus);

      this.tracks.set(track.id, {
        trackId: track.id,
        name: track.name,
        buffer: audioBuffer,
        source: null,
        gainNode,
        panNode,
        analyser,
        volume: track.defaultVolume,
        pan: track.defaultPan,
        muted: track.defaultMuted,
        solo: track.defaultSolo,
        busId: track.busId
      });
    });

    await Promise.all(decodePromises);
    this.recomputeMuteSoloMatrix();
  }

  private clearTracks() {
    this.tracks.forEach((t) => {
      try {
        t.source?.stop();
        t.source?.disconnect();
        t.gainNode.disconnect();
        t.panNode.disconnect();
        t.analyser.disconnect();
      } catch {}
    });
    this.tracks.clear();
  }

  play(fromSeconds?: number, countInBars = 0) {
    if (!this.ctx || this.tracks.size === 0) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();

    if (this.isPlaying) {
      this.stopSourcesOnly();
    }

    const offset = fromSeconds !== undefined ? fromSeconds : this.pauseOffsetSeconds;
    const effectiveBpm = (this.currentSong?.bpm || 120) * this.tempoMultiplier;
    const beatSec = 60 / effectiveBpm;
    const countInSec = countInBars * 4 * beatSec;

    const hardwareStartTime = this.ctx.currentTime + 0.04 + countInSec;
    this.startContextTime = hardwareStartTime - offset / this.tempoMultiplier;
    this.isPlaying = true;
    this.triggeredAutomations.clear();
    this.triggeredMidiCues.clear();

    // Disparar todas las pistas simultáneamente con precisión de muestra
    this.tracks.forEach((track) => {
      const source = this.ctx!.createBufferSource();
      source.buffer = track.buffer;
      source.playbackRate.value = this.tempoMultiplier;
      // Compensación de afinación por semitonos (detune en cents: 100 cents = 1 semitono)
      source.detune.value = this.semitoneShift * 100;
      source.connect(track.gainNode);

      if (offset < track.buffer.duration) {
        source.start(hardwareStartTime, offset);
      }
      track.source = source;
    });

    this.clickGuide.configure({ bpm: effectiveBpm });
    this.clickGuide.start(this.ctx.currentTime + 0.04, countInBars);
    this.midiService.startMidiClock(effectiveBpm);

    this.startTelemetryLoop();
  }

  pause() {
    if (!this.isPlaying || !this.ctx) return;
    this.pauseOffsetSeconds = this.getCurrentPosition();
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.clickGuide.stop();
    this.midiService.stopMidiClock();
  }

  stop() {
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.pauseOffsetSeconds = this.currentSong?.trimStartSeconds || 0;
    this.loopSection = null;
    this.clickGuide.stop();
    this.midiService.stopMidiClock();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private stopSourcesOnly() {
    this.tracks.forEach((t) => {
      if (t.source) {
        try {
          t.source.stop();
          t.source.disconnect();
        } catch {}
        t.source = null;
      }
    });
  }

  seekTo(seconds: number) {
    const clamped = Math.max(0, Math.min(this.getDuration(), seconds));
    this.pauseOffsetSeconds = clamped;
    if (this.isPlaying) {
      this.play(clamped, 0);
    }
  }

  jumpToSection(sectionId: string) {
    const section = this.currentArrangement?.sections.find((s) => s.id === sectionId);
    if (!section) return;
    this.seekTo(section.startTime);
  }

  setSectionLoop(sectionId: string | null) {
    if (!sectionId) {
      this.loopSection = null;
      return;
    }
    this.loopSection = this.currentArrangement?.sections.find((s) => s.id === sectionId) || null;
  }

  setTempoMultiplier(multiplier: number) {
    const clamped = Math.max(0.5, Math.min(2.0, multiplier));
    if (this.isPlaying && this.ctx) {
      const currentPos = this.getCurrentPosition();
      this.tempoMultiplier = clamped;
      this.startContextTime = this.ctx.currentTime - currentPos / this.tempoMultiplier;
      this.tracks.forEach((t) => {
        if (t.source) t.source.playbackRate.setValueAtTime(this.tempoMultiplier, this.ctx!.currentTime);
      });
      const effectiveBpm = (this.currentSong?.bpm || 120) * this.tempoMultiplier;
      this.clickGuide.configure({ bpm: effectiveBpm });
    } else {
      this.tempoMultiplier = clamped;
    }
  }

  setSemitoneShift(semitones: number) {
    this.semitoneShift = Math.max(-12, Math.min(12, semitones));
    if (this.ctx) {
      this.tracks.forEach((t) => {
        if (t.source) t.source.detune.setValueAtTime(this.semitoneShift * 100, this.ctx!.currentTime);
      });
    }
  }

  setTrackVolume(trackId: string, volume: number) {
    const t = this.tracks.get(trackId);
    if (!t || !this.ctx) return;
    t.volume = Math.max(0, Math.min(1.2, volume));
    this.recomputeMuteSoloMatrix();
  }

  setTrackPan(trackId: string, pan: number) {
    const t = this.tracks.get(trackId);
    if (!t || !this.ctx) return;
    t.pan = Math.max(-1, Math.min(1, pan));
    t.panNode.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.015);
  }

  setTrackMute(trackId: string, muted: boolean) {
    const t = this.tracks.get(trackId);
    if (!t) return;
    t.muted = muted;
    this.recomputeMuteSoloMatrix();
  }

  setTrackSolo(trackId: string, solo: boolean) {
    const t = this.tracks.get(trackId);
    if (!t) return;
    t.solo = solo;
    this.recomputeMuteSoloMatrix();
  }

  private recomputeMuteSoloMatrix() {
    if (!this.ctx) return;
    const anySolo = Array.from(this.tracks.values()).some((t) => t.solo);
    this.tracks.forEach((t) => {
      const audible = anySolo ? t.solo : !t.muted;
      t.gainNode.gain.setTargetAtTime(audible ? t.volume : 0, this.ctx!.currentTime, 0.015);
    });
  }

  getCurrentPosition(): number {
    if (!this.isPlaying || !this.ctx) return this.pauseOffsetSeconds;
    return Math.max(0, (this.ctx.currentTime - this.startContextTime) * this.tempoMultiplier);
  }

  getDuration(): number {
    if (this.currentSong?.durationSeconds && this.currentSong.durationSeconds > 0) {
      return this.currentSong.durationSeconds;
    }
    let maxDur = 0;
    this.tracks.forEach((t) => {
      if (t.buffer.duration > maxDur) maxDur = t.buffer.duration;
    });
    return maxDur;
  }

  private startTelemetryLoop() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);

    const tick = () => {
      const pos = this.getCurrentPosition();
      const dur = this.getDuration();

      // 1. Verificar Loop de sección activo
      if (this.isPlaying && this.loopSection && pos >= this.loopSection.endTime) {
        this.seekTo(this.loopSection.startTime);
      }

      // 2. Detectar sección actual y disparar automatizaciones de entrada a sección
      const activeSection =
        this.currentArrangement?.sections.find((s) => pos >= s.startTime && pos < s.endTime) || null;

      if (activeSection && activeSection.id !== this.lastSectionId) {
        this.lastSectionId = activeSection.id;
        this.executeSectionAutomations(activeSection.id);
      }

      // 3. Disparar automatizaciones por tiempo exacto y MIDI Cues
      if (this.isPlaying && this.currentArrangement) {
        this.processTimelineEvents(pos);
      }

      // 4. Calcular medidores RMS por pista y master
      const trackMeters: Record<string, number> = {};
      const dataArr = new Uint8Array(64);
      this.tracks.forEach((t, id) => {
        t.analyser.getByteTimeDomainData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = (dataArr[i] - 128) / 128;
          sum += v * v;
        }
        trackMeters[id] = Math.min(1, Math.sqrt(sum / dataArr.length) * 3.2);
      });

      let masterMeter = 0;
      if (this.masterAnalyser) {
        this.masterAnalyser.getByteTimeDomainData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) {
          const v = (dataArr[i] - 128) / 128;
          sum += v * v;
        }
        masterMeter = Math.min(1, Math.sqrt(sum / dataArr.length) * 3.2);
      }

      this.onTelemetry?.({
        isPlaying: this.isPlaying,
        positionSeconds: pos,
        durationSeconds: dur,
        activeSectionId: activeSection?.id || null,
        loopSectionId: this.loopSection?.id || null,
        tempoMultiplier: this.tempoMultiplier,
        semitoneShift: this.semitoneShift,
        trackMeters,
        masterMeter
      });

      // 5. Fin de canción
      const effectiveEnd = this.currentSong?.trimEndSeconds && this.currentSong.trimEndSeconds > 0
        ? this.currentSong.trimEndSeconds
        : dur;

      if (this.isPlaying && effectiveEnd > 0 && pos >= effectiveEnd) {
        this.stop();
        this.onSongEnded?.();
        return;
      }

      if (this.isPlaying) {
        this.rafId = requestAnimationFrame(tick);
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private executeSectionAutomations(sectionId: string) {
    const autos = this.currentArrangement?.automations.filter(
      (a) => a.triggerType === 'SECTION_ENTER' && a.triggerSectionId === sectionId
    ) || [];
    autos.forEach((a) => this.applyAutomation(a));
  }

  private processTimelineEvents(posSeconds: number) {
    this.currentArrangement?.automations.forEach((auto) => {
      if (
        auto.triggerType === 'TIME' &&
        auto.triggerTime !== undefined &&
        posSeconds >= auto.triggerTime &&
        !this.triggeredAutomations.has(auto.id)
      ) {
        this.triggeredAutomations.add(auto.id);
        this.applyAutomation(auto);
      }
    });

    this.currentArrangement?.midiCues.forEach((cue) => {
      if (posSeconds >= cue.triggerTime && !this.triggeredMidiCues.has(cue.id)) {
        this.triggeredMidiCues.add(cue.id);
        this.midiService.sendCue(cue);
      }
    });
  }

  private applyAutomation(auto: AutomationEventDTO) {
    switch (auto.targetType) {
      case 'TRACK_VOLUME':
        if (auto.targetId) this.setTrackVolume(auto.targetId, auto.value);
        break;
      case 'TRACK_MUTE':
        if (auto.targetId) this.setTrackMute(auto.targetId, auto.value > 0.5);
        break;
      case 'PAD_KEY':
        if (auto.stringValue) this.padPlayer.play(auto.stringValue, 2.0);
        break;
      case 'PAD_ACTIVE':
        if (auto.value > 0.5) this.padPlayer.play(auto.stringValue || 'C', 1.5);
        else this.padPlayer.stop(2.0);
        break;
    }
  }
}

export const audioEngine = new AudioEngine();
