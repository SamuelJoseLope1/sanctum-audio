export interface DetectedSection {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  energy: number;
}

export interface KeyCandidate {
  key: string;
  score: number;
  label: string;
}

export interface FilenameHints {
  bpm?: number;
  key?: string;
  timeSignature?: string;
}

export interface AnalysisResult {
  title: string;
  artist: string;
  bpm: number;
  bpmConfidence: number;
  bpmCandidates: number[];
  bpmSource: string;
  timeSignature: string;
  timeSigConfidence: number;
  originalKey: string;
  keyConfidence: number;
  keyCandidates: KeyCandidate[];
  keySource: string;
  sections: DetectedSection[];
  durationSeconds: number;
  filenameHints: FilenameHints;
  mode: 'AUTO' | 'MANUAL';
}

export const KEY_ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const SOLFEGE_MAP: Record<string, string> = {
  C: 'Do', 'C#': 'Do#', Db: 'Reb', D: 'Re', 'D#': 'Re#', Eb: 'Mib',
  E: 'Mi', F: 'Fa', 'F#': 'Fa#', Gb: 'Solb', G: 'Sol', 'G#': 'Sol#',
  Ab: 'Lab', A: 'La', 'A#': 'La#', Bb: 'Sib', B: 'Si'
};

const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#'
};

// Perfiles tonales Krumhansl-Schmuckler
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export function formatKeySolfege(key: string): string {
  const clean = (key || 'C').trim();
  const isMinor = clean.endsWith('m');
  const root = isMinor ? clean.slice(0, -1) : clean;
  const sol = SOLFEGE_MAP[root] || root;
  return isMinor ? `${sol}m` : sol;
}

