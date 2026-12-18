import { faderPosToGain, midiToFreq, type SynthLayer } from './constants';

interface LayerBus {
  lowEq: BiquadFilterNode; midEq: BiquadFilterNode; highEq: BiquadFilterNode;
  crusher: WaveShaperNode; fader: GainNode; muteGate: GainNode; analyser: AnalyserNode;
  pureSend: GainNode; spaceSend: GainNode; delaySend: GainNode; crusherOn: boolean;
}
interface DroneGraph {
  osc1: OscillatorNode; osc2: OscillatorNode; osc3: OscillatorNode; osc4: OscillatorNode;
  filter: BiquadFilterNode; shimmerGain: GainNode; gain: GainNode; analyser: AnalyserNode;
}
interface VoiceRecord {
  midi: number; layerId: string; env: GainNode; oscs: OscillatorNode[]; nodes: AudioNode[];
  release: number; released: boolean; sustained: boolean;
}
export interface SyncOptions { isSnapshot?: boolean; spillover?: boolean; paramsOnly?: boolean; }
export interface DroneParams { enabled: boolean; padIndex: number; level: number; brightness: number; shimmer: number; }

const MAX_VOICES = 72;
const hasMod = (l: SynthLayer, name: string) => l.modules.some((m) => m.name === name && m.active);
const makeCrush = () => {
  const c = new Float32Array(256);
  for (let i = 0; i < 256; i += 1) c[i] = Math.round(Math.tanh(((i * 2) / 255 - 1) * 1.65) * 10) / 10;
  return c;
};
function voicePreset(layer: SynthLayer) {
  const n = layer.name.toLowerCase();
  if (n.includes('bass')) return { osc: 'sawtooth' as OscillatorType, sub: 0.55, a: 0.008, d: 0.3, s: 0.72, r: 0.22, k: 0.28 };
  if (n.includes('string')) return { osc: 'sawtooth' as OscillatorType, sub: 0.24, a: 0.28, d: 0.45, s: 0.85, r: 1.05, k: 0.16 };
  if (n.includes('pad')) return { osc: 'sawtooth' as OscillatorType, sub: 0.34, a: 0.42, d: 0.8, s: 0.88, r: 1.85, k: 0.15 };
  if (n.includes('lead')) return { osc: 'square' as OscillatorType, sub: 0.18, a: 0.015, d: 0.22, s: 0.68, r: 0.28, k: 0.15 };
  return { osc: 'triangle' as OscillatorType, sub: 0.16, a: 0.007, d: 1.3, s: 0.26, r: 0.48, k: 0.26 };
}

class ConsoleAudioEngine {
  private ctx: AudioContext | null = null;
  private sinkId = 'default';
  private buses = new Map<string, LayerBus>();
  private voices: VoiceRecord[] = [];
  private arpTimers = new Map<string, number>();
  private masterBus: GainNode | null = null;
  private masterFader: GainNode | null = null;
  private masterTone: BiquadFilterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private pureVerb: ConvolverNode | null = null;
  private spaceVerb: ConvolverNode | null = null;
  private delayNode: DelayNode | null = null;
  private drone: DroneGraph | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private bypassCurve = new Float32Array([-1, 1]);
  private crushCurve = makeCrush();
  private lastMaster = 0.85;
  private lastTone = 0.9;

  setSinkId(id: string) {
    this.sinkId = id || 'default';
    const c = this.ctx as { setSinkId?: (s: string) => Promise<void> } | null;
    if (c && typeof c.setSinkId === 'function') c.setSinkId(this.sinkId).catch(() => {});
  }

