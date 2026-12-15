import { z } from 'zod';

export const MUSICAL_KEYS = [
  'C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Am', 'Bbm', 'Bm'
] as const;

export const CHROMATIC_SCALE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

export const TIME_SIGNATURES = [
  '2/4', '3/4', '4/4', '5/4', '6/8', '7/8', '9/8', '12/8'
] as const;

export const INSTRUMENT_CATEGORIES = [
  'CLICK',
  'GUIDE',
  'DRUMS',
  'PERCUSSION',
  'BASS',
  'ACOUSTIC_GUITAR',
  'ELECTRIC_GUITAR',
  'KEYS',
  'SYNTH',
  'PAD',
  'STRINGS',
  'BRASS',
  'VOCALS',
  'CHOIR',
  'FX',
  'OTHER'
] as const;

export type InstrumentCategory = typeof INSTRUMENT_CATEGORIES[number];

export const SECTION_TYPES = [
  'INTRO',
  'VERSE',
  'PRE_CHORUS',
  'CHORUS',
  'POST_CHORUS',
  'BRIDGE',
  'INSTRUMENTAL',
  'SOLO',
  'INTERLUDE',
  'TAG',
  'VAMP',
  'OUTRO',
  'ENDING'
] as const;

export type SectionType = typeof SECTION_TYPES[number];

export type Role = 'OWNER' | 'ADMIN' | 'MUSIC_DIRECTOR' | 'MUSICIAN';
export type SubscriptionPlan = 'FREE' | 'CHURCH' | 'PRO' | 'ENTERPRISE';

export interface BusConfiguration {
  id: string;
  name: string;
  outputChannelStart: number; // 0-based hardware channel index
  isStereo: boolean;
  volume: number; // 0 to 1.2
  muted: boolean;
}

export interface TrackDTO {
  id: string;
  songId: string;
  name: string;
  category: InstrumentCategory;
  fileKey: string;
  fileUrl?: string;
  mimeType: string;
  fileSizeBytes: number;
  durationSeconds: number;
  defaultVolume: number;
  defaultPan: number; // -1.0 to 1.0
  defaultMuted: boolean;
  defaultSolo: boolean;
  busId: string;
  orderIndex: number;
}

export interface SectionDTO {
  id: string;
  arrangementId: string;
  name: string;
  type: SectionType;
  startTime: number;
  endTime: number;
  loopEnabled: boolean;
  loopCount: number; // 0 = infinito
  color: string;
  orderIndex: number;
}

export interface AutomationEventDTO {
  id: string;
  arrangementId: string;
  name: string;
  triggerType: 'TIME' | 'SECTION_ENTER';
  triggerTime?: number;
  triggerSectionId?: string;
  targetType: 'TRACK_VOLUME' | 'TRACK_MUTE' | 'PAD_KEY' | 'PAD_ACTIVE' | 'MIDI_CC' | 'MIDI_NOTE';
  targetId?: string; // trackId o canal MIDI
  value: number;
  stringValue?: string;
  rampDurationMs?: number;
}

export interface MidiCueDTO {
  id: string;
  arrangementId: string;
  name: string;
  triggerTime: number;
  channel: number; // 1-16
  messageType: 'NOTE_ON' | 'NOTE_OFF' | 'CC' | 'PROGRAM_CHANGE';
  data1: number; // Note number or CC controller (0-127)
  data2: number; // Velocity or CC value (0-127)
  integrationTarget?: 'PROPRESENTER' | 'OPENLP' | 'FREESHOW' | 'LIGHTING' | 'GENERIC';
}

export interface ArrangementDTO {
  id: string;
  songId: string;
  name: string;
  isDefault: boolean;
  bpm: number;
  musicalKey: string;
  timeSignature: string;
  sections: SectionDTO[];
  automations: AutomationEventDTO[];
  midiCues: MidiCueDTO[];
}

export interface SongDTO {
  id: string;
  organizationId: string;
  title: string;
  artist?: string;
  bpm: number;
  originalKey: string;
  timeSignature: string;
  durationSeconds: number;
  category?: string;
  tags: string[];
  trimStartSeconds: number;
  trimEndSeconds: number;
  version: number;
  tracks: TrackDTO[];
  arrangements: ArrangementDTO[];
  updatedAt: string;
}

