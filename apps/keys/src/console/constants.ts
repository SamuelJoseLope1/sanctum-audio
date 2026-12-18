export type ModuleColor = 'amber' | 'emerald' | 'blue' | 'purple' | 'pink';
export type ViewMode = 'MIXER' | 'STAGE' | 'NOTES';
export type ThemeMode = 'dark' | 'silver';

export interface LayerModule { id: string; slot: string; name: string; color: ModuleColor; active: boolean; }
export interface SynthLayer {
  id: string; name: string; sf2Name: string | null; volume: number; muted: boolean; solo: boolean;
  lowDb: number; midDb: number; highDb: number; reverbMix: number; transposeSemitones: number;
  minNote: number; maxNote: number; modules: LayerModule[];
}
export interface SnapshotItem { id: string; name: string; layers: SynthLayer[]; }
export interface SongPreset { id: string; title: string; key: string; nextKey: string; bpm: number; }

export const MAX_LAYERS = 24;
export const KEYBOARD_MIN = 36;
export const KEYBOARD_MAX = 96;
export const KEYBOARD_SPAN = KEYBOARD_MAX - KEYBOARD_MIN;
export const PAD_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'] as const;
export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;
export const COLORS: ModuleColor[] = ['amber', 'emerald', 'blue', 'purple', 'pink'];
export const CHANNEL_HEX: Record<ModuleColor, string> = { amber: '#e59326', emerald: '#5c9171', blue: '#6f8799', purple: '#8e6f8c', pink: '#9e4c57' };
export const FADER_MARKS = [
  { label: '+6', pos: 1.0 }, { label: '0', pos: 0.8 }, { label: '-6', pos: 0.6 },
  { label: '-12', pos: 0.4 }, { label: '-24', pos: 0.2 }, { label: '-\u221E', pos: 0.0 },
];
const ANCHORS = [
  { pos: 0.0, db: -Infinity }, { pos: 0.2, db: -24 }, { pos: 0.4, db: -12 },
  { pos: 0.6, db: -6 }, { pos: 0.8, db: 0 }, { pos: 1.0, db: 6 },
];

export const DEFAULT_SONGS: SongPreset[] = [
  { id: 'sg1', title: 'Beyond Measure', key: 'C', nextKey: 'C', bpm: 71 },
  { id: 'sg2', title: 'Make Room (G 6/8)', key: 'G', nextKey: 'A', bpm: 68 },
  { id: 'sg3', title: 'C Lovely Grand Piano & Pad', key: 'C', nextKey: 'D', bpm: 74 },
  { id: 'sg4', title: 'Peaceful Keys (Bb Grand/Lost in Thought)', key: 'Bb', nextKey: 'C', bpm: 66 },
  { id: 'sg5', title: 'This is Amazing Grace (98/196 BPM)', key: 'G', nextKey: 'G', bpm: 98 },
];

export const midiToName = (m: number) => {
  const n = Math.round(Math.min(127, Math.max(0, m)));
  return `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
};
export const midiToFreq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const isBlackKey = (m: number) => [1, 3, 6, 8, 10].includes(m % 12);
export const createId = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
export const cloneLayers = (ls: SynthLayer[]): SynthLayer[] => ls.map((l) => ({ ...l, modules: l.modules.map((m) => ({ ...m })) }));
export const getLayerColor = (l: SynthLayer, i: number): ModuleColor => l.modules[0]?.color || COLORS[i % COLORS.length];

export function faderPosToGain(pos: number): number {
  const p = Math.min(1, Math.max(0, Number.isFinite(pos) ? pos : 0));
  if (p <= 0.0005) return 0;
  if (p < 0.2) return (p / 0.2) * Math.pow(10, -24 / 20);
  for (let i = 1; i < ANCHORS.length - 1; i += 1) {
    if (p <= ANCHORS[i + 1].pos) {
      const t = (p - ANCHORS[i].pos) / (ANCHORS[i + 1].pos - ANCHORS[i].pos);
      return Math.pow(10, (ANCHORS[i].db + t * (ANCHORS[i + 1].db - ANCHORS[i].db)) / 20);
    }
  }
  return Math.pow(10, 6 / 20);
}

export function faderPosToDbString(pos: number): string {
  const g = faderPosToGain(pos);
  if (g <= 0.0009) return '-\u221E dB';
  const db = Math.round(200 * Math.log10(g)) / 10;
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export function createLayer(i: number): SynthLayer {
  const presets = [
    { name: 'Resonant | Hall', vol: 0.78, rev: 0.35, min: 48, max: 96, c: 'amber' as const },
    { name: 'Altar Cell Pad', vol: 0.72, rev: 0.65, min: 36, max: 84, c: 'emerald' as const },
    { name: 'Regal String Pad', vol: 0.52, rev: 0.5, min: 55, max: 96, c: 'blue' as const },
    { name: 'Trance Lead', vol: 0.45, rev: 0.3, min: 60, max: 96, c: 'purple' as const },
    { name: 'Synth Bass', vol: 0.68, rev: 0.1, min: 36, max: 59, c: 'pink' as const },
  ];
  const p = presets[i % presets.length];
  const u = createId('m');
  return {
    id: `layer-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 5)}`,
    name: p.name + (i >= presets.length ? ` #${i + 1}` : ''),
    sf2Name: null, volume: p.vol, muted: false, solo: false,
    lowDb: 0, midDb: 0, highDb: 0, reverbMix: p.rev, transposeSemitones: 0,
    minNote: p.min, maxNote: p.max,
    modules: [
      { id: `${u}-1`, slot: 'Midi', name: i % 2 === 0 ? 'Octave Up' : 'Arpeggiator', color: p.c, active: false },
      { id: `${u}-2`, slot: 'Audio 01', name: i % 5 === 4 ? 'Bitcrusher' : 'Chorus', color: p.c, active: false },
      { id: `${u}-3`, slot: 'Audio 02', name: i % 5 === 1 ? 'Shimmer' : 'Delay', color: p.c, active: i % 5 === 1 },
      { id: `${u}-4`, slot: 'Audio 03', name: i % 5 === 1 ? 'Space Verb' : 'Pure Verb', color: p.c, active: i < 3 },
    ],
  };
}