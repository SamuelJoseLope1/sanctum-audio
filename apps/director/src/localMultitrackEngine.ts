export interface DetectedSection {
  id: string;
  label: string;
  startSec: number;
  endSec: number;
  energy: number;
}

export interface TrackAnalysisResult {
  bpm: number;
  timeSignature: '4/4' | '3/4';
  key: string;
  confidence: number;
  duration: number;
  sections: DetectedSection[];
  mixPeaks: number[];
}

export interface TrackRouteOption {
  id: string;
  label: string;
  kind: 'mono' | 'stereo';
  channels: number[];
}

export interface LocalTrackState {
  id: string;
  name: string;
  fileName: string;
  duration: number;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  routeId: string;
  isClickOrGuide: boolean;
  peaks: number[];
  meter: number;
}

export interface LocalEngineSnapshot {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  masterVolume: number;
  outputChannelCount: number;
  routes: TrackRouteOption[];
  tracks: LocalTrackState[];
  loop: { enabled: boolean; startSec: number; endSec: number };
  analysis: TrackAnalysisResult | null;
  lastError: string | null;
}

interface TrackRuntime {
  id: string;
  name: string;
  fileName: string;
  file: File;
  buffer: AudioBuffer;
  duration: number;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
  routeId: string;
  isClickOrGuide: boolean;
  peaks: number[];
  source: AudioBufferSourceNode | null;
  gainNode: GainNode | null;
  panNode: StereoPannerNode | null;
  analyserNode: AnalyserNode | null;
  downmixNode: GainNode | null;
  monoMerger: ChannelMergerNode | null;
  meterBuf: Uint8Array<ArrayBuffer> | null;
}

const AUDIO_EXT_RE = /\.(wav|mp3|flac|ogg|m4a|aac|webm|aif|aiff)$/i;
const CLICK_NAME_RE = /(click|metronom|guide|guia|guía|cue|count|clack)/i;
const KEY_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const NOTE_TO_SEMI: Record<string, number> = {
  C: 0, 'C#': 1, DB: 1, D: 2, 'D#': 3, EB: 3, E: 4,
  F: 5, 'F#': 6, GB: 6, G: 7, 'G#': 8, AB: 8, A: 9,
  'A#': 10, BB: 10, B: 11
};
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function isAudioFile(file: File): boolean {
  if (!file) return false;
  if (file.type && file.type.startsWith('audio/')) return true;
  return AUDIO_EXT_RE.test(file.name || '');
}

function cleanTrackName(fileName: string): string {
  return (fileName || 'Pista')
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Pista';
}

function parseKeyToSemitone(rawKey: string): number {
  const clean = (rawKey || 'C').trim().replace(/m$/i, '').toUpperCase();
  return NOTE_TO_SEMI[clean] ?? 0;
}

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/* ==== PAD AMBIENTAL WEB AUDIO 100% LOCAL ==== */
export class LocalPadPlayer {
  private getContext: () => AudioContext;
  private activeCtx: AudioContext | null = null;
  private volume = 0.65;
  private shimmer = 0.55;
  private filter = 0.62;
  private decay = 0.48;
  private currentGroup: {
    outGain: GainNode;
    shimmerGain: GainNode;
    lpFilter: BiquadFilterNode;
    oscs: OscillatorNode[];
  } | null = null;
  private currentKey: string | null = null;

  constructor(getContext: () => AudioContext) {
    this.getContext = getContext;
  }

  private cutoffHz(): number {
    const f = Math.max(0.05, Math.min(1, this.filter));
    return 260 + Math.pow(f, 1.45) * 3200;
  }

