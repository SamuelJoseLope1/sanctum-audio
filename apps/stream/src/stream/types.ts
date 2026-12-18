
export type ThemeMode = 'dark' | 'silver';

export type ViewMode = 'STUDIO' | 'SOCIAL' | 'MULTIVIEW' | 'AUDIO';

export type TransitionType = 'MIX' | 'DIP' | 'WIPE';

export type SourceKind = 'camera' | 'screen' | 'image' | 'color' | 'text';

export type LowerThirdStyle = 'banner' | 'minimal' | 'caption';

export type Orientation = 'horizontal' | 'vertical';

export type SocialPlatform = 'youtube' | 'facebook' | 'instagram' | 'tiktok' | 'twitch' | 'kick' | 'x' | 'custom';



export interface SocialDestination {

  id: string;

  platform: SocialPlatform;

  name: string;

  rtmpUrl: string;

  streamKey: string;

  orientation: Orientation;

  enabled: boolean;

}



export interface StreamSource {

  id: string;

  name: string;

  kind: SourceKind;

  visible: boolean;

  opacity: number;

  colorHex?: string;

  colorHex2?: string;

  titleText?: string;

  subtitleText?: string;

  imageUrl?: string;

  scale?: number;

}



export interface StreamScene {

  id: string;

  name: string;

  tag: string;

  verticalPanX: number; // -1 a +1 para reencuadre 9:16

  verticalZoom: number; // 1.0 a 2.0

  sources: StreamSource[];

}



export interface LowerThirdState {

  enabled: boolean;

  title: string;

  subtitle: string;

  style: LowerThirdStyle;

}



export interface TickerState {

  enabled: boolean;

  text: string;

  speed: number; // px por segundo

}



export interface CountdownState {

  enabled: boolean;

  secondsLeft: number;

  running: boolean;

  label: string;

}



export interface ChapterMarker {

  id: string;

  timeSec: number;

  label: string;

}



export interface AudioChannelState {

  id: string;

  name: string;

  tag: string;

  kind: 'mic' | 'line' | 'media';

  volume: number;

  gainDb: number;

  highDb: number;

  midDb: number;

  lowDb: number;

  muted: boolean;

  solo: boolean;

  monitor: boolean;

  armed: boolean;

}



export const FADER_MARKS = [

  { label: '+6', pos: 1.0 },

  { label: '0', pos: 0.8 },

  { label: '-6', pos: 0.6 },

  { label: '-12', pos: 0.4 },

  { label: '-24', pos: 0.2 },

  { label: '-\u221E', pos: 0.0 },

];



const ANCHORS = [

  { pos: 0.0, db: -Infinity },

  { pos: 0.2, db: -24 },

  { pos: 0.4, db: -12 },

  { pos: 0.6, db: -6 },

  { pos: 0.8, db: 0 },

  { pos: 1.0, db: 6 },

];



export const createId = (prefix: string) =>

  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;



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



export function formatTimecode(totalSec: number): string {

  const s = Math.max(0, Math.floor(totalSec));

  const hh = String(Math.floor(s / 3600)).padStart(2, '0');

  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');

  const ss = String(s % 60).padStart(2, '0');

  return `${hh}:${mm}:${ss}`;

}



export function formatMMSS(totalSec: number): string {

  const s = Math.max(0, Math.floor(totalSec));

  const mm = String(Math.floor(s / 60)).padStart(2, '0');

  const ss = String(s % 60).padStart(2, '0');

  return `${mm}:${ss}`;

}