export function normalizeKeyString(key: string): string {
  const clean = (key || 'C').trim();
  const m = /^([A-Ga-g])([#b]?)(m?)$/.exec(clean);
  if (!m) return 'C';
  const root = m[1].toUpperCase() + (m[2] || '');
  const mapped = FLAT_TO_SHARP[root] || root;
  return mapped + (m[3] || '');
}

function isClickOrGuideName(name: string): boolean {
  return /\b(click|metro|metronomo|guide|guia|cue|cues|count|conteo|slate)\b/i.test(name.replace(/[_-]/g, ' '));
}

function isClickName(name: string): boolean {
  return /\b(click|metro|metronomo)\b/i.test(name.replace(/[_-]/g, ' '));
}

function isPercussionName(name: string): boolean {
  return /\b(drum|drums|bateria|kick|bombo|snare|caja|tarola|perc|percusion|clap|hat|hh|hihat|tom|toms|cymbal|platillo|shaker|loop)\b/i.test(name.replace(/[_-]/g, ' '));
}

export function parseFilenameHints(rawName: string): FilenameHints {
  const base = rawName.replace(/\.[^.]+$/, '');
  const hints: FilenameHints = {};

  const bpmMatch =
    /\b([5-9]\d|1\d\d|200)\s*bpm\b/i.exec(base) ||
    /\bbpm\s*[:\-_ ]?\s*([5-9]\d|1\d\d|200)\b/i.exec(base);
  if (bpmMatch) hints.bpm = parseInt(bpmMatch[1], 10);

  const tsMatch = /\b(3\/4|4\/4|6\/8|2\/4)\b/.exec(base);
  if (tsMatch) hints.timeSignature = tsMatch[1];

  const keyMatch =
    /(?:\b(?:key|tono|tonalidad)\s*[:\-_ ]?\s*([A-G][#b]?m?)\b)/i.exec(base) ||
    /[\[\(]\s*([A-G][#b]?m?)\s*[\]\)]/.exec(base) ||
    /-\s*([A-G][#b]?m?)\s*$/.exec(base);
  if (keyMatch) hints.key = normalizeKeyString(keyMatch[1]);

  return hints;
}

export function extractCommonTitle(names: string[]): string {
  if (!names.length) return 'Secuencia Local';
  const cleaned = names.map((n) =>
    n
      .replace(/\.[^.]+$/, '')
      .replace(/[\s\-_]+(click|guide|guia|cue|cues|drums?|bateria|bass|bajo|keys?|piano|teclado|synth|pads?|eg|ag|gtr|guitar|guitars|vox|vocals?|voces|bgv|loop|perc|percussion|track|stem|master|mix|stereo)\b.*$/i, '')
      .replace(/[\s\-_]+(key|tono)\s+[A-G][#b]?m?\b/i, '')
      .replace(/[\s\-_]+\d{2,3}\s*bpm\b/i, '')
      .replace(/[_\-]+/g, ' ')
      .trim()
  ).filter(Boolean);

  if (!cleaned.length) return names[0].replace(/\.[^.]+$/, '');
  if (cleaned.length === 1) return cleaned[0];

  // Prefijo comun por palabras si coinciden varias pistas
  const firstWords = cleaned[0].split(/\s+/);
  let commonLen = firstWords.length;
  for (let i = 1; i < cleaned.length; i++) {
    const words = cleaned[i].split(/\s+/);
    let j = 0;
    while (j < commonLen && j < words.length && words[j].toLowerCase() === firstWords[j].toLowerCase()) {
      j++;
    }
    commonLen = j;
  }
  if (commonLen >= 1) {
    return firstWords.slice(0, commonLen).join(' ');
  }
  return cleaned[0];
}

function mixBufferToMono(buf: AudioBuffer, targetArr: Float32Array, step: number, weight: number) {
  const ch0 = buf.getChannelData(0);
  const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : null;
  const maxOut = Math.min(targetArr.length, Math.floor(ch0.length / step));
  for (let i = 0; i < maxOut; i++) {
    const base = i * step;
    let sum = 0;
    for (let k = 0; k < step; k++) {
      const idx = base + k;
      sum += ch1 ? 0.5 * (ch0[idx] + ch1[idx]) : ch0[idx];
    }
    targetArr[i] += (sum / step) * weight;
  }
}

function normalizePeak(arr: Float32Array) {
  let max = 0;
  for (let i = 0; i < arr.length; i++) {
    const a = Math.abs(arr[i]);
    if (a > max) max = a;
  }
  if (max > 1e-5) {
    const inv = 1 / max;
    for (let i = 0; i < arr.length; i++) arr[i] *= inv;
  }
}

export function detectBpmAndMeter(
  signal: Float32Array,
  effSr: number,
  isClickSource: boolean
): { bpm: number; bpmConfidence: number; bpmCandidates: number[]; timeSignature: string; timeSigConfidence: number } {
  const hop = Math.max(16, Math.round(effSr * 0.01)); // ~100 fps
  const fps = effSr / hop;
  const totalFrames = Math.floor(signal.length / hop);

  if (totalFrames < 400) {
    return { bpm: 120, bpmConfidence: 20, bpmCandidates: [120], timeSignature: '4/4', timeSigConfidence: 30 };
  }

  // Envolvente de energia con enfasis transitorio (sin borrar el click)
  const flux = new Float32Array(totalFrames);
  let prevSample = 0;
  let prevLog = 0;
  for (let f = 0; f < totalFrames; f++) {
    const base = f * hop;
    let e = 0;
    for (let j = 0; j < hop; j++) {
      const s = signal[base + j];
      const v = isClickSource ? s : (s - 0.85 * prevSample);
      prevSample = s;
      e += v * v;
    }
    const rms = Math.sqrt(e / hop);
    const logE = Math.log1p(80 * rms);
    const diff = logE - prevLog;
    flux[f] = diff > 0 ? diff : 0;
    prevLog = logE;
  }

  // Sustraer promedio local (adaptive whitening)
  const onset = new Float32Array(totalFrames);
  const rad = 12;
  let winSum = 0;
  for (let i = 0; i < Math.min(totalFrames, rad); i++) winSum += flux[i];
  for (let f = 0; f < totalFrames; f++) {
    if (f + rad < totalFrames) winSum += flux[f + rad];
    if (f - rad - 1 >= 0) winSum -= flux[f - rad - 1];
    const lo = Math.max(0, f - rad);
    const hi = Math.min(totalFrames - 1, f + rad);
    const avg = winSum / (hi - lo + 1);
    const val = flux[f] - avg * (isClickSource ? 0.65 : 0.9);
    onset[f] = val > 0 ? val : 0;
  }

  // Ventana activa de hasta 90s para maxima precision y velocidad
  const maxWin = Math.min(totalFrames, Math.round(fps * 90));
  let startFrame = 0;
  if (totalFrames > maxWin) {
    let bestE = -1;
    const stride = Math.round(fps * 10);
    for (let s = 0; s + maxWin <= totalFrames; s += stride) {
      let sum = 0;
      for (let i = s; i < s + maxWin; i += 4) sum += onset[i];
      if (sum > bestE) { bestE = sum; startFrame = s; }
    }
  }
  const win = onset.subarray(startFrame, startFrame + maxWin);
  const wLen = win.length;

  const acAt = (lagFloat: number): number => {
    const lag = Math.round(lagFloat);
    if (lag <= 1 || lag >= wLen - 10) return 0;
    let sum = 0;
    const count = wLen - lag;
    for (let i = 0; i < count; i++) {
      sum += win[i] * win[i + lag];
    }
    return sum / count;
  };

  const minLag = Math.max(10, Math.round((fps * 60) / 190));
  const maxLag = Math.min(Math.floor(wLen / 3), Math.round((fps * 60) / 55));

  const rawScores = new Float32Array(maxLag + 2);
  const weightedScores = new Float32Array(maxLag + 2);
  let meanWeighted = 0;
  let countLags = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    const r = acAt(lag);
    rawScores[lag] = r;
    const bpmCand = (fps * 60) / lag;
    const prior = isClickSource
      ? 1.0
      : Math.exp(-0.5 * Math.pow(Math.log2(bpmCand / 108) / 0.88, 2));
    const w = r * prior;
    weightedScores[lag] = w;
    meanWeighted += w;
    countLags++;
  }
  meanWeighted = countLags > 0 ? meanWeighted / countLags : 1e-6;

  let bestLag = minLag;
  let bestScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (weightedScores[lag] > bestScore) {
      bestScore = weightedScores[lag];
      bestLag = lag;
    }
  }

  // Refinamiento parabolico alrededor del pico
  const y1 = weightedScores[Math.max(minLag, bestLag - 1)];
  const y2 = weightedScores[bestLag];
  const y3 = weightedScores[Math.min(maxLag, bestLag + 1)];
  const denom = 2 * (2 * y2 - y1 - y3);
  const delta = Math.abs(denom) > 1e-9 ? Math.max(-0.5, Math.min(0.5, (y3 - y1) / denom)) : 0;
  const refinedLag = bestLag + delta;

  const detectedBpm = Math.max(50, Math.min(195, Math.round((fps * 60) / refinedLag)));
  const ratio = bestScore / Math.max(1e-6, meanWeighted);
  const bpmConfidence = Math.round(Math.max(25, Math.min(99, (ratio - 1.0) * 32)));

  // Candidatos (incluyendo mitad/doble tiempo para baladas tipo Way Maker 68 / 136)
  const candSet = new Set<number>([detectedBpm]);
  if (Math.round(detectedBpm / 2) >= 54) candSet.add(Math.round(detectedBpm / 2));
  if (detectedBpm * 2 <= 190) candSet.add(detectedBpm * 2);

  // Segundo pico independiente
  let secLag = -1;
  let secScore = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (Math.abs(lag - bestLag) < Math.max(3, Math.round(bestLag * 0.12))) continue;
    if (weightedScores[lag] > secScore) {
      secScore = weightedScores[lag];
      secLag = lag;
    }
  }
  if (secLag > 0) candSet.add(Math.round((fps * 60) / secLag));

  const bpmCandidates = Array.from(candSet).filter((v) => v >= 50 && v <= 195).slice(0, 4);

  // Deteccion de compas: 4/4 vs 3/4 vs 6/8
  const beatLag = (fps * 60) / detectedBpm;
  const s3 = acAt(beatLag * 3);
  const s4 = acAt(beatLag * 4);
  const sub2 = acAt(beatLag / 2);
  const sub3 = (acAt(beatLag / 3) + acAt((beatLag * 2) / 3)) * 0.5;

  let timeSignature = '4/4';
  let timeSigConfidence = 70;
  if (s3 > s4 * 1.15 && s3 > 0) {
    timeSignature = '3/4';
    timeSigConfidence = Math.round(Math.min(95, 55 + ((s3 / Math.max(1e-6, s4)) - 1.1) * 80));
  } else if (sub3 > sub2 * 1.18 && sub3 > 0) {
    timeSignature = '6/8';
    timeSigConfidence = Math.round(Math.min(95, 55 + ((sub3 / Math.max(1e-6, sub2)) - 1.12) * 80));
  } else {
    timeSigConfidence = Math.round(Math.max(45, Math.min(96, 62 + (s4 / Math.max(1e-6, s3) - 1) * 45)));
  }

  return { bpm: detectedBpm, bpmConfidence, bpmCandidates, timeSignature, timeSigConfidence };
}

function pearsonCorr(a: number[], b: number[]): number {
  const n = a.length;
  let sumA = 0, sumB = 0;
  for (let i = 0; i < n; i++) { sumA += a[i]; sumB += b[i]; }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let num = 0, denA = 0, denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const den = Math.sqrt(denA * denB);
  return den > 1e-9 ? num / den : 0;
}

export function detectKey(
  signal: Float32Array,
  effSr: number
): { originalKey: string; keyConfidence: number; keyCandidates: KeyCandidate[] } {
  // Submuestrear a ~5512 Hz para un Goertzel rapidisimo con resolucion ~2.7 Hz
  const dec = Math.max(1, Math.round(effSr / 5512));
  const sr = effSr / dec;
  const dLen = Math.floor(signal.length / dec);
  const sig = dec === 1 ? signal : new Float32Array(dLen);
  if (dec > 1) {
    for (let i = 0; i < dLen; i++) {
      let sum = 0;
      const b = i * dec;
      for (let k = 0; k < dec; k++) sum += signal[b + k];
      sig[i] = sum / dec;
    }
  }

  const N = 2048;
  if (dLen < N * 2) {
    return { originalKey: 'C', keyConfidence: 20, keyCandidates: [{ key: 'C', score: 0, label: 'C / Do' }] };
  }

  const hann = new Float32Array(N);
  for (let n = 0; n < N; n++) hann[n] = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (N - 1)));

  // Precalcular coeficientes Goertzel de C2 (MIDI 36) a B5 (MIDI 83)
  const freqs: { pitchClass: number; coeff: number; weight: number }[] = [];
  for (let midi = 36; midi <= 83; midi++) {
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    if (f >= sr * 0.45) continue;
    const omega = (2 * Math.PI * f) / sr;
    freqs.push({
      pitchClass: midi % 12,
      coeff: 2 * Math.cos(omega),
      weight: midi < 48 ? 1.25 : midi < 72 ? 1.0 : 0.72
    });
  }

  const numWindows = Math.min(40, Math.max(8, Math.floor((dLen - N) / N)));
  const stride = Math.max(1, Math.floor((dLen - N) / numWindows));

  // Estimar RMS global para ignorar ventanas silenciosas
  const winRms: number[] = [];
  let maxRms = 0;
  for (let w = 0; w < numWindows; w++) {
    const start = w * stride;
    let e = 0;
    for (let i = 0; i < N; i += 4) {
      const s = sig[start + i];
      e += s * s;
    }
    const r = Math.sqrt(e / (N / 4));
    winRms.push(r);
    if (r > maxRms) maxRms = r;
  }

  const chroma = new Array(12).fill(0);
  const frame = new Float32Array(N);
  let usedWindows = 0;

  for (let w = 0; w < numWindows; w++) {
    if (winRms[w] < maxRms * 0.08) continue;
    usedWindows++;
    const start = w * stride;
    for (let i = 0; i < N; i++) frame[i] = sig[start + i] * hann[i];

    for (let fi = 0; fi < freqs.length; fi++) {
      const { pitchClass, coeff, weight } = freqs[fi];
      let s0 = 0, s1 = 0, s2 = 0;
      for (let i = 0; i < N; i++) {
        s0 = frame[i] + coeff * s1 - s2;
        s2 = s1;
        s1 = s0;
      }
      const pwr = Math.max(0, s1 * s1 + s2 * s2 - coeff * s1 * s2);
      chroma[pitchClass] += Math.sqrt(pwr) * weight;
    }
  }

  const sumChroma = chroma.reduce((a, b) => a + b, 0);
  if (sumChroma <= 1e-6 || usedWindows === 0) {
    return { originalKey: 'C', keyConfidence: 20, keyCandidates: [{ key: 'C', score: 0, label: 'C / Do' }] };
  }
  const normChroma = chroma.map((v) => v / sumChroma);

  const results: KeyCandidate[] = [];
  for (let r = 0; r < 12; r++) {
    const rotChroma = normChroma.map((_, idx) => normChroma[(r + idx) % 12]);
    const majScore = pearsonCorr(rotChroma, KS_MAJOR);
    const majKey = KEY_ROOTS[r];
    results.push({ key: majKey, score: majScore, label: `${majKey} (${formatKeySolfege(majKey)})` });

    const minScore = pearsonCorr(rotChroma, KS_MINOR);
    const minKey = `${KEY_ROOTS[r]}m`;
    results.push({ key: minKey, score: minScore, label: `${minKey} (${formatKeySolfege(minKey)})` });
  }

  results.sort((a, b) => b.score - a.score);
  const best = results[0];
  const second = results[1] || { score: 0 };
  const margin = Math.max(0, best.score - second.score);
  const keyConfidence = Math.round(Math.max(28, Math.min(99, (best.score * 75) + (margin * 140))));

  return {
    originalKey: best.key,
    keyConfidence,
    keyCandidates: results.slice(0, 4)
  };
}

export function detectSections(
  signal: Float32Array,
  effSr: number,
  durationSeconds: number,
  bpm: number,
  timeSignature: string,
  sensitivity = 0.55
): DetectedSection[] {
  const secCount = Math.floor(durationSeconds);
  if (secCount < 20) {
    return [
      { id: 'sec-auto-0', name: 'INTRO', startTime: 0, endTime: Math.max(2, Math.round(durationSeconds * 0.2)), energy: 0.45 },
      { id: 'sec-auto-1', name: 'CORO', startTime: Math.round(durationSeconds * 0.2), endTime: Math.round(durationSeconds * 0.8), energy: 0.9 },
      { id: 'sec-auto-2', name: 'OUTRO', startTime: Math.round(durationSeconds * 0.8), endTime: Math.max(4, Math.round(durationSeconds)), energy: 0.4 }
    ];
  }

  const spSec = Math.max(100, Math.round(effSr));
  const rms = new Float32Array(secCount);
  const zcr = new Float32Array(secCount);
  let maxRms = 0;
  let maxZcr = 0;

  for (let t = 0; t < secCount; t++) {
    const start = t * spSec;
    const end = Math.min(signal.length, start + spSec);
    const len = end - start;
    if (len <= 1) continue;
    let e = 0;
    let z = 0;
    for (let i = start; i < end; i++) {
      const s = signal[i];
      e += s * s;
      if (i > start && ((s >= 0 && signal[i - 1] < 0) || (s < 0 && signal[i - 1] >= 0))) z++;
    }
    rms[t] = Math.sqrt(e / len);
    zcr[t] = z / len;
    if (rms[t] > maxRms) maxRms = rms[t];
    if (zcr[t] > maxZcr) maxZcr = zcr[t];
  }

  const normRms = new Float32Array(secCount);
  const normZcr = new Float32Array(secCount);
  for (let t = 0; t < secCount; t++) {
    const prev = t > 0 ? rms[t - 1] : rms[t];
    const next = t < secCount - 1 ? rms[t + 1] : rms[t];
    normRms[t] = ((prev * 0.25 + rms[t] * 0.5 + next * 0.25) / Math.max(1e-6, maxRms));
    normZcr[t] = zcr[t] / Math.max(1e-6, maxZcr);
  }

  // Curva de novedad entre ventana previa y ventana siguiente
  const L = Math.max(4, Math.min(7, Math.floor(secCount / 18)));
  const novelty = new Float32Array(secCount);
  let maxNov = 0;
  for (let t = L; t < secCount - L; t++) {
    let lr = 0, rr = 0, lz = 0, rz = 0;
    for (let k = 1; k <= L; k++) {
      lr += normRms[t - k];
      rr += normRms[t + k];
      lz += normZcr[t - k];
      rz += normZcr[t + k];
    }
    const nov = (Math.abs(rr - lr) / L) * 0.72 + (Math.abs(rz - lz) / L) * 0.28;
    novelty[t] = nov;
    if (nov > maxNov) maxNov = nov;
  }

  const sens = Math.max(0.05, Math.min(1, sensitivity));
  const threshold = maxNov * (0.58 - sens * 0.34);
  const minGap = Math.max(8, Math.round(20 - sens * 10));

  const candidates: { t: number; score: number }[] = [];
  for (let t = L + 2; t < secCount - L - 2; t++) {
    const v = novelty[t];
    if (v < threshold) continue;
    let isPeak = true;
    for (let k = 1; k <= 3; k++) {
      if (novelty[t - k] > v || novelty[t + k] > v) { isPeak = false; break; }
    }
    if (isPeak) candidates.push({ t, score: v });
  }

  candidates.sort((a, b) => b.score - a.score);
  const chosen: number[] = [];
  for (const c of candidates) {
    if (chosen.length >= 7) break;
    if (chosen.every((prev) => Math.abs(prev - c.t) >= minGap)) chosen.push(c.t);
  }
  chosen.sort((a, b) => a - b);

  // Ajustar limites al compas mas cercano
  const beatsPerBar = parseInt((timeSignature || '4/4').split('/')[0], 10) || 4;
  const barSec = (60 / Math.max(45, bpm || 120)) * beatsPerBar;
  const snapped: number[] = [];
  for (const rawT of chosen) {
    const s = Math.max(6, Math.min(durationSeconds - 6, Math.round(Math.round(rawT / barSec) * barSec)));
    if (!snapped.length || s - snapped[snapped.length - 1] >= 6) snapped.push(s);
  }

  // Fallback si la dinamica fue muy plana
  if (snapped.length === 0) {
    const pts = [0.14, 0.35, 0.56, 0.78, 0.9];
    pts.forEach((p) => {
      const s = Math.round(Math.round((durationSeconds * p) / barSec) * barSec);
      if (s > 5 && s < durationSeconds - 5 && (!snapped.length || s - snapped[snapped.length - 1] >= 8)) {
        snapped.push(s);
      }
    });
  }

  const bounds = [0, ...snapped, Math.round(durationSeconds)];
  const rawSections: { startTime: number; endTime: number; energy: number }[] = [];
  let peakEnergy = 0.01;

  for (let i = 0; i < bounds.length - 1; i++) {
    const s = bounds[i];
    const e = bounds[i + 1];
    if (e - s < 2) continue;
    let sum = 0;
    let cnt = 0;
    for (let t = Math.floor(s); t < Math.min(secCount, Math.ceil(e)); t++) {
      sum += normRms[t];
      cnt++;
    }
    const avg = cnt > 0 ? sum / cnt : 0.5;
    if (avg > peakEnergy) peakEnergy = avg;
    rawSections.push({ startTime: s, endTime: e, energy: avg });
  }

  let verseCount = 0;
  let bridgeUsed = false;
  return rawSections.map((sec, idx) => {
    const rel = sec.energy / Math.max(0.01, peakEnergy);
    const midPos = ((sec.startTime + sec.endTime) * 0.5) / Math.max(1, durationSeconds);
    let name = 'SECCIÓN';
    if (idx === 0 && rawSections.length > 2) {
      name = 'INTRO';
    } else if (idx === rawSections.length - 1 && rawSections.length > 2) {
      name = 'OUTRO';
    } else if (rel >= 0.82) {
      if (midPos > 0.62 && midPos < 0.86 && !bridgeUsed && rawSections.length >= 5) {
        name = 'PUENTE';
        bridgeUsed = true;
      } else {
        name = 'CORO';
      }
    } else if (rel < 0.52 && midPos > 0.55 && !bridgeUsed) {
      name = 'PUENTE';
      bridgeUsed = true;
    } else {
      verseCount++;
      name = `VERSO ${verseCount}`;
    }

    return {
      id: `sec-auto-${idx}-${Date.now()}`,
      name,
      startTime: sec.startTime,
      endTime: sec.endTime,
      energy: Math.round(rel * 100) / 100
    };
  });
}

export function analyzeMultitrackBuffers(
  inputs: { name: string; buffer: AudioBuffer }[],
  sensitivity = 0.55
): AnalysisResult {
  if (!inputs.length) {
    return {
      title: 'Sin audio',
      artist: 'Local',
      bpm: 120,
      bpmConfidence: 0,
      bpmCandidates: [120],
      bpmSource: 'Manual',
      timeSignature: '4/4',
      timeSigConfidence: 0,
      originalKey: 'C',
      keyConfidence: 0,
      keyCandidates: [],
      keySource: 'Manual',
      sections: [],
      durationSeconds: 0,
      filenameHints: {},
      mode: 'MANUAL'
    };
  }

  const maxDur = Math.max(...inputs.map((i) => i.buffer.duration));
  const sr0 = inputs[0].buffer.sampleRate;
  const step = Math.max(1, Math.round(sr0 / 11025));
  const effSr = sr0 / step;
  const outLen = Math.max(1, Math.ceil(maxDur * effSr));

  const names = inputs.map((i) => i.name);
  const title = extractCommonTitle(names);
  let mergedHints: FilenameHints = {};
  for (const n of names) {
    const h = parseFilenameHints(n);
    mergedHints = {
      bpm: mergedHints.bpm ?? h.bpm,
      key: mergedHints.key ?? h.key,
      timeSignature: mergedHints.timeSignature ?? h.timeSignature
    };
  }

  const clickItems = inputs.filter((i) => isClickName(i.name));
  const percItems = inputs.filter((i) => isPercussionName(i.name));
  const harmonicItems = inputs.filter((i) => !isClickOrGuideName(i.name) && !isPercussionName(i.name));
  const energyItems = inputs.filter((i) => !isClickOrGuideName(i.name));

  // Senal para BPM (Click > Bateria > Energia general > Todo)
  const rhythmPool = clickItems.length ? clickItems : percItems.length ? percItems : energyItems.length ? energyItems : inputs;
  const rhythmSig = new Float32Array(outLen);
  rhythmPool.forEach((it) => mixBufferToMono(it.buffer, rhythmSig, step, 1));
  normalizePeak(rhythmSig);
  const bpmSource = clickItems.length
    ? `Click (${clickItems[0].name})`
    : percItems.length
      ? `Batería/Perc (${percItems.length})`
      : inputs.length === 1 ? 'Mezcla estéreo' : `Mezcla (${rhythmPool.length} pistas)`;

  // Senal para Tonalidad (Armonicos sin Click/Guia/Bateria > Todo)
  const harmonyPool = harmonicItems.length ? harmonicItems : energyItems.length ? energyItems : inputs;
  const harmonySig = new Float32Array(outLen);
  harmonyPool.forEach((it) => mixBufferToMono(it.buffer, harmonySig, step, 1));
  normalizePeak(harmonySig);
  const keySource = inputs.length === 1
    ? 'Mezcla estéreo'
    : harmonicItems.length
      ? `Armónicos (${harmonicItems.length} pistas)`
      : `Mezcla (${harmonyPool.length} pistas)`;

  // Senal para Secciones (Mezcla sin Click/Guia)
  const energyPool = energyItems.length ? energyItems : inputs;
  const energySig = new Float32Array(outLen);
  energyPool.forEach((it) => mixBufferToMono(it.buffer, energySig, step, 1));
  normalizePeak(energySig);

  const bpmRes = detectBpmAndMeter(rhythmSig, effSr, clickItems.length > 0);
  const keyRes = detectKey(harmonySig, effSr);
  const sections = detectSections(energySig, effSr, maxDur, bpmRes.bpm, bpmRes.timeSignature, sensitivity);

  return {
    title,
    artist: 'Secuencia Local',
    bpm: bpmRes.bpm,
    bpmConfidence: bpmRes.bpmConfidence,
    bpmCandidates: bpmRes.bpmCandidates,
    bpmSource,
    timeSignature: bpmRes.timeSignature,
    timeSigConfidence: bpmRes.timeSigConfidence,
    originalKey: keyRes.originalKey,
    keyConfidence: keyRes.keyConfidence,
    keyCandidates: keyRes.keyCandidates,
    keySource,
    sections,
    durationSeconds: maxDur,
    filenameHints: mergedHints,
    mode: 'AUTO'
  };
}

export async function analyzeAudioFiles(files: File[], sensitivity = 0.55): Promise<AnalysisResult> {
  const AC = window.AudioContext || (window as any).webkitAudioContext;
  const tempCtx = new AC();
  try {
    const decoded: { name: string; buffer: AudioBuffer }[] = [];
    for (const file of files) {
      try {
        const raw = await file.arrayBuffer();
        const buf = await tempCtx.decodeAudioData(raw.slice(0));
        decoded.push({ name: file.name.replace(/\.[^.]+$/, ''), buffer: buf });
      } catch (err) {
        console.warn('[audioAnalyzer] No se pudo decodificar:', file.name, err);
      }
    }
    return analyzeMultitrackBuffers(decoded, sensitivity);
  } finally {
    try { await tempCtx.close(); } catch (_e) {}
  }
}