  public async play(key: string, fadeInSec = 1.5): Promise<void> {
    try {
      const ctx = this.getContext();
      this.activeCtx = ctx;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const targetKey = (key || 'C').trim();
      const prev = this.currentGroup;
      if (prev) {
        this.fadeOutGroup(ctx, prev, Math.min(1.1, Math.max(0.25, fadeInSec * 0.6)));
        this.currentGroup = null;
      }

      const semi = parseKeyToSemitone(targetKey);
      const baseRootMidi = semi >= 7 ? 36 + semi - 12 : 36 + semi; // C2..F#2 rango cálido

      const outGain = ctx.createGain();
      outGain.gain.setValueAtTime(0.0001, ctx.currentTime);

      const lpFilter = ctx.createBiquadFilter();
      lpFilter.type = 'lowpass';
      lpFilter.Q.value = 0.85;
      lpFilter.frequency.setValueAtTime(this.cutoffHz(), ctx.currentTime);

      const shimmerGain = ctx.createGain();
      shimmerGain.gain.setValueAtTime(Math.max(0, this.shimmer) * 0.34, ctx.currentTime);

      // LFO sutil para movimiento de filtro
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(lpFilter.frequency);

      lpFilter.connect(outGain);
      outGain.connect(ctx.destination);

      const oscs: OscillatorNode[] = [lfo];
      const addVoice = (midi: number, type: OscillatorType, gainVal: number, detuneCents: number, toShimmer = false) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.value = midiToFreq(midi);
        osc.detune.value = detuneCents;
        g.gain.value = gainVal;
        osc.connect(g);
        if (toShimmer) {
          g.connect(shimmerGain);
        } else {
          g.connect(lpFilter);
        }
        osc.start();
        oscs.push(osc);
      };

      shimmerGain.connect(lpFilter);

      // Sub + raíz cálida + quinta + octava/shimmer (armónico en mayor y menor)
      addVoice(baseRootMidi, 'sine', 0.28, 0);
      addVoice(baseRootMidi + 12, 'sawtooth', 0.12, -7);
      addVoice(baseRootMidi + 12, 'triangle', 0.18, 7);
      addVoice(baseRootMidi + 19, 'sawtooth', 0.09, -5);
      addVoice(baseRootMidi + 19, 'triangle', 0.13, 5);
      addVoice(baseRootMidi + 24, 'triangle', 0.16, 4, true);
      addVoice(baseRootMidi + 31, 'sine', 0.14, -4, true);

      lfo.start();

      const targetVol = Math.max(0.0001, Math.min(1.2, this.volume) * 0.55);
      const fade = Math.max(0.08, Number.isFinite(fadeInSec) ? fadeInSec : 1.5);
      outGain.gain.cancelScheduledValues(ctx.currentTime);
      outGain.gain.setValueAtTime(0.0001, ctx.currentTime);
      outGain.gain.linearRampToValueAtTime(targetVol, ctx.currentTime + fade);

      this.currentGroup = { outGain, shimmerGain, lpFilter, oscs };
      this.currentKey = targetKey;
      console.log(`[Sanctum LocalPad] Sonando pad en ${targetKey} (vol=${this.volume.toFixed(2)})`);
    } catch (err) {
      console.error('[Sanctum LocalPad] Error reproduciendo pad:', err);
    }
  }

  private fadeOutGroup(
    ctx: AudioContext,
    group: { outGain: GainNode; oscs: OscillatorNode[] },
    fadeSec: number
  ): void {
    const dur = Math.max(0.08, fadeSec);
    try {
      const now = ctx.currentTime;
      const cur = Math.max(0.0001, group.outGain.gain.value);
      group.outGain.gain.cancelScheduledValues(now);
      group.outGain.gain.setValueAtTime(cur, now);
      group.outGain.gain.linearRampToValueAtTime(0.0001, now + dur);
    } catch { /* noop */ }
    window.setTimeout(() => {
      for (const osc of group.oscs) {
        try { osc.stop(); } catch { /* noop */ }
        try { osc.disconnect(); } catch { /* noop */ }
      }
      try { group.outGain.disconnect(); } catch { /* noop */ }
    }, Math.ceil((dur + 0.12) * 1000));
  }

  public stop(fadeOutSec = 2.0): void {
    const group = this.currentGroup;
    const ctx = this.activeCtx;
    this.currentGroup = null;
    this.currentKey = null;
    if (!group || !ctx) return;
    const effFade = Math.max(0.15, (Number.isFinite(fadeOutSec) ? fadeOutSec : 2.0) * (0.45 + this.decay));
    this.fadeOutGroup(ctx, group, effFade);
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1.5, Number.isFinite(v) ? v : 0.65));
    if (this.currentGroup && this.activeCtx) {
      const now = this.activeCtx.currentTime;
      const target = Math.max(0.0001, this.volume * 0.55);
      try {
        this.currentGroup.outGain.gain.setTargetAtTime(target, now, 0.04);
      } catch {
        this.currentGroup.outGain.gain.value = target;
      }
    }
  }

  public configure(opts: { shimmer?: number; filter?: number; decay?: number; volume?: number }): void {
    if (typeof opts.shimmer === 'number') {
      this.shimmer = Math.max(0, Math.min(1, opts.shimmer));
      if (this.currentGroup && this.activeCtx) {
        try {
          this.currentGroup.shimmerGain.gain.setTargetAtTime(this.shimmer * 0.34, this.activeCtx.currentTime, 0.04);
        } catch { /* noop */ }
      }
    }
    if (typeof opts.filter === 'number') {
      this.filter = Math.max(0, Math.min(1, opts.filter));
      if (this.currentGroup && this.activeCtx) {
        try {
          this.currentGroup.lpFilter.frequency.setTargetAtTime(this.cutoffHz(), this.activeCtx.currentTime, 0.04);
        } catch { /* noop */ }
      }
    }
    if (typeof opts.decay === 'number') {
      this.decay = Math.max(0, Math.min(1, opts.decay));
    }
    if (typeof opts.volume === 'number') {
      this.setVolume(opts.volume);
    }
  }

  public getKey(): string | null {
    return this.currentKey;
  }
}

/* ==== CLICK / METRÓNOMO WEB AUDIO 100% LOCAL ==== */
export class LocalClickGuide {
  private getContext: () => AudioContext;
  private enabled = false;
  private volume = 0.7;
  private subdivision = 'QUARTER';
  private soundType = 'DIGITAL';
  private bpm = 120;
  private beatsPerBar = 4;
  private lastStep = -1;

  constructor(getContext: () => AudioContext) {
    this.getContext = getContext;
  }