export function createInitialDestinations(): SocialDestination[] {

  return [

    { id: 'dst-yt', platform: 'youtube', name: 'YouTube Live', rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2/', streamKey: '', orientation: 'horizontal', enabled: true },

    { id: 'dst-yts', platform: 'youtube', name: 'YouTube Shorts Live', rtmpUrl: 'rtmp://a.rtmp.youtube.com/live2/', streamKey: '', orientation: 'vertical', enabled: false },

    { id: 'dst-fb', platform: 'facebook', name: 'Facebook Live', rtmpUrl: 'rtmps://live-api-s.facebook.com:443/rtmp/', streamKey: '', orientation: 'horizontal', enabled: true },

    { id: 'dst-ig', platform: 'instagram', name: 'Instagram Live', rtmpUrl: 'rtmps://live-upload.instagram.com:443/rtmp/', streamKey: '', orientation: 'vertical', enabled: true },

    { id: 'dst-tt', platform: 'tiktok', name: 'TikTok Live', rtmpUrl: 'rtmp://push.tiktokv.com/live/', streamKey: '', orientation: 'vertical', enabled: true },

    { id: 'dst-tw', platform: 'twitch', name: 'Twitch', rtmpUrl: 'rtmp://live.twitch.tv/app/', streamKey: '', orientation: 'horizontal', enabled: false },

    { id: 'dst-kk', platform: 'kick', name: 'Kick', rtmpUrl: 'rtmps://fa723fc1b171.global-contribute.live-video.net/app/', streamKey: '', orientation: 'horizontal', enabled: false },

    { id: 'dst-x', platform: 'x', name: 'X (Twitter Live)', rtmpUrl: 'rtmp://va.pscp.tv:80/x/', streamKey: '', orientation: 'horizontal', enabled: false },

  ];

}



export function createInitialScenes(): StreamScene[] {

  return [

    {

      id: 'sc-intro',

      name: '01 Intro / Espera',

      tag: 'INTRO',

      verticalPanX: 0,

      verticalZoom: 1,

      sources: [

        { id: 'src-i1', name: 'Fondo Estudio', kind: 'color', visible: true, opacity: 1, colorHex: '#181410', colorHex2: '#090a0d' },

        { id: 'src-i2', name: 'Portada En Vivo', kind: 'text', visible: true, opacity: 1, titleText: 'TRANSMISION EN VIVO', subtitleText: 'Comenzamos en breve' },

      ],

    },

    {

      id: 'sc-cam1',

      name: '02 Camara Principal',

      tag: 'CAM 1',

      verticalPanX: 0,

      verticalZoom: 1,

      sources: [

        { id: 'src-c1', name: 'Fondo Negro', kind: 'color', visible: true, opacity: 1, colorHex: '#101216', colorHex2: '#060709' },

        { id: 'src-c2', name: 'Camara 1', kind: 'camera', visible: true, opacity: 1, scale: 1 },

      ],

    },

    {

      id: 'sc-screen',

      name: '03 Pantalla / Slides',

      tag: 'SCRN',

      verticalPanX: 0,

      verticalZoom: 1,

      sources: [

        { id: 'src-s1', name: 'Fondo Oscuro', kind: 'color', visible: true, opacity: 1, colorHex: '#0d0f13', colorHex2: '#050608' },

        { id: 'src-s2', name: 'Captura Pantalla', kind: 'screen', visible: true, opacity: 1, scale: 1 },

      ],

    },

    {

      id: 'sc-pause',

      name: '04 Pausa',

      tag: 'HOLD',

      verticalPanX: 0,

      verticalZoom: 1,

      sources: [

        { id: 'src-h1', name: 'Fondo Pausa', kind: 'color', visible: true, opacity: 1, colorHex: '#1c1814', colorHex2: '#0b0c0e' },

        { id: 'src-h2', name: 'Placa Pausa', kind: 'text', visible: true, opacity: 1, titleText: 'VOLVEMOS EN BREVE', subtitleText: 'Gracias por acompanarnos' },

      ],

    },

    {

      id: 'sc-outro',

      name: '05 Cierre',

      tag: 'END',

      verticalPanX: 0,

      verticalZoom: 1,

      sources: [

        { id: 'src-e1', name: 'Fondo Cierre', kind: 'color', visible: true, opacity: 1, colorHex: '#151210', colorHex2: '#08090b' },

        { id: 'src-e2', name: 'Despedida', kind: 'text', visible: true, opacity: 1, titleText: 'GRACIAS POR CONECTARTE', subtitleText: 'Nos vemos en la proxima transmision' },

      ],

    },

  ];

}



export function createInitialAudioChannels(): AudioChannelState[] {

  return [

    { id: 'ch-mic1', name: 'Mic 1 (Duck Master)', tag: 'CH 01', kind: 'mic', volume: 0.8, gainDb: 0, highDb: 0, midDb: 0, lowDb: -2, muted: false, solo: false, monitor: false, armed: false },

    { id: 'ch-mic2', name: 'Mic 2 Invitado', tag: 'CH 02', kind: 'mic', volume: 0.74, gainDb: 0, highDb: 0, midDb: 0, lowDb: -2, muted: false, solo: false, monitor: false, armed: false },

    { id: 'ch-line', name: 'Musica / Interfaz', tag: 'CH 03', kind: 'line', volume: 0.76, gainDb: 0, highDb: 1, midDb: 0, lowDb: 0, muted: false, solo: false, monitor: true, armed: false },

    { id: 'ch-media', name: 'Pantalla / Media', tag: 'BUS A', kind: 'media', volume: 0.72, gainDb: 0, highDb: 0, midDb: 0, lowDb: 0, muted: false, solo: false, monitor: true, armed: false },

  ];

}