export interface SetlistItemDTO {
  id: string;
  setlistId: string;
  songId: string;
  arrangementId: string;
  orderIndex: number;
  scheduledKey: string;
  scheduledBpm: number;
  transitionType: 'MANUAL' | 'AUTO_CROSSFADE' | 'AUTO_NEXT';
  crossfadeSeconds: number;
  notes?: string;
  song?: SongDTO;
}

export interface SetlistDTO {
  id: string;
  organizationId: string;
  title: string;
  serviceDate?: string;
  items: SetlistItemDTO[];
  updatedAt: string;
}

// Eventos Realtime WebSocket (Director <-> Player)
export interface RealtimeSessionState {
  sessionId: string;
  organizationId: string;
  directorDeviceId: string;
  setlistId: string | null;
  activeSongId: string | null;
  activeArrangementId: string | null;
  activeSectionId: string | null;
  isPlaying: boolean;
  positionSeconds: number;
  serverTimestamp: number;
  tempoMultiplier: number;
  semitoneShift: number;
  loopSectionId: string | null;
  padActive: boolean;
  padKey: string;
  padVolume: number;
  trackOverrides: Record<string, { volume?: number; muted?: boolean; solo?: boolean }>;
}

// Utilidades de reconocimiento automático de pistas por nombre de archivo
export function detectInstrumentCategory(filename: string): InstrumentCategory {
  const clean = filename.toLowerCase().replace(/[^a-z0-9]/g, ' ');
  if (/(click|metronome|metro)/.test(clean)) return 'CLICK';
  if (/(guide|guia|cue|cues|voz guia)/.test(clean)) return 'GUIDE';
  if (/(kick|snare|hat|hihat|tom|overhead|oh|cymbal|drum|bateria|loop)/.test(clean)) return 'DRUMS';
  if (/(perc|shaker|tamb|conga|bongo|timbal|percusion)/.test(clean)) return 'PERCUSSION';
  if (/(bass|sub|bajo|808)/.test(clean)) return 'BASS';
  if (/(ag|acoustic|acustica|nylon)/.test(clean)) return 'ACOUSTIC_GUITAR';
  if (/(eg|electric|guitar|gtr|lead|rhythm|electrica)/.test(clean)) return 'ELECTRIC_GUITAR';
  if (/(piano|keys|rhodes|wurli|organ|clav|teclado)/.test(clean)) return 'KEYS';
  if (/(synth|arp|lead synth|sintetizador)/.test(clean)) return 'SYNTH';
  if (/(pad|warm|ambient|atmos|shimmer)/.test(clean)) return 'PAD';
  if (/(string|violin|cello|viola|cuerdas)/.test(clean)) return 'STRINGS';
  if (/(brass|horn|trumpet|sax|trombon|metales)/.test(clean)) return 'BRASS';
  if (/(choir|coro|bgv|bv|vocals|voz|voces)/.test(clean)) return 'VOCALS';
  if (/(fx|riser|swell|impact|reverse)/.test(clean)) return 'FX';
  return 'OTHER';
}

export function getDefaultBusForCategory(category: InstrumentCategory): string {
  if (category === 'CLICK') return 'bus-click';
  if (category === 'GUIDE') return 'bus-guide';
  if (category === 'BASS' || category === 'DRUMS' || category === 'PERCUSSION') return 'bus-rhythm';
  return 'bus-music';
}

export function calculateSemitoneShift(fromKey: string, toKey: string): number {
  const normalize = (k: string) => k.replace('m', '').replace('#', 'b');
  const map: Record<string, number> = {
    'C': 0, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5,
    'Gb': 6, 'F#': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11
  };
  const start = map[fromKey.replace('m', '')] ?? 0;
  const end = map[toKey.replace('m', '')] ?? 0;
  let diff = end - start;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
}

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  organizationName: z.string().min(2).optional()
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceName: z.string().optional(),
  devicePlatform: z.string().optional()
});