  public configure(opts: {
    enabled?: boolean;
    volume?: number;
    subdivision?: string;
    soundType?: string;
    bpm?: number;
    timeSignature?: string;
  }): void {
    if (typeof opts.enabled === 'boolean') this.enabled = opts.enabled;
    if (typeof opts.volume === 'number') this.volume = Math.max(0, Math.min(1.5, opts.volume));
    if (typeof opts.subdivision === 'string') this.subdivision = opts.subdivision.toUpperCase();
    if (typeof opts.soundType === 'string') this.soundType = opts.soundType.toUpperCase();
    if (typeof opts.bpm === 'number' && opts.bpm > 20) this.bpm = Math.max(40, Math.min(260, opts.bpm));
    if (typeof opts.timeSignature === 'string') {
      const top = parseInt(opts.timeSignature.split('/')[0] || '4', 10);
      if (Number.isFinite(top) && top > 0 && top <= 16) this.beatsPerBar = top;
    }
  }

  public reset(): void {
    this.lastStep = -1;
  }

  public sync(songTimeSec: number, isPlaying: boolean): void {
    if (!this.enabled || !isPlaying || this.bpm <= 0) {
      this.lastStep = -1;
      return;
    }
    const subDiv =
      this.subdivision.includes('EIGHTH') || this.subdivision.includes('1/8') ? 2
      : this.subdivision.includes('TRIPLET') ? 3
      : this.subdivision.includes('SIXTEENTH') || this.subdivision.includes('1/16') ? 4
      : 1;
    const stepDur = (60 / this.bpm) / subDiv;
    const stepIdx = Math.floor(songTimeSec / stepDur);
    if (stepIdx === this.lastStep || stepIdx < 0) return;
    if (this.lastStep !== -1 && stepIdx - this.lastStep > 4) {
      this.lastStep = stepIdx;
      return;
    }
    this.lastStep = stepIdx;

    const isBeat = stepIdx % subDiv === 0;
    const beatInBar = Math.floor(stepIdx / subDiv) % this.beatsPerBar;
    const isAccent = isBeat && beatInBar === 0;
    this.triggerTick(isAccent, isBeat);
  }

  private triggerTick(isAccent: boolean, isBeat: boolean): void {
    try {
      const ctx = this.getContext();
      if (ctx.state !== 'running') return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const isWood = this.soundType.includes('WOOD') || this.soundType.includes('MADERA');
      const baseFreq = isAccent ? (isWood ? 1250 : 1600) : isBeat ? (isWood ? 880 : 1050) : 760;
      const level = this.volume * (isAccent ? 0.35 : isBeat ? 0.22 : 0.11);

      osc.type = isWood ? 'triangle' : 'square';
      osc.frequency.setValueAtTime(baseFreq, now);
      gain.gain.setValueAtTime(Math.max(0.0001, level), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } catch { /* noop */ }
  }
}

/* ==== ANÁLISIS DE AUDIO (BPM / TONALIDAD / SECCIONES) ==== */
function computePeaks(buffer: AudioBuffer, buckets = 360): number[] {
  const len = buffer.length;
  if (len <= 0) return [];
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const blockSize = Math.max(1, Math.floor(len / buckets));
  const out: number[] = new Array(buckets).fill(0);
  let maxVal = 0.001;

  for (let b = 0; b < buckets; b++) {
    const start = b * blockSize;
    if (start >= len) break;
    const end = Math.min(len, start + blockSize);
    const step = Math.max(1, Math.floor((end - start) / 64));
    let peak = 0;
    for (let i = start; i < end; i += step) {
      let s = Math.abs(ch0[i]);
      if (ch1) {
        const s1 = Math.abs(ch1[i]);
        if (s1 > s) s = s1;
      }
      if (s > peak) peak = s;
    }
    out[b] = peak;
    if (peak > maxVal) maxVal = peak;
  }

  const norm = maxVal > 0.05 ? maxVal : 1;
  return out.map((v) => Math.min(1, v / norm));
}

function corr(a: number[], b: number[]): number {
  let sumA = 0; let sumB = 0;
  for (let i = 0; i < 12; i++) { sumA += a[i]; sumB += b[i]; }
  const mA = sumA / 12; const mB = sumB / 12;
  let num = 0; let dA = 0; let dB = 0;
  for (let i = 0; i < 12; i++) {
    const da = a[i] - mA; const db = b[i] - mB;
    num += da * db; dA += da * da; dB += db * db;
  }
  const den = Math.sqrt(dA * dB);
  return den > 0 ? num / den : 0;
}

function estimateKeyFromBuffer(buffer: AudioBuffer): { key: string; confidence: number } {
  try {
    const sr = buffer.sampleRate;
    const ch0 = buffer.getChannelData(0);
    const start = Math.min(ch0.length, Math.floor(ch0.length * 0.25));
    const maxSamples = Math.min(ch0.length - start, Math.floor(sr * 18));
    if (maxSamples < sr * 2) return { key: 'C', confidence: 0.25 };

    const targetSr = 4000;
    const stride = Math.max(1, Math.floor(sr / targetSr));
    const effSr = sr / stride;
    const n = Math.min(16384, Math.floor(maxSamples / stride));
    if (n < 1024) return { key: 'C', confidence: 0.25 };

    const chroma = new Array<number>(12).fill(0);
    const segLen = 2048;
    const segCount = Math.max(1, Math.min(8, Math.floor(n / segLen)));

    for (let s = 0; s < segCount; s++) {
      const base = start + s * segLen * stride;
      for (let pc = 0; pc < 12; pc++) {
        let energy = 0;
        for (let oct = 2; oct <= 5; oct++) {
          const midi = 12 * (oct + 1) + pc;
          const freq = midiToFreq(midi);
          if (freq >= effSr * 0.45) continue;
          const omega = (2 * Math.PI * freq) / effSr;
          const coeff = 2 * Math.cos(omega);
          let q1 = 0; let q2 = 0;
          for (let i = 0; i < segLen; i++) {
            const idx = base + i * stride;
            const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (segLen - 1)));
            const sample = (idx < ch0.length ? ch0[idx] : 0) * win;
            const q0 = coeff * q1 - q2 + sample;
            q2 = q1; q1 = q0;
          }
          energy += q1 * q1 + q2 * q2 - q1 * q2 * coeff;
        }
        chroma[pc] += energy;
      }
    }

