
import { faderPosToGain, type AudioChannelState } from './types';



interface ChannelBus {

  kind: 'mic' | 'line' | 'media';

  input: GainNode;

  trim: GainNode;

  low: BiquadFilterNode;

  mid: BiquadFilterNode;

  high: BiquadFilterNode;

  duck: GainNode;

  fader: GainNode;

  muteGate: GainNode;

  monGate: GainNode;

  analyser: AnalyserNode;

  streamSource: MediaStreamAudioSourceNode | null;

  stream: MediaStream | null;

}



class StreamAudioEngine {

  private ctx: AudioContext | null = null;

  private sinkId = 'default';

  private buses = new Map<string, ChannelBus>();

  private pgmSum: GainNode | null = null;

  private monSum: GainNode | null = null;

  private masterFader: GainNode | null = null;

  private limiter: DynamicsCompressorNode | null = null;

  private recDest: MediaStreamAudioDestinationNode | null = null;

  private analyserL: AnalyserNode | null = null;

  private analyserR: AnalyserNode | null = null;

  private lastMaster = 0.84;

  private autoDuckEnabled = true;

  private duckActive = false;

  private duckTimer: number | null = null;

  private duckBuf = new Float32Array(256);



  setSinkId(id: string) {

    this.sinkId = id || 'default';

    const c = this.ctx as { setSinkId?: (s: string) => Promise<void> } | null;

    if (c && typeof c.setSinkId === 'function') {

      c.setSinkId(this.sinkId).catch(() => {});

    }

  }



  setAutoDucking(enabled: boolean) {

    this.autoDuckEnabled = enabled;

    if (!enabled) {

      this.duckActive = false;

      this.applyDuckingGain(1);

    }

  }



  isDuckingActive() {

    return this.duckActive;

  }



  private applyDuckingGain(gainVal: number) {

    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    const tc = gainVal < 1 ? 0.06 : 0.35;

    for (const bus of this.buses.values()) {

      if (bus.kind === 'line' || bus.kind === 'media') {

        bus.duck.gain.setTargetAtTime(gainVal, now, tc);

      }

    }

  }



  ensureContext(): AudioContext | null {

    if (!this.ctx && typeof window !== 'undefined') {

      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

      if (!AC) return null;

      this.ctx = new AC();

      this.buildMaster();

      this.setSinkId(this.sinkId);

      this.startDuckMonitor();

    }

    if (this.ctx && this.ctx.state === 'suspended') {

      this.ctx.resume().catch(() => {});

    }

    return this.ctx;

  }



  private startDuckMonitor() {

    if (this.duckTimer !== null || typeof window === 'undefined') return;

    this.duckTimer = window.setInterval(() => {

      if (!this.autoDuckEnabled || !this.ctx) {

        this.duckActive = false;

        return;

      }

      const micBus = this.buses.get('ch-mic1');

      if (!micBus) return;

      const a = micBus.analyser;

      if (this.duckBuf.length !== a.fftSize) this.duckBuf = new Float32Array(a.fftSize);

      (a.getFloatTimeDomainData as (b: Float32Array) => void)(this.duckBuf);

      let sum = 0;

      for (let i = 0; i < this.duckBuf.length; i += 1) sum += this.duckBuf[i] * this.duckBuf[i];

      const rms = Math.sqrt(sum / this.duckBuf.length);

      const shouldDuck = rms > 0.035;

      if (shouldDuck !== this.duckActive) {

        this.duckActive = shouldDuck;

        this.applyDuckingGain(shouldDuck ? 0.26 : 1.0);

      }

    }, 65);

  }



  private buildMaster() {

    const ctx = this.ctx!;

    this.pgmSum = ctx.createGain();

    this.monSum = ctx.createGain();

    this.masterFader = ctx.createGain();

    this.masterFader.gain.value = faderPosToGain(this.lastMaster);



    this.limiter = ctx.createDynamicsCompressor();

    this.limiter.threshold.value = -6;

    this.limiter.knee.value = 12;

    this.limiter.ratio.value = 8;

    this.limiter.attack.value = 0.004;

    this.limiter.release.value = 0.14;



    this.recDest = ctx.createMediaStreamDestination();

    const split = ctx.createChannelSplitter(2);

    this.analyserL = ctx.createAnalyser();

    this.analyserL.fftSize = 256;

    this.analyserR = ctx.createAnalyser();

    this.analyserR.fftSize = 256;



    this.pgmSum.connect(this.masterFader);

    this.masterFader.connect(this.limiter);

    this.limiter.connect(this.recDest);

    this.limiter.connect(split);

    split.connect(this.analyserL, 0);

    split.connect(this.analyserR, 1);



    this.monSum.connect(ctx.destination);

  }



