import { CHROMATIC_SCALE } from '@sanctum/shared';

const KEY_FREQUENCIES: Record<string, number> = {
  'C': 130.81,
  'Db': 138.59,
  'D': 146.83,
  'Eb': 155.56,
  'E': 164.81,
  'F': 174.61,
  'F#': 185.00,
  'G': 196.00,
  'Ab': 207.65,
  'A': 220.00,
  'Bb': 233.08,
  'B': 246.94
};

export type PadPresetType = 'WARM_SHIMMER' | 'ANALOG_WORSHIP' | 'DEEP_FOUNDATION' | 'CUSTOM_BUFFER';

export class PadPlayerEngine {
  private ctx: AudioContext;
  private outputGain: GainNode;
  private activeNodes: { stop: (fadeSec: number) => void } | null = null;
  private isPlaying = false;
  private currentKey = 'C';
  private volume = 0.45;
  private preset: PadPresetType = 'WARM_SHIMMER';
  private customBuffers: Map<string, AudioBuffer> = new Map();

  constructor(ctx: AudioContext, destinationNode: AudioNode) {
    this.ctx = ctx;
    this.outputGain = ctx.createGain();
    this.outputGain.gain.value = this.volume;
    this.outputGain.connect(destinationNode);
  }

  setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1.2, vol));
    this.outputGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.08);
  }

  setPreset(preset: PadPresetType) {
    this.preset = preset;
    if (this.isPlaying) {
      this.play(this.currentKey, 1.5);
    }
  }

  loadCustomPadBuffer(key: string, buffer: AudioBuffer) {
    const cleanKey = key.replace('m', '');
    this.customBuffers.set(cleanKey, buffer);
  }

  play(key: string, crossfadeSeconds = 2.0) {
    const cleanKey = key.replace('m', '');
    this.currentKey = cleanKey;

    if (this.activeNodes) {
      this.activeNodes.stop(crossfadeSeconds);
      this.activeNodes = null;
    }

    this.isPlaying = true;
    const now = this.ctx.currentTime;

    // Si el usuario cargó un pad personalizado para esta tonalidad, reproducirlo en loop continuo
    const customBuf = this.customBuffers.get(cleanKey);
    if (customBuf) {
      const source = this.ctx.createBufferSource();
      source.buffer = customBuf;
      source.loop = true;

      const voiceGain = this.ctx.createGain();
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.linearRampToValueAtTime(1.0, now + crossfadeSeconds);

      source.connect(voiceGain);
      voiceGain.connect(this.outputGain);
      source.start(now);

      this.activeNodes = {
        stop: (fadeOutSec: number) => {
          const t = this.ctx.currentTime;
          voiceGain.gain.cancelScheduledValues(t);
          voiceGain.gain.setValueAtTime(voiceGain.gain.value, t);
          voiceGain.gain.linearRampToValueAtTime(0.0001, t + fadeOutSec);
          setTimeout(() => {
            try { source.stop(); source.disconnect(); } catch {}
          }, fadeOutSec * 1000 + 100);
        }
      };
      return;
    }

    // Síntesis multi-oscilador cálida (Fundamental + Quinta + Octava + Shimmer filtrado)
    const rootFreq = KEY_FREQUENCIES[cleanKey] || KEY_FREQUENCIES['C'];
    const ratios = this.preset === 'DEEP_FOUNDATION'
      ? [0.5, 1.0, 1.498, 2.0]
      : this.preset === 'ANALOG_WORSHIP'
      ? [1.0, 1.003, 1.498, 2.0, 2.996]
      : [1.0, 1.498, 2.0, 2.004, 3.0];

    const voiceGain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this.preset === 'WARM_SHIMMER' ? 920 : 680, now);
    filter.Q.value = 1.2;

    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(0.85, now + crossfadeSeconds);

    filter.connect(voiceGain);
    voiceGain.connect(this.outputGain);

    const oscillators: OscillatorNode[] = ratios.map((ratio, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(rootFreq * ratio, now);
      osc.detune.setValueAtTime((idx - 2) * 4, now);
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.16 / ratios.length;
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(now);
      return osc;
    });

    this.activeNodes = {
      stop: (fadeOutSec: number) => {
        const t = this.ctx.currentTime;
        voiceGain.gain.cancelScheduledValues(t);
        voiceGain.gain.setValueAtTime(voiceGain.gain.value, t);
        voiceGain.gain.linearRampToValueAtTime(0.0001, t + fadeOutSec);
        setTimeout(() => {
          oscillators.forEach((osc) => {
            try { osc.stop(); osc.disconnect(); } catch {}
          });
        }, fadeOutSec * 1000 + 100);
      }
    };
  }

  stop(fadeOutSeconds = 2.5) {
    this.isPlaying = false;
    if (this.activeNodes) {
      this.activeNodes.stop(fadeOutSeconds);
      this.activeNodes = null;
    }
  }

  getState() {
    return {
      isPlaying: this.isPlaying,
      currentKey: this.currentKey,
      volume: this.volume,
      preset: this.preset
    };
  }
}