    let bestScore = -2; let secondScore = -2; let bestKey = 'C';
    for (let r = 0; r < 12; r++) {
      const rotated = Array.from({ length: 12 }, (_, i) => chroma[(i + r) % 12]);
      const maj = corr(rotated, MAJOR_PROFILE);
      if (maj > bestScore) { secondScore = bestScore; bestScore = maj; bestKey = KEY_NAMES[r]; }
      else if (maj > secondScore) { secondScore = maj; }
      const min = corr(rotated, MINOR_PROFILE);
      if (min > bestScore) { secondScore = bestScore; bestScore = min; bestKey = `${KEY_NAMES[r]}m`; }
      else if (min > secondScore) { secondScore = min; }
    }
    const conf = Math.max(0.25, Math.min(0.95, 0.45 + Math.max(0, bestScore) * 0.35 + Math.max(0, bestScore - secondScore) * 0.6));
    return { key: bestKey, confidence: conf };
  } catch {
    return { key: 'C', confidence: 0.2 };
  }
}

function estimateBpmFromBuffer(buffer: AudioBuffer): number {
  try {
    const sr = buffer.sampleRate;
    const ch0 = buffer.getChannelData(0);
    const start = Math.floor(ch0.length * 0.15);
    const span = Math.min(ch0.length - start, Math.floor(sr * 45));
    if (span < sr * 4) return 120;

    const hop = Math.max(1, Math.floor(sr / 100));
    const frames = Math.floor(span / hop);
    const env = new Float32Array(frames);
    let prev = 0;
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      const base = start + f * hop;
      const end = Math.min(ch0.length, base + hop);
      const step = Math.max(1, Math.floor((end - base) / 16));
      for (let i = base; i < end; i += step) {
        const v = ch0[i];
        sum += v * v;
      }
      const rms = Math.sqrt(sum);
      env[f] = Math.max(0, rms - prev);
      prev = rms;
    }

    let bestBpm = 120; let bestCorr = -1;
    const minLag = Math.floor((60 / 165) * 100);
    const maxLag = Math.ceil((60 / 68) * 100);
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0;
      const lim = frames - lag;
      for (let i = 0; i < lim; i++) c += env[i] * env[i + lag];
      const bpm = 6000 / lag;
      const weight = bpm >= 80 && bpm <= 145 ? 1.08 : 1.0;
      if (c * weight > bestCorr) { bestCorr = c * weight; bestBpm = bpm; }
    }
    return Math.max(60, Math.min(180, Math.round(bestBpm)));
  } catch {
    return 120;
  }
}

function buildSectionsFromPeaks(mixPeaks: number[], duration: number): DetectedSection[] {
  if (duration <= 0) return [];
  const labels = ['Intro', 'Verso 1', 'Coro', 'Verso 2', 'Puente', 'Coro Final', 'Outro'];
  const count = duration < 90 ? 4 : duration < 190 ? 5 : 6;
  const segDur = duration / count;
  const out: DetectedSection[] = [];
  for (let i = 0; i < count; i++) {
    const startSec = Math.round(i * segDur);
    const endSec = i === count - 1 ? Math.round(duration) : Math.round((i + 1) * segDur);
    const pStart = Math.floor((i / count) * mixPeaks.length);
    const pEnd = Math.max(pStart + 1, Math.floor(((i + 1) / count) * mixPeaks.length));
    let sum = 0;
    for (let p = pStart; p < pEnd && p < mixPeaks.length; p++) sum += mixPeaks[p];
    const energy = Math.min(1, sum / Math.max(1, pEnd - pStart));
    let label = labels[i % labels.length];
    if (i === 0) label = 'Intro';
    else if (i === count - 1) label = 'Outro';
    else if (energy > 0.62 && label.startsWith('Verso')) label = 'Coro';
    out.push({ id: `sec-${i + 1}`, label, startSec, endSec, energy });
  }
  return out;
}