  ensureContext(): AudioContext | null {
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.initGraph();
      this.setSinkId(this.sinkId);
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private toneHz = (t: number) => 240 * Math.pow(18500 / 240, Math.min(1, Math.max(0, t)));

  private makeIR(dur: number, exp: number, damp: number) {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * dur);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = ir.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i += 1) {
        lp = lp * damp + (Math.random() * 2 - 1) * (1 - damp);
        d[i] = lp * Math.pow(1 - i / len, exp);
      }
    }
    return ir;
  }

  private initGraph() {
    const ctx = this.ctx!;
    this.masterBus = ctx.createGain();
    this.masterBus.gain.value = 0.85;
    this.masterFader = ctx.createGain();
    this.masterFader.gain.value = faderPosToGain(this.lastMaster);
    this.masterTone = ctx.createBiquadFilter();
    this.masterTone.type = 'lowpass';
    this.masterTone.Q.value = 0.5;
    this.masterTone.frequency.value = this.toneHz(this.lastTone);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -9; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.008; comp.release.value = 0.16;
    const split = ctx.createChannelSplitter(2);
    this.analyserL = ctx.createAnalyser(); this.analyserL.fftSize = 256;
    this.analyserR = ctx.createAnalyser(); this.analyserR.fftSize = 256;
    this.masterBus.connect(this.masterFader).connect(this.masterTone).connect(comp).connect(ctx.destination);
    comp.connect(split); split.connect(this.analyserL, 0); split.connect(this.analyserR, 1);

    const nLen = Math.floor(ctx.sampleRate * 0.2);
    this.noiseBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const nd = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nLen; i += 1) nd[i] = Math.random() * 2 - 1;

    this.pureVerb = ctx.createConvolver(); this.pureVerb.buffer = this.makeIR(2.2, 2.5, 0.48);
    const pRet = ctx.createGain(); pRet.gain.value = 0.45;
    this.pureVerb.connect(pRet).connect(this.masterBus);

    this.spaceVerb = ctx.createConvolver(); this.spaceVerb.buffer = this.makeIR(4.0, 1.9, 0.36);
    const sRet = ctx.createGain(); sRet.gain.value = 0.52;
    this.spaceVerb.connect(sRet).connect(this.masterBus);

    this.delayNode = ctx.createDelay(1.2); this.delayNode.delayTime.value = 0.38;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const dm = ctx.createBiquadFilter(); dm.type = 'lowpass'; dm.frequency.value = 2800;
    const dRet = ctx.createGain(); dRet.gain.value = 0.5;
    this.delayNode.connect(dm); dm.connect(fb).connect(this.delayNode); dm.connect(dRet).connect(this.masterBus);

    const mix = ctx.createGain(); mix.gain.value = 0.25;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 1.2; filter.frequency.value = 720;
    const shimmerGain = ctx.createGain(); shimmerGain.gain.value = 0.08;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
    const rev = ctx.createGain(); rev.gain.value = 0.58;
    const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.detune.value = -5;
    const osc2 = ctx.createOscillator(); osc2.type = 'triangle';
    const osc3 = ctx.createOscillator(); osc3.type = 'sine';
    const osc4 = ctx.createOscillator(); osc4.type = 'sawtooth'; osc4.detune.value = 7;
    const g1 = ctx.createGain(); g1.gain.value = 0.34;
    const g2 = ctx.createGain(); g2.gain.value = 0.28;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.1;
    const lfoD = ctx.createGain(); lfoD.gain.value = 120;
    lfo.connect(lfoD).connect(filter.frequency);
    osc1.connect(g1).connect(mix); osc2.connect(g2).connect(mix);
    osc3.connect(shimmerGain).connect(mix); osc4.connect(shimmerGain);
    mix.connect(filter).connect(gain); gain.connect(analyser).connect(this.masterBus);
    gain.connect(rev).connect(this.spaceVerb);
    [43, 50, 55, 62].forEach((m, idx) => [osc1, osc2, osc3, osc4][idx].frequency.value = midiToFreq(m));
    osc1.start(); osc2.start(); osc3.start(); osc4.start(); lfo.start();
    this.drone = { osc1, osc2, osc3, osc4, filter, shimmerGain, gain, analyser };
  }

  private ensureBus(layer: SynthLayer): LayerBus | null {
    const ex = this.buses.get(layer.id);
    if (ex) return ex;
    if (!this.ctx || !this.masterBus || !this.pureVerb || !this.spaceVerb || !this.delayNode) return null;
    const ctx = this.ctx;
    const lowEq = ctx.createBiquadFilter(); lowEq.type = 'lowshelf'; lowEq.frequency.value = 250;
    const midEq = ctx.createBiquadFilter(); midEq.type = 'peaking'; midEq.frequency.value = 1200; midEq.Q.value = 1;
    const highEq = ctx.createBiquadFilter(); highEq.type = 'highshelf'; highEq.frequency.value = 4000;
    const crusher = ctx.createWaveShaper();
    const fader = ctx.createGain();
    const muteGate = ctx.createGain(); muteGate.gain.value = 1;
    const analyser = ctx.createAnalyser(); analyser.fftSize = 256;
    const pureSend = ctx.createGain(); const spaceSend = ctx.createGain(); const delaySend = ctx.createGain();
    lowEq.connect(midEq).connect(highEq).connect(crusher).connect(fader).connect(muteGate).connect(analyser).connect(this.masterBus);
    fader.connect(pureSend).connect(this.pureVerb);
    fader.connect(spaceSend).connect(this.spaceVerb);
    fader.connect(delaySend).connect(this.delayNode);
    const bus: LayerBus = { lowEq, midEq, highEq, crusher, fader, muteGate, analyser, pureSend, spaceSend, delaySend, crusherOn: false };
    this.updateBus(bus, layer, ctx.currentTime);
    this.buses.set(layer.id, bus);
    return bus;
  }

  private updateBus(bus: LayerBus, l: SynthLayer, now: number) {
    bus.lowEq.gain.setTargetAtTime(l.lowDb, now, 0.02);
    bus.midEq.gain.setTargetAtTime(l.midDb, now, 0.02);
    bus.highEq.gain.setTargetAtTime(l.highDb, now, 0.02);
    bus.fader.gain.setTargetAtTime(faderPosToGain(l.volume), now, 0.025);
    const wantC = hasMod(l, 'Bitcrusher');
    if (wantC !== bus.crusherOn) {
      (bus.crusher as { curve: Float32Array | null }).curve = wantC ? this.crushCurve : this.bypassCurve;
      bus.crusherOn = wantC;
    }
    bus.pureSend.gain.setTargetAtTime(hasMod(l, 'Pure Verb') ? l.reverbMix * 0.9 : 0, now, 0.03);
    bus.spaceSend.gain.setTargetAtTime(hasMod(l, 'Space Verb') ? Math.max(0.35, l.reverbMix) * 0.95 : hasMod(l, 'Shimmer') ? 0.3 : 0, now, 0.03);
    bus.delaySend.gain.setTargetAtTime(hasMod(l, 'Delay') ? 0.38 : 0, now, 0.03);
  }

  setMaster(p: { volume?: number; tone?: number }) {
    if (p.volume !== undefined) this.lastMaster = p.volume;
    if (p.tone !== undefined) this.lastTone = p.tone;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterFader && p.volume !== undefined) this.masterFader.gain.setTargetAtTime(faderPosToGain(p.volume), now, 0.02);
    if (this.masterTone && p.tone !== undefined) this.masterTone.frequency.setTargetAtTime(this.toneHz(p.tone), now, 0.025);
  }

  syncLayers(layers: SynthLayer[], opts: SyncOptions = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const hasSolo = layers.some((l) => l.solo);
    const ids = new Set(layers.map((l) => l.id));
    for (const [id, bus] of this.buses.entries()) {
      if (!ids.has(id)) {
        const ring = this.voices.some((v) => v.layerId === id);
        if (!ring || (opts.isSnapshot && !opts.spillover)) {
          bus.muteGate.gain.setTargetAtTime(0, now, 0.02);
          if (opts.isSnapshot && !opts.spillover) this.voices.filter((v) => v.layerId === id && !v.released).forEach((v) => this.release(v, true));
          if (!ring) {
            this.buses.delete(id);
            window.setTimeout(() => { try { bus.lowEq.disconnect(); bus.midEq.disconnect(); bus.highEq.disconnect(); bus.crusher.disconnect(); bus.fader.disconnect(); bus.muteGate.disconnect(); bus.analyser.disconnect(); bus.pureSend.disconnect(); bus.spaceSend.disconnect(); bus.delaySend.disconnect(); } catch {} }, 180);
          }
        }
      }
    }
    for (const l of layers) {
      const bus = this.ensureBus(l);
      if (!bus) continue;
      const audible = hasSolo ? l.solo && !l.muted : !l.muted;
      if (!(opts.isSnapshot && opts.spillover && !audible)) this.updateBus(bus, l, now);
      if (opts.paramsOnly) continue;
      if (opts.isSnapshot && opts.spillover) {
        if (audible) bus.muteGate.gain.setTargetAtTime(1, now, 0.015);
      } else {
        bus.muteGate.gain.setTargetAtTime(audible ? 1 : 0, now, 0.015);
        if (!audible && opts.isSnapshot && !opts.spillover) this.voices.filter((v) => v.layerId === l.id && !v.released).forEach((v) => this.release(v, true));
      }
    }
  }

  setDrone(p: DroneParams) {
    if (!p.enabled && !this.ctx) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.drone) return;
    const now = ctx.currentTime;
    const b = 36 + (((p.padIndex % 12) + 12) % 12);
    this.drone.osc1.frequency.setTargetAtTime(midiToFreq(b), now, 0.25);
    this.drone.osc2.frequency.setTargetAtTime(midiToFreq(b + 7), now, 0.25);
    this.drone.osc3.frequency.setTargetAtTime(midiToFreq(b + 12), now, 0.25);
    this.drone.osc4.frequency.setTargetAtTime(midiToFreq(b + 19), now, 0.25);
    this.drone.filter.frequency.setTargetAtTime(180 + (p.brightness / 100) * 2600, now, 0.12);
    this.drone.shimmerGain.gain.setTargetAtTime(0.02 + (p.shimmer / 100) * 0.45, now, 0.12);
    this.drone.gain.gain.setTargetAtTime(p.enabled ? p.level * 0.78 : 0, now, p.enabled ? 0.32 : 0.42);
  }

  getLayerAnalyser = (id: string) => this.buses.get(id)?.analyser || null;
  getMasterAnalysers = () => ({ left: this.analyserL, right: this.analyserR });
  getDroneAnalyser = () => this.drone?.analyser || null;

  noteOn(midi: number, velocity: number, layers: SynthLayer[], bpm = 71) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const hasSolo = layers.some((l) => l.solo);
    for (const l of layers) {
      if (!(hasSolo ? l.solo && !l.muted : !l.muted)) continue;
      if (midi < l.minNote || midi > l.maxNote) continue;
      const bus = this.ensureBus(l);
      if (!bus) continue;
      this.updateBus(bus, l, ctx.currentTime);
      bus.muteGate.gain.setTargetAtTime(1, ctx.currentTime, 0.01);
      const vel = Math.max(0.1, Math.min(1, velocity));
      this.playLayer(midi, vel, l, bus, true);
      if (hasMod(l, 'Arpeggiator')) {
        const key = `${midi}:${l.id}`;
        this.clearArp(key);
        let step = 0;
        const ms = Math.max(110, Math.round(60000 / Math.max(40, bpm) / 2));
        this.arpTimers.set(key, window.setInterval(() => {
          step = (step + 1) % 3;
          this.playLayer(midi + (step === 1 ? 7 : step === 2 ? 12 : 0), vel * 0.72, l, bus, false);
        }, ms));
      }
    }
  }

  noteOff(midi: number, sustain: boolean) {
    for (const k of Array.from(this.arpTimers.keys())) if (k.startsWith(`${midi}:`)) this.clearArp(k);
    if (!this.ctx) return;
    for (const v of this.voices) if (v.midi === midi && !v.released) {
      if (sustain) v.sustained = true; else this.release(v, false);
    }
  }

  releaseSustained() {
    if (!this.ctx) return;
    for (const v of this.voices) if (v.sustained && !v.released) { v.sustained = false; this.release(v, false); }
  }

  allNotesOff() {
    for (const k of Array.from(this.arpTimers.keys())) this.clearArp(k);
    if (!this.ctx) return;
    for (const v of [...this.voices]) this.release(v, true);
  }

  private clearArp(k: string) {
    const id = this.arpTimers.get(k);
    if (id !== undefined) { window.clearInterval(id); this.arpTimers.delete(k); }
  }

  private playLayer(baseMidi: number, vel: number, l: SynthLayer, bus: LayerBus, holdable: boolean) {
    const tr = Math.max(0, Math.min(127, baseMidi + l.transposeSemitones));
    this.spawn(baseMidi, tr, vel, l, bus, holdable);
    if (hasMod(l, 'Octave Up')) this.spawn(baseMidi, Math.min(127, tr + 12), vel * 0.55, l, bus, holdable);
  }

  private spawn(origin: number, played: number, vel: number, l: SynthLayer, bus: LayerBus, holdable: boolean) {
    const ctx = this.ctx!;
    while (this.voices.length >= MAX_VOICES) { const old = this.voices.shift(); if (old) this.release(old, true); }
    const p = voicePreset(l);
    const now = ctx.currentTime;
    const freq = midiToFreq(played);
    const nodes: AudioNode[] = [];
    const oscs: OscillatorNode[] = [];
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, now); env.connect(bus.lowEq); nodes.push(env);
    const addOsc = (type: OscillatorType, f: number, gv: number, det = 0) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, now);
      if (det) o.detune.setValueAtTime(det, now);
      const g = ctx.createGain(); g.gain.value = gv;
      o.connect(g).connect(env); o.start(now); oscs.push(o); nodes.push(o, g);
    };
    const ch = hasMod(l, 'Chorus');
    addOsc(p.osc, freq, 0.72, ch ? -8 : 0);
    if (ch) addOsc(p.osc, freq, 0.45, 9);
    else if (p.osc === 'sawtooth') addOsc('triangle', freq, 0.35, 5);
    addOsc('sine', freq * 0.5, p.sub);
    if (hasMod(l, 'Shimmer')) addOsc('sine', freq * 2, 0.24, 3);
    if (p.osc === 'triangle' && this.noiseBuf) {
      const ns = ctx.createBufferSource(); ns.buffer = this.noiseBuf;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = Math.min(4600, freq * 3.5 + 750);
      const ng = ctx.createGain(); ng.gain.setValueAtTime(vel * 0.12, now); ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      ns.connect(nf).connect(ng).connect(env); ns.start(now); ns.stop(now + 0.045); nodes.push(ns, nf, ng);
    }
    const peak = Math.max(0.01, vel * p.k);
    env.gain.linearRampToValueAtTime(peak, now + p.a);
    env.gain.setTargetAtTime(Math.max(0.0001, peak * p.s), now + p.a, p.d / 3);
    const rec: VoiceRecord = { midi: origin, layerId: l.id, env, oscs, nodes, release: p.r, released: false, sustained: false };
    this.voices.push(rec);
    if (!holdable) window.setTimeout(() => this.release(rec, false), 140);
  }

  private release(v: VoiceRecord, fast: boolean) {
    if (!this.ctx || v.released) return;
    v.released = true;
    const now = this.ctx.currentTime;
    const rel = fast ? 0.035 : v.release;
    try { v.env.gain.cancelScheduledValues(now); v.env.gain.setTargetAtTime(0, now, rel / 4.2); } catch {}
    v.oscs.forEach((o) => { try { o.stop(now + rel + 0.08); } catch {} });
    window.setTimeout(() => {
      this.voices = this.voices.filter((x) => x !== v);
      v.nodes.forEach((n) => { try { n.disconnect(); } catch {} });
    }, Math.ceil((rel + 0.14) * 1000));
  }
}
export const consoleEngine = new ConsoleAudioEngine();