  private ensureBus(ch: AudioChannelState): ChannelBus | null {

    const ex = this.buses.get(ch.id);

    if (ex) return ex;

    const ctx = this.ensureContext();

    if (!ctx || !this.pgmSum || !this.monSum) return null;



    const input = ctx.createGain();

    const trim = ctx.createGain();

    const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 180;

    const mid = ctx.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1200; mid.Q.value = 1.1;

    const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 4800;

    const duck = ctx.createGain();

    const fader = ctx.createGain();

    const muteGate = ctx.createGain();

    const monGate = ctx.createGain();

    const analyser = ctx.createAnalyser(); analyser.fftSize = 256;



    input.connect(trim).connect(low).connect(mid).connect(high).connect(duck).connect(fader).connect(muteGate);

    muteGate.connect(analyser);

    analyser.connect(this.pgmSum);

    muteGate.connect(monGate).connect(this.monSum);



    const bus: ChannelBus = {

      kind: ch.kind, input, trim, low, mid, high, duck, fader, muteGate, monGate, analyser,

      streamSource: null, stream: null,

    };

    this.buses.set(ch.id, bus);

    return bus;

  }



  syncChannels(channels: AudioChannelState[]) {

    if (!this.ctx) return;

    const now = this.ctx.currentTime;

    const hasSolo = channels.some((c) => c.solo);

    for (const ch of channels) {

      const bus = this.ensureBus(ch);

      if (!bus) continue;

      const audible = hasSolo ? ch.solo && !ch.muted : !ch.muted;

      bus.trim.gain.setTargetAtTime(Math.pow(10, ch.gainDb / 20), now, 0.02);

      bus.low.gain.setTargetAtTime(ch.lowDb, now, 0.02);

      bus.mid.gain.setTargetAtTime(ch.midDb, now, 0.02);

      bus.high.gain.setTargetAtTime(ch.highDb, now, 0.02);

      bus.fader.gain.setTargetAtTime(faderPosToGain(ch.volume), now, 0.02);

      bus.muteGate.gain.setTargetAtTime(audible ? 1 : 0, now, 0.015);

      bus.monGate.gain.setTargetAtTime(audible && ch.monitor ? 1 : 0, now, 0.015);

    }

  }



  setMaster(vol: number) {

    this.lastMaster = vol;

    if (!this.ctx || !this.masterFader) return;

    this.masterFader.gain.setTargetAtTime(faderPosToGain(vol), this.ctx.currentTime, 0.02);

  }



  async attachInputToChannel(ch: AudioChannelState): Promise<boolean> {

    const ctx = this.ensureContext();

    const bus = this.ensureBus(ch);

    if (!ctx || !bus || !navigator.mediaDevices?.getUserMedia) return false;

    this.detachChannelInput(ch.id);

    try {

      const stream = await navigator.mediaDevices.getUserMedia({

        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },

        video: false,

      });

      const src = ctx.createMediaStreamSource(stream);

      src.connect(bus.input);

      bus.streamSource = src;

      bus.stream = stream;

      return true;

    } catch {

      return false;

    }

  }



  attachMediaStream(ch: AudioChannelState, stream: MediaStream) {

    const ctx = this.ensureContext();

    const bus = this.ensureBus(ch);

    if (!ctx || !bus || stream.getAudioTracks().length === 0) return;

    this.detachChannelInput(ch.id);

    const src = ctx.createMediaStreamSource(stream);

    src.connect(bus.input);

    bus.streamSource = src;

    bus.stream = null;

  }



  detachChannelInput(channelId: string) {

    const bus = this.buses.get(channelId);

    if (!bus) return;

    try { bus.streamSource?.disconnect(); } catch {}

    bus.stream?.getTracks().forEach((t) => t.stop());

    bus.streamSource = null;

    bus.stream = null;

  }



  triggerTestTone(ch: AudioChannelState) {

    const ctx = this.ensureContext();

    const bus = this.ensureBus(ch);

    if (!ctx || !bus) return;

    const now = ctx.currentTime;

    const osc = ctx.createOscillator();

    const env = ctx.createGain();

    osc.type = 'sine';

    osc.frequency.value = 1000;

    env.gain.setValueAtTime(0.0001, now);

    env.gain.linearRampToValueAtTime(0.16, now + 0.02);

    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    osc.connect(env).connect(bus.input);

    osc.start(now);

    osc.stop(now + 0.48);

  }



  getRecordingStream(): MediaStream | null {

    this.ensureContext();

    return this.recDest?.stream || null;

  }



  getChannelAnalyser = (id: string) => this.buses.get(id)?.analyser || null;

  getMasterAnalysers = () => ({ left: this.analyserL, right: this.analyserR });

}



export const streamAudio = new StreamAudioEngine();