/* ==== MOTOR PRINCIPAL LOCAL ==== */
export class LocalMultitrackEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private masterMeterBuf: Uint8Array<ArrayBuffer> | null = null;
  private multiMerger: ChannelMergerNode | null = null;
  private tracks: TrackRuntime[] = [];
  private routes: TrackRouteOption[] = [
    { id: 'stereo-1-2', label: 'Master L/R (1-2)', kind: 'stereo', channels: [0, 1] }
  ];
  private outputChannelCount = 2;
  private masterVolume = 0.92;
  private tempoMultiplier = 1.0;
  private isPlaying = false;
  private anchorCtxTime = 0;
  private anchorSongTime = 0;
  private pauseOffset = 0;
  private duration = 0;
  private mixPeaks: number[] = [];
  private loop = { enabled: false, startSec: 0, endSec: 0 };
  private analysis: TrackAnalysisResult | null = null;
  private lastError: string | null = null;
  private listeners = new Set<(snap: LocalEngineSnapshot) => void>();
  private tickTimer: number | null = null;

  public readonly padPlayer: LocalPadPlayer;
  public readonly clickGuide: LocalClickGuide;

  constructor() {
    this.padPlayer = new LocalPadPlayer(() => this.ensureContext());
    this.clickGuide = new LocalClickGuide(() => this.ensureContext());
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
        throw new Error('Este sistema no soporta Web Audio API.');
      }
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      this.masterAnalyser.smoothingTimeConstant = 0.65;
      this.masterMeterBuf = new Uint8Array(new ArrayBuffer(this.masterAnalyser.fftSize));
      this.masterGain.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);
      this.multiMerger = null;
    }
    return this.ctx;
  }

  private buildRoutes(maxCh: number): TrackRouteOption[] {
    const ch = Math.max(2, Math.min(32, Math.floor(maxCh || 2)));
    const list: TrackRouteOption[] = [
      { id: 'stereo-1-2', label: 'Master L/R (1-2)', kind: 'stereo', channels: [0, 1] },
      { id: 'mono-1', label: 'Salida 1 (L)', kind: 'mono', channels: [0] },
      { id: 'mono-2', label: 'Salida 2 (R)', kind: 'mono', channels: [1] }
    ];
    for (let c = 2; c < ch; c += 2) {
      if (c + 1 < ch) {
        list.push({ id: `stereo-${c + 1}-${c + 2}`, label: `Salidas ${c + 1}-${c + 2}`, kind: 'stereo', channels: [c, c + 1] });
      }
    }
    for (let c = 2; c < ch; c++) {
      list.push({ id: `mono-${c + 1}`, label: `Salida ${c + 1}`, kind: 'mono', channels: [c] });
    }
    return list;
  }

  public async refreshOutputs(): Promise<TrackRouteOption[]> {
    try {
      const ctx = this.ensureContext();
      const maxCh = Math.max(2, ctx.destination.maxChannelCount || 2);
      this.outputChannelCount = maxCh;
      this.routes = this.buildRoutes(maxCh);
    } catch {
      this.outputChannelCount = 2;
      this.routes = this.buildRoutes(2);
    }
    this.emit();
    return this.routes;
  }

  public subscribe(listener: (snap: LocalEngineSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => { this.listeners.delete(listener); };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => {
      try { fn(snap); } catch { /* noop */ }
    });
  }

  public getSnapshot(): LocalEngineSnapshot {
    return {
      isPlaying: this.isPlaying,
      currentTime: this.getCurrentTime(),
      duration: this.duration,
      masterVolume: this.masterVolume,
      outputChannelCount: this.outputChannelCount,
      routes: this.routes,
      tracks: this.tracks.map((t) => ({
        id: t.id,
        name: t.name,
        fileName: t.fileName,
        duration: t.duration,
        volume: t.volume,
        pan: t.pan,
        muted: t.muted,
        solo: t.solo,
        routeId: t.routeId,
        isClickOrGuide: t.isClickOrGuide,
        peaks: t.peaks,
        meter: this.readAnalyserLevel(t.analyserNode, t.meterBuf)
      })),
      loop: { ...this.loop },
      analysis: this.analysis,
      lastError: this.lastError
    };
  }

  private readAnalyserLevel(analyser: AnalyserNode | null, buf: Uint8Array<ArrayBuffer> | null): number {
    if (!this.isPlaying || !analyser || !buf) return 0;
    try {
      analyser.getByteTimeDomainData(buf);
      let max = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = Math.abs(buf[i] - 128) / 128;
        if (v > max) max = v;
      }
      return Math.min(1, max * 1.45);
    } catch {
      return 0;
    }
  }

  public getTrackMeters(): Record<string, number> {
    const out: Record<string, number> = {};
    if (!this.isPlaying) return out;
    for (const t of this.tracks) {
      out[t.id] = this.readAnalyserLevel(t.analyserNode, t.meterBuf);
    }
    return out;
  }

  public getMasterMeter(): number {
    return this.readAnalyserLevel(this.masterAnalyser, this.masterMeterBuf);
  }

  public getDuration(): number {
    return this.duration;
  }

  public getLoadedFiles(): File[] {
    return this.tracks.map((t) => t.file);
  }

  public getCurrentTime(): number {
    if (!this.isPlaying || !this.ctx) {
      return Math.max(0, Math.min(this.duration || 0, this.pauseOffset));
    }
    const elapsed = Math.max(0, this.ctx.currentTime - this.anchorCtxTime);
    const pos = this.anchorSongTime + elapsed * this.tempoMultiplier;
    return Math.max(0, Math.min(this.duration || pos, pos));
  }

  private rebuildMixPeaks(): void {
    const buckets = 520;
    if (this.tracks.length === 0 || this.duration <= 0) {
      this.mixPeaks = [];
      return;
    }
    const mix = new Array<number>(buckets).fill(0);
    let maxVal = 0.001;
    for (const t of this.tracks) {
      if (!t.peaks.length || t.duration <= 0) continue;
      for (let i = 0; i < buckets; i++) {
        const timeSec = (i / buckets) * this.duration;
        if (timeSec > t.duration) break;
        const pIdx = Math.min(t.peaks.length - 1, Math.floor((timeSec / t.duration) * t.peaks.length));
        mix[i] += t.peaks[pIdx] * t.volume;
        if (mix[i] > maxVal) maxVal = mix[i];
      }
    }
    this.mixPeaks = mix.map((v) => Math.min(1, v / maxVal));
  }

  private disconnectTrackNodes(t: TrackRuntime): void {
    if (t.source) {
      try { t.source.stop(); } catch { /* noop */ }
      try { t.source.disconnect(); } catch { /* noop */ }
      t.source = null;
    }
    const nodes: (AudioNode | null)[] = [t.gainNode, t.panNode, t.analyserNode, t.downmixNode, t.monoMerger];
    for (const n of nodes) {
      if (n) { try { n.disconnect(); } catch { /* noop */ } }
    }
    t.gainNode = null;
    t.panNode = null;
    t.analyserNode = null;
    t.downmixNode = null;
    t.monoMerger = null;
  }

  private wireTrackOutput(t: TrackRuntime): void {
    const ctx = this.ensureContext();
    if (!this.masterGain) return;

    if (!t.gainNode) t.gainNode = ctx.createGain();
    if (!t.panNode) t.panNode = ctx.createStereoPanner();
    if (!t.analyserNode) {
      t.analyserNode = ctx.createAnalyser();
      t.analyserNode.fftSize = 256;
      t.analyserNode.smoothingTimeConstant = 0.65;
      t.meterBuf = new Uint8Array(new ArrayBuffer(t.analyserNode.fftSize));
    }

    try { t.gainNode.disconnect(); } catch { /* noop */ }
    try { t.panNode.disconnect(); } catch { /* noop */ }
    try { t.analyserNode.disconnect(); } catch { /* noop */ }
    if (t.downmixNode) { try { t.downmixNode.disconnect(); } catch { /* noop */ } }
    if (t.monoMerger) { try { t.monoMerger.disconnect(); } catch { /* noop */ } }

    t.gainNode.connect(t.panNode);
    t.panNode.pan.value = Math.max(-1, Math.min(1, t.pan));
    t.panNode.connect(t.analyserNode);

    const route = this.routes.find((r) => r.id === t.routeId) || this.routes[0];
    const usesExtraChannels = route && route.channels.some((c) => c >= 2);

    if (route?.id === 'mono-1' || route?.id === 'mono-2') {
      const downmix = ctx.createGain();
      downmix.channelCount = 1;
      downmix.channelCountMode = 'explicit';
      downmix.channelInterpretation = 'speakers';
      const merger = ctx.createChannelMerger(2);
      t.analyserNode.connect(downmix);
      downmix.connect(merger, 0, route.id === 'mono-1' ? 0 : 1);
      merger.connect(this.masterGain);
      t.downmixNode = downmix;
      t.monoMerger = merger;
    } else if (usesExtraChannels && (ctx.destination.maxChannelCount || 2) > 2) {
      try {
        const maxCh = Math.min(32, ctx.destination.maxChannelCount);
        ctx.destination.channelCountMode = 'explicit';
        ctx.destination.channelCount = maxCh;
        if (!this.multiMerger) {
          this.multiMerger = ctx.createChannelMerger(maxCh);
          this.multiMerger.connect(ctx.destination);
        }
        const split = ctx.createChannelSplitter(2);
        t.analyserNode.connect(split);
        split.connect(this.multiMerger, 0, Math.min(maxCh - 1, route.channels[0]));
        if (route.kind === 'stereo') {
          split.connect(this.multiMerger, 1, Math.min(maxCh - 1, route.channels[1] ?? route.channels[0]));
        }
      } catch {
        t.analyserNode.connect(this.masterGain);
      }
    } else {
      t.analyserNode.connect(this.masterGain);
    }

    this.applyTrackGain(t);
  }

  private applyTrackGain(t: TrackRuntime): void {
    if (!t.gainNode || !this.ctx) return;
    const hasSolo = this.tracks.some((x) => x.solo);
    const audible = hasSolo ? t.solo && !t.muted : !t.muted;
    const target = audible ? Math.max(0, Math.min(1.5, t.volume)) : 0;
    try {
      t.gainNode.gain.setTargetAtTime(target, this.ctx.currentTime, 0.012);
    } catch {
      t.gainNode.gain.value = target;
    }
  }

  private applyAllGains(): void {
    for (const t of this.tracks) this.applyTrackGain(t);
  }

  public clearTracks(): void {
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.pauseOffset = 0;
    this.duration = 0;
    this.mixPeaks = [];
    this.analysis = null;
    this.lastError = null;
    this.clickGuide.reset();
    for (const t of this.tracks) this.disconnectTrackNodes(t);
    this.tracks = [];
    this.emit();
  }

  public async loadFiles(fileList: FileList | File[]): Promise<LocalTrackState[]> {
    const rawFiles = Array.from(fileList || []).filter(isAudioFile);
    if (rawFiles.length === 0) {
      this.lastError = 'No se detectaron archivos de audio válidos (.wav, .mp3, .flac, .ogg, .m4a, .aiff).';
      this.emit();
      return [];
    }

    this.clearTracks();
    const ctx = this.ensureContext();
    await this.refreshOutputs();

    const stamp = Date.now();
    const results = await Promise.allSettled(
      rawFiles.map(async (file, idx): Promise<TrackRuntime> => {
        const ab = await file.arrayBuffer();
        const buffer = await ctx.decodeAudioData(ab.slice(0));
        return {
          id: `trk-${stamp}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanTrackName(file.name),
          fileName: file.name,
          file,
          buffer,
          duration: buffer.duration,
          volume: 0.85,
          pan: 0,
          muted: false,
          solo: false,
          routeId: 'stereo-1-2',
          isClickOrGuide: CLICK_NAME_RE.test(file.name),
          peaks: computePeaks(buffer, 360),
          source: null,
          gainNode: null,
          panNode: null,
          analyserNode: null,
          downmixNode: null,
          monoMerger: null,
          meterBuf: null
        };
      })
    );

    const failed: string[] = [];
    for (let i = 0; i < results.length; i++) {
      const r = results[i];
      if (r.status === 'fulfilled') {
        this.tracks.push(r.value);
        this.wireTrackOutput(r.value);
      } else {
        failed.push(rawFiles[i].name);
        console.error('[Sanctum LocalEngine] Fallo decodificando', rawFiles[i].name, r.reason);
      }
    }

    this.duration = this.tracks.reduce((m, t) => Math.max(m, t.duration), 0);
    this.rebuildMixPeaks();
    this.applyAllGains();
    this.lastError = failed.length > 0 ? `No se pudo decodificar: ${failed.join(', ')}` : null;
    console.log(`[Sanctum LocalEngine] Cargadas ${this.tracks.length} pista(s), duracion=${this.duration.toFixed(2)}s`);
    this.emit();
    return this.getSnapshot().tracks;
  }

  private stopSourcesOnly(): void {
    if (this.tickTimer !== null) {
      window.clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    for (const t of this.tracks) {
      if (t.source) {
        try { t.source.stop(); } catch { /* noop */ }
        try { t.source.disconnect(); } catch { /* noop */ }
        t.source = null;
      }
    }
  }

  public async play(): Promise<boolean> {
    if (this.tracks.length === 0) {
      this.lastError = 'Primero carga tus stems de audio.';
      console.warn('[Sanctum LocalEngine] play() sin pistas cargadas.');
      this.emit();
      return false;
    }

    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      this.stopSourcesOnly();

      let startOffset = Math.max(0, this.pauseOffset);
      if (this.duration > 0 && startOffset >= this.duration - 0.05) {
        startOffset = 0;
        this.pauseOffset = 0;
      }

      const when = ctx.currentTime + 0.025;
      this.anchorCtxTime = when;
      this.anchorSongTime = startOffset;
      this.clickGuide.reset();
      let started = 0;

      for (const t of this.tracks) {
        if (!t.gainNode) this.wireTrackOutput(t);
        if (!t.gainNode || startOffset >= t.buffer.duration - 0.01) continue;
        const src = ctx.createBufferSource();
        src.buffer = t.buffer;
        src.playbackRate.value = this.tempoMultiplier;
        src.connect(t.gainNode);
        src.start(when, startOffset);
        t.source = src;
        started++;
      }

      if (started === 0) {
        this.isPlaying = false;
        this.pauseOffset = 0;
        this.emit();
        return false;
      }

      this.isPlaying = true;
      this.lastError = null;
      this.applyAllGains();
      console.log(`[Sanctum LocalEngine] Reproduciendo ${started} pista(s) desde ${startOffset.toFixed(2)}s (ctx=${ctx.state})`);

      this.tickTimer = window.setInterval(() => {
        if (!this.isPlaying) return;
        const pos = this.getCurrentTime();
        this.clickGuide.sync(pos, true);
        if (this.loop.enabled && this.loop.endSec > this.loop.startSec + 0.25 && pos >= this.loop.endSec) {
          this.seek(this.loop.startSec);
          return;
        }
        if (this.duration > 0 && pos >= this.duration - 0.03) {
          this.stop();
        }
      }, 20);

      this.emit();
      return true;
    } catch (err) {
      this.isPlaying = false;
      this.lastError = err instanceof Error ? err.message : String(err);
      console.error('[Sanctum LocalEngine] Error en play():', err);
      this.emit();
      return false;
    }
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.pauseOffset = this.getCurrentTime();
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.clickGuide.reset();
    this.emit();
  }

  public stop(): void {
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.pauseOffset = 0;
    this.clickGuide.reset();
    this.emit();
  }

  public seek(sec: number): void {
    const target = Math.max(0, Math.min(this.duration || 0, Number.isFinite(sec) ? sec : 0));
    this.pauseOffset = target;
    this.clickGuide.reset();
    if (this.isPlaying) {
      void this.play();
    } else {
      this.emit();
    }
  }

  public setTempoMultiplier(mult: number): void {
    const clamped = Math.max(0.5, Math.min(1.8, Number.isFinite(mult) ? mult : 1));
    if (this.isPlaying && this.ctx) {
      this.anchorSongTime = this.getCurrentTime();
      this.anchorCtxTime = this.ctx.currentTime;
      for (const t of this.tracks) {
        if (t.source) {
          try { t.source.playbackRate.setValueAtTime(clamped, this.ctx.currentTime); }
          catch { t.source.playbackRate.value = clamped; }
        }
      }
    }
    this.tempoMultiplier = clamped;
  }

  public setTrackVolume(trackId: string, vol: number): void {
    const t = this.tracks.find((x) => x.id === trackId);
    if (!t) return;
    t.volume = Math.max(0, Math.min(1.5, Number.isFinite(vol) ? vol : 0.85));
    this.applyTrackGain(t);
  }

  public setTrackPan(trackId: string, pan: number): void {
    const t = this.tracks.find((x) => x.id === trackId);
    if (!t) return;
    t.pan = Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0));
    if (t.panNode && this.ctx) {
      try { t.panNode.pan.setTargetAtTime(t.pan, this.ctx.currentTime, 0.01); }
      catch { t.panNode.pan.value = t.pan; }
    }
  }

  public setTrackMute(trackId: string, muted: boolean): void {
    const t = this.tracks.find((x) => x.id === trackId);
    if (!t) return;
    t.muted = Boolean(muted);
    this.applyTrackGain(t);
  }

  public setTrackSolo(trackId: string, solo: boolean): void {
    const t = this.tracks.find((x) => x.id === trackId);
    if (!t) return;
    t.solo = Boolean(solo);
    this.applyAllGains();
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1.5, Number.isFinite(vol) ? vol : 0.92));
    if (this.masterGain && this.ctx) {
      try { this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.012); }
      catch { this.masterGain.gain.value = this.masterVolume; }
    }
  }

  public setTrackRoute(trackId: string, routeId: string): void {
    const t = this.tracks.find((x) => x.id === trackId);
    if (!t) return;
    t.routeId = routeId;
    this.wireTrackOutput(t);
    this.emit();
  }

  public setLoop(enabled: boolean, startSec: number, endSec: number): void {
    const s = Math.max(0, startSec);
    const e = Math.min(this.duration || endSec, endSec);
    this.loop = { enabled: Boolean(enabled && e > s + 0.2), startSec: s, endSec: e };
    this.emit();
  }

  public clearLoop(): void {
    this.loop = { enabled: false, startSec: 0, endSec: 0 };
    this.emit();
  }

  public async analyzeLoadedTracks(): Promise<TrackAnalysisResult> {
    if (this.tracks.length === 0) {
      const empty: TrackAnalysisResult = {
        bpm: 120, timeSignature: '4/4', key: 'C', confidence: 0,
        duration: 0, sections: [], mixPeaks: []
      };
      this.analysis = empty;
      return empty;
    }

    const rhythmTrack = this.tracks.find((t) => /(click|drum|bater|perc|kick)/i.test(t.name)) || this.tracks[0];
    const harmonicTrack =
      this.tracks.find((t) => /(key|piano|pad|synth|guitar|bass|bajo|teclad)/i.test(t.name)) ||
      this.tracks.find((t) => !t.isClickOrGuide) ||
      this.tracks[0];

    const result: TrackAnalysisResult = {
      bpm: estimateBpmFromBuffer(rhythmTrack.buffer),
      timeSignature: '4/4',
      key: estimateKeyFromBuffer(harmonicTrack.buffer).key,
      confidence: estimateKeyFromBuffer(harmonicTrack.buffer).confidence,
      duration: this.duration,
      sections: buildSectionsFromPeaks(this.mixPeaks, this.duration),
      mixPeaks: this.mixPeaks
    };
    this.analysis = result;
    this.emit();
    return result;
  }

  public dispose(): void {
    this.stopSourcesOnly();
    this.isPlaying = false;
    this.padPlayer.stop(0.15);
    this.clickGuide.reset();
    for (const t of this.tracks) this.disconnectTrackNodes(t);
    this.tracks = [];
    this.listeners.clear();
  }
}