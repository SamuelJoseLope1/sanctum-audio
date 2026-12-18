import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search, Plus, Hand, Shuffle, ArrowRightLeft, Radio,
  Upload, Copy, Check, Wifi, Repeat, Sparkles
} from 'lucide-react';
import RotaryKnob from './RotaryKnob';

const NATURAL_KEYS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SHARP_KEYS = ['C#', 'D#', 'F#', 'G#', 'A#'];

const SECTION_PALETTE = [
  { hex: '#3b82f6', bg: 'rgba(59,130,246,0.20)', border: 'rgba(96,165,250,0.60)' }, // INTRO (azul)
  { hex: '#14b8a6', bg: 'rgba(20,184,166,0.18)', border: 'rgba(45,212,191,0.55)' }, // VERSO 1 (teal)
  { hex: '#f43f5e', bg: 'rgba(244,63,94,0.24)', border: 'rgba(251,113,133,0.75)' },  // CORO (rose)
  { hex: '#06b6d4', bg: 'rgba(6,182,212,0.18)', border: 'rgba(34,211,238,0.55)' },   // VERSO 2 (cian)
  { hex: '#8b5cf6', bg: 'rgba(139,92,246,0.22)', border: 'rgba(167,139,250,0.60)' }, // PUENTE (violeta)
  { hex: '#d946ef', bg: 'rgba(217,70,239,0.20)', border: 'rgba(232,121,249,0.60)' }, // OUTRO (fucsia)
  { hex: '#f59e0b', bg: 'rgba(245,158,11,0.20)', border: 'rgba(251,191,36,0.60)' }   // TAG / HOLD (ámbar)
];

const CHANNEL_COLORS = [
  '#22d3ee', // CLICK
  '#2dd4bf', // GUIDE
  '#f43f5e', // DRUMS
  '#a855f7', // BASS
  '#3b82f6', // GUITARS
  '#f59e0b', // KEYS
  '#ec4899', // SYNTH
  '#fb923c', // PAD
  '#38bdf8'  // VOCALS
];

const STANDBY_CHANNELS = [
  { id: '__click', name: 'CLICK', out: 'OUT 1-2', color: '#22d3ee' },
  { id: '__guide', name: 'GUIDE', out: 'OUT 3', color: '#2dd4bf' },
  { id: '__drums', name: 'BATERÍA', out: 'OUT 4', color: '#f43f5e' },
  { id: '__bass', name: 'BAJO', out: 'OUT 5', color: '#a855f7' },
  { id: '__guitars', name: 'GUITARRAS', out: 'OUT 6', color: '#3b82f6' },
  { id: '__keys', name: 'TECLADOS', out: 'OUT 7', color: '#f59e0b' },
  { id: '__synth', name: 'SYNTH', out: 'OUT 8', color: '#ec4899' },
  { id: '__pad', name: 'PAD', out: 'OUT 9', color: '#fb923c' },
  { id: '__vocals', name: 'VOCES', out: 'OUT 1-2', color: '#38bdf8' }
];

const STANDBY_SECTIONS = [
  { id: '_s1', name: 'INTRO', startTime: 0, endTime: 24 },
  { id: '_s2', name: 'VERSO 1', startTime: 24, endTime: 66 },
  { id: '_s3', name: 'CORO', startTime: 66, endTime: 108 },
  { id: '_s4', name: 'VERSO 2', startTime: 108, endTime: 150 },
  { id: '_s5', name: 'PUENTE', startTime: 150, endTime: 192 },
  { id: '_s6', name: 'OUTRO', startTime: 192, endTime: 230 }
];

function colorForSection(name: string, idx: number) {
  const n = (name || '').toLowerCase();
  if (n.includes('intro')) return SECTION_PALETTE[0];
  if (n.includes('coro') || n.includes('chorus')) return SECTION_PALETTE[2];
  if (n.includes('puente') || n.includes('bridge')) return SECTION_PALETTE[4];
  if (n.includes('outro') || n.includes('final')) return SECTION_PALETTE[5];
  if (n.includes('verso 2') || n.includes('verse 2')) return SECTION_PALETTE[3];
  if (n.includes('verso') || n.includes('verse')) return SECTION_PALETTE[1];
  return SECTION_PALETTE[idx % SECTION_PALETTE.length];
}

function fmtShort(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/* ==== MINI WAVEFORM SUPERIOR DEL CANAL ==== */
const MiniWave: React.FC<{ seed: string; color: string; active: boolean }> = ({ seed, color, active }) => {
  const bars = useMemo(() => {
    let s = hashSeed(seed || 'track');
    return Array.from({ length: 28 }, (_, i) => {
      s = (s * 1664525 + 1013904223) >>> 0;
      const env = Math.sin((i / 27) * Math.PI);
      const r = (s % 100) / 100;
      return Math.max(0.12, (0.28 + 0.72 * r) * (0.35 + 0.65 * env));
    });
  }, [seed]);

  return (
    <div className="w-full h-9 rounded-md sanctum-inset px-1.5 flex items-center justify-between gap-[1.5px] overflow-hidden">
      {bars.map((v, i) => (
        <span
          key={i}
          className="flex-1 rounded-full transition-opacity"
          style={{
            height: `${Math.round(v * 82)}%`,
            backgroundColor: color,
            opacity: active ? 0.92 : 0.32,
            boxShadow: active && v > 0.65 ? `0 0 6px ${color}80` : 'none'
          }}
        />
      ))}
    </div>
  );
};

/* ==== VUMETRO LED DUAL DE 16 SEGMENTOS ==== */
const LedMeter: React.FC<{ level: number; heightClass?: string }> = ({ level, heightClass = 'h-full' }) => {
  const segs = 16;
  const clamped = Math.max(0, Math.min(1, level));
  const lit = Math.round(clamped * segs);
  const litR = Math.round(Math.max(0, Math.min(1, clamped * 0.93)) * segs);

  const segColor = (idxFromBottom: number, on: boolean) => {
    if (!on) return 'rgba(30,41,59,0.55)';
    if (idxFromBottom >= 13) return '#f43f5e';
    if (idxFromBottom >= 10) return '#f59e0b';
    return '#10b981';
  };

  return (
    <div className={`flex gap-[3px] ${heightClass} py-0.5`}>
      {[lit, litR].map((val, colIdx) => (
        <div key={colIdx} className="w-[5px] h-full flex flex-col justify-between gap-[2px]">
          {Array.from({ length: segs }, (_, topIdx) => {
            const idxFromBottom = segs - 1 - topIdx;
            const on = idxFromBottom < val;
            const c = segColor(idxFromBottom, on);
            return (
              <div
                key={topIdx}
                className="w-full flex-1 rounded-[1px] transition-colors duration-75"
                style={{
                  backgroundColor: c,
                  boxShadow: on ? `0 0 4px ${c}88` : 'none'
                }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};

/* ==== FADER METALICO HARDWARE ARRASTRABLE ==== */
const HardwareFader: React.FC<{
  value: number;
  min?: number;
  max?: number;
  accent?: string;
  onChange: (val: number) => void;
}> = ({ value, min = 0, max = 1.2, accent = '#f43f5e', onChange }) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));

  const updateFromClientY = (clientY: number) => {
    const el = railRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    onChange(min + ratio * (max - min));
  };

  return (
    <div
      ref={railRef}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        updateFromClientY(e.clientY);
      }}
      onPointerMove={(e) => {
        if (e.buttons !== 1) return;
        updateFromClientY(e.clientY);
      }}
      onDoubleClick={() => onChange(0.85)}
      className="relative w-8 h-full flex items-center justify-center cursor-ns-resize select-none touch-none"
      title={`${Math.round((value / 1.0) * 100)}% (doble clic: 85%)`}
    >
      {/* Escala dB */}
      <div className="absolute inset-y-1 inset-x-0 flex flex-col justify-between pointer-events-none opacity-45">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="flex justify-between items-center">
            <span className="w-1.5 h-[1px] bg-slate-400" />
            <span className="w-1.5 h-[1px] bg-slate-400" />
          </div>
        ))}
      </div>
      {/* Ranura central */}
      <div className="relative w-[4px] h-full rounded-full bg-[#05070d] border border-slate-800/80 shadow-inner">
        <div
          className="absolute bottom-0 left-0 right-0 rounded-full opacity-55"
          style={{ height: `${norm * 100}%`, backgroundColor: accent }}
        />
      </div>
      {/* Cap metalico del fader */}
      <div
        className="absolute left-1/2 -translate-x-1/2 w-[26px] h-[18px] rounded-[4px] border border-slate-400/35 shadow-[0_4px_10px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.28)] pointer-events-none flex items-center justify-center"
        style={{
          bottom: `calc(${norm * 100}% - 9px)`,
          background: 'linear-gradient(180deg, #525c73 0%, #272e40 48%, #3c4559 52%, #1d2331 100%)'
        }}
      >
        <div className="w-[18px] h-[2px] rounded-full bg-white/85 shadow-[0_0_4px_rgba(255,255,255,0.6)]" />
      </div>
    </div>
  );
};

/* ==== OSCILOSCOPIO AMBAR DEL AMBIENT PAD ==== */
const PadOscilloscope: React.FC<{ active: boolean; shimmer: number; filter: number; decay: number }> = ({
  active, shimmer, filter, decay
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    let raf = 0;
    let phase = 0;

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Linea central sutil
      ctx.strokeStyle = 'rgba(245,158,11,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const amp = (active ? 0.34 : 0.14) * h * (0.6 + decay * 0.4);
      const freq = 2.4 + filter * 4.2;
      const harm = 0.12 + shimmer * 0.42;

      ctx.strokeStyle = active ? '#fbbf24' : 'rgba(251,191,36,0.55)';
      ctx.lineWidth = active ? 2.2 : 1.5;
      ctx.shadowColor = active ? '#f59e0b' : 'transparent';
      ctx.shadowBlur = active ? 10 : 0;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const t = x / w;
        const env = Math.sin(t * Math.PI);
        const y =
          h / 2 +
          Math.sin(t * Math.PI * 2 * freq + phase) * amp * env +
          Math.sin(t * Math.PI * 2 * (freq * 1.9) - phase * 1.4) * amp * harm * env;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      phase += active ? 0.065 : 0.018;
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [active, shimmer, filter, decay]);

  return (
    <canvas
      ref={ref}
      width={260}
      height={58}
      className="w-full h-[58px] rounded-lg sanctum-inset"
    />
  );
};

/* ==== WAVEFORM DE ARREGLO PRINCIPAL POR SECCIONES ==== */
const ArrangementWaveform: React.FC<{
  sections: any[];
  duration: number;
  position: number;
  bpm: number;
  timeSig: string;
  activeSectionId: string | null;
  songSeed: string;
  mixPeaks?: number[];
  onSeek: (sec: number) => void;
}> = ({ sections, duration, position, bpm, timeSig, activeSectionId, songSeed, mixPeaks, onSeek }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState({ w: 800, h: 164 });

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0]?.contentRect;
      if (cr && cr.width > 10 && cr.height > 10) {
        setSize({ w: Math.floor(cr.width), h: Math.floor(cr.height) });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totalDur = Math.max(duration || 0, sections.length ? Math.max(...sections.map((s) => s.endTime || 0)) : 230, 1);
  const beatsPerBar = parseInt((timeSig || '4/4').split('/')[0], 10) || 4;
  const barSec = (60 / Math.max(40, bpm || 120)) * beatsPerBar;
  const totalBars = Math.max(4, Math.ceil(totalDur / barSec));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = size.w * dpr;
    canvas.height = size.h * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const w = size.w;
    const h = size.h;
    const rulerH = 22;
    const bodyY = rulerH;
    const bodyH = h - rulerH;

    // Fondo base
    ctx.fillStyle = '#080c16';
    ctx.fillRect(0, 0, w, h);

    // Regla de compases
    ctx.fillStyle = '#0d1221';
    ctx.fillRect(0, 0, w, rulerH);
    ctx.strokeStyle = 'rgba(148,163,184,0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, rulerH + 0.5);
    ctx.lineTo(w, rulerH + 0.5);
    ctx.stroke();

    const barStep = totalBars > 80 ? 8 : totalBars > 40 ? 4 : 2;
    ctx.fillStyle = '#64748b';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    for (let b = 1; b <= totalBars; b += barStep) {
      const x = ((b - 1) * barSec / totalDur) * w;
      ctx.strokeStyle = 'rgba(148,163,184,0.08)';
      ctx.beginPath();
      ctx.moveTo(x, rulerH);
      ctx.lineTo(x, h);
      ctx.stroke();
      ctx.fillText(String(b), x + 3, 14);
    }

    // Bloques de secciones
    const renderedSecs = sections.length ? sections : STANDBY_SECTIONS;
    renderedSecs.forEach((sec, idx) => {
      const start = Math.max(0, Number(sec.startTime) || 0);
      const end = Math.max(start + 1, Number(sec.endTime) || start + 20);
      const x1 = (start / totalDur) * w;
      const x2 = Math.min(w, (end / totalDur) * w);
      const sw = Math.max(6, x2 - x1);
      const pal = colorForSection(sec.name, idx);
      const isAct = sec.id === activeSectionId;

      ctx.fillStyle = isAct ? pal.bg.replace(/0\.\d+\)/, '0.32)') : pal.bg;
      ctx.fillRect(x1, bodyY, sw, bodyH);

      // Barra superior de la seccion
      ctx.fillStyle = pal.hex;
      ctx.globalAlpha = isAct ? 1 : 0.72;
      ctx.fillRect(x1, bodyY, sw, 3);
      ctx.globalAlpha = 1;

      // Borde vertical izquierdo
      ctx.strokeStyle = isAct ? pal.border : 'rgba(255,255,255,0.1)';
      ctx.lineWidth = isAct ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(x1 + 0.5, bodyY);
      ctx.lineTo(x1 + 0.5, h);
      ctx.stroke();

      // Etiqueta
      if (sw > 42) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif';
        ctx.fillText(String(sec.name).toUpperCase(), x1 + 6, bodyY + 16);
        const m1 = Math.floor(start / barSec) + 1;
        const m2 = Math.max(m1, Math.ceil(end / barSec));
        ctx.fillStyle = 'rgba(226,232,240,0.68)';
        ctx.font = '500 9px ui-monospace, monospace';
        ctx.fillText(`c. ${m1}-${m2}`, x1 + 6, bodyY + 28);
      }

      // Forma de onda estereo estilizada por seccion
      const midY = bodyY + bodyH * 0.57;
      const maxAmp = bodyH * 0.30;
      const intensity = (sec.name || '').toLowerCase().includes('coro') || (sec.name || '').toLowerCase().includes('chorus')
        ? 0.96
        : (sec.name || '').toLowerCase().includes('intro') || (sec.name || '').toLowerCase().includes('outro')
          ? 0.58
          : 0.78;
      let seed = hashSeed(`${songSeed}_${sec.id}_${idx}`);
      ctx.fillStyle = pal.hex;
      ctx.globalAlpha = isAct ? 0.78 : 0.52;
      for (let px = x1 + 2; px < x2 - 2; px += 2.5) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const rnd = (seed % 1000) / 1000;
        const localT = (px - x1) / sw;
        const pulse = 0.65 + 0.35 * Math.abs(Math.sin(localT * Math.PI * 10));
        const realPk = mixPeaks && mixPeaks.length ? mixPeaks[Math.min(mixPeaks.length - 1, Math.floor((px / Math.max(1, w)) * mixPeaks.length))] : null;
        const a = realPk !== null ? Math.max(3, realPk * maxAmp * 1.15) : Math.max(3, rnd * intensity * pulse * maxAmp);
        ctx.fillRect(px, midY - a, 1.6, a * 2);
      }
      ctx.globalAlpha = 1;
    });

    // Curva de automatizacion sutil
    ctx.strokeStyle = 'rgba(226,232,240,0.42)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, bodyY + bodyH * 0.85);
    ctx.bezierCurveTo(w * 0.25, bodyY + bodyH * 0.80, w * 0.55, bodyY + bodyH * 0.48, w * 0.72, bodyY + bodyH * 0.42);
    ctx.bezierCurveTo(w * 0.85, bodyY + bodyH * 0.38, w * 0.92, bodyY + bodyH * 0.65, w, bodyY + bodyH * 0.75);
    ctx.stroke();

    // Playhead vertical luminoso
    const playX = Math.max(0, Math.min(w, (position / totalDur) * w));
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(playX, rulerH - 2);
    ctx.lineTo(playX, h);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Cabeza del playhead
    ctx.fillStyle = '#f43f5e';
    ctx.beginPath();
    ctx.roundRect(playX - 6, 4, 12, 14, 3);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(playX - 1, 7, 2, 8);
  }, [size, sections, totalDur, position, activeSectionId, songSeed, mixPeaks, totalBars, barSec]);

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * totalDur);
  };

  return (
    <div ref={wrapRef} className="w-full h-[148px] xl:h-[168px] rounded-xl overflow-hidden border border-slate-700/45 shadow-inner">
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        className="w-full h-full block cursor-pointer"
        title="Clic para mover el cabezal de reproducción"
      />
    </div>
  );
};

/* ==== PROPS PRINCIPALES ==== */
interface DirectorPlaybackViewProps {
  songs: any[];
  setlists: any[];
  activeSetlist: any;
  setActiveSetlist: (s: any) => void;
  activeSong: any;
  activeArrangement: any;
  telemetry: any;
  trackState: Record<string, { volume: number; pan: number; muted: boolean; solo: boolean }>;
  setTrackState: React.Dispatch<React.SetStateAction<Record<string, { volume: number; pan: number; muted: boolean; solo: boolean }>>>;
  clickEnabled: boolean;
  setClickEnabled: (v: boolean) => void;
  clickSound: any;
  setClickSound: (v: any) => void;
  subdivision: any;
  setSubdivision: (v: any) => void;
  padActive: boolean;
  setPadActive: (v: boolean) => void;
  padKey: string;
  setPadKey: (v: string) => void;
  padVolume: number;
  setPadVolume: (v: number) => void;
  padPreset: any;
  setPadPreset: (v: any) => void;
  audioEngine: any;
  deviceManager: any;
  onSelectSong: (song: any, arrangementId?: string, key?: string, bpm?: number) => Promise<void> | void;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onLoadLocalOnly: (files: FileList | null) => void;
  onOpenLibrary: () => void;
  onOpenSections: () => void;
  onOpenSetlists: () => void;
  onOpenAnalyzer?: () => void;
  isAnalyzing?: boolean;
  detectedSummary?: string | null;
  mixPeaks?: number[];
  trackRoutes?: { id: string; label: string; kind: 'mono' | 'stereo'; channels: number[] }[];
  trackRouteMap?: Record<string, string>;
  onChangeTrackRoute?: (trackId: string, routeId: string) => void;
  onRefreshOutputs?: () => void;
  outputChannelCount?: number;
}

export const DirectorPlaybackView: React.FC<DirectorPlaybackViewProps> = ({
  songs,
  activeSetlist,
  activeSong,
  activeArrangement,
  telemetry,
  trackState,
  setTrackState,
  clickEnabled,
  setClickEnabled,
  clickSound,
  setClickSound,
  subdivision,
  setSubdivision,
  padActive,
  setPadActive,
  padKey,
  setPadKey,
  padVolume,
  setPadVolume,
  audioEngine,
  deviceManager,
  onSelectSong,
  onPlay,
  onPause,
  onStop,
  onLoadLocalOnly,
  onOpenLibrary,
  onOpenSections,
  onOpenAnalyzer,
  isAnalyzing = false,
  detectedSummary = null,
  mixPeaks,
  trackRoutes,
  trackRouteMap,
  onChangeTrackRoute,
  onRefreshOutputs,
  outputChannelCount
}) => {
  const [search, setSearch] = useState('');
  const [transModes, setTransModes] = useState<Record<string, 'CROSSFADE' | 'SEAMLESS' | 'MANUAL'>>({});
  const [masterVol, setMasterVol] = useState(0.92);
  const [masterPan, setMasterPan] = useState(0);
  const [masterMute, setMasterMute] = useState(false);
  const [padShimmer, setPadShimmer] = useState(0.55);
  const [padFilter, setPadFilter] = useState(0.62);
  const [padDecay, setPadDecay] = useState(0.48);
  const [showSharps, setShowSharps] = useState(false);
  const [timeSig, setTimeSig] = useState<string>(activeSong?.timeSignature || '4/4');
  const [clickVol, setClickVol] = useState(0.75);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isFading, setIsFading] = useState(false);
  const [linkInfo, setLinkInfo] = useState<{ url: string; qrDataUrl: string | null; apps: any[] }>({
    url: 'http://127.0.0.1:9800',
    qrDataUrl: null,
    apps: []
  });
  const tapTimesRef = useRef<number[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeSong?.timeSignature) setTimeSig(activeSong.timeSignature);
  }, [activeSong?.id]);

  // Ref para manejar comandos remotos desde QR / Sanctum Link
  const latestRef = useRef<any>({});
  latestRef.current = {
    onPlay, onPause, onStop, activeSong, activeArrangement, activeSetlist, songs,
    padActive, padKey, setPadActive, audioEngine, deviceManager, onSelectSong
  };

  useEffect(() => {
    const sl = (window as any).sanctumLink;
    if (!sl?.getInfo) return;
    let alive = true;
    const loadInfo = async () => {
      try {
        const info = await sl.getInfo();
        if (alive && info) {
          setLinkInfo({
            url: info.urls?.[0] || 'http://127.0.0.1:9800',
            qrDataUrl: info.qrDataUrl || null,
            apps: Array.isArray(info.apps) ? info.apps : []
          });
        }
      } catch (_e) {}
    };
    loadInfo();
    const t = setInterval(loadInfo, 3000);
    const unsub = sl.onCommand?.((cmd: any) => {
      const ctx = latestRef.current;
      if (!cmd?.type) return;
      if (cmd.type === 'PLAY') ctx.onPlay?.();
      else if (cmd.type === 'PAUSE') ctx.onPause?.();
      else if (cmd.type === 'STOP') ctx.onStop?.();
      else if (cmd.type === 'JUMP_SECTION' && cmd.sectionId) {
        ctx.audioEngine.jumpToSection(cmd.sectionId);
      } else if (cmd.type === 'PAD_TOGGLE') {
        if (ctx.padActive) {
          ctx.audioEngine.padPlayer?.stop(2.0);
          ctx.setPadActive(false);
        } else {
          ctx.audioEngine.padPlayer?.play(ctx.padKey, 2.0);
          ctx.setPadActive(true);
        }
      } else if (cmd.type === 'NEXT' || cmd.type === 'PREV') {
        const list = ctx.activeSetlist?.items?.length
          ? ctx.activeSetlist.items.filter((i: any) => i.song)
          : (ctx.songs || []).map((s: any) => ({ songId: s.id, song: s }));
        if (!list.length) return;
        const idx = list.findIndex((i: any) => (i.songId || i.song?.id) === ctx.activeSong?.id);
        const nextIdx = (idx + (cmd.type === 'NEXT' ? 1 : -1) + list.length) % list.length;
        const it = list[nextIdx];
        if (it?.song) ctx.onSelectSong(it.song, it.arrangementId, it.scheduledKey, it.scheduledBpm);
      }
    });
    return () => { alive = false; clearInterval(t); unsub?.(); };
  }, []);

  // Enviar telemetria a Sanctum Link (:9800) cada vez que cambia estado relevante
  const lastPushRef = useRef(0);
  useEffect(() => {
    const sl = (window as any).sanctumLink;
    if (!sl?.pushState) return;
    const now = Date.now();
    if (telemetry.isPlaying && now - lastPushRef.current < 260) return;
    lastPushRef.current = now;
    const curSec = activeArrangement?.sections?.find((s: any) => s.id === telemetry.activeSectionId);
    sl.pushState({
      songTitle: activeSong?.title || '',
      key: activeSong?.originalKey || 'C',
      bpm: Math.round((activeSong?.bpm || 120) * (telemetry.tempoMultiplier || 1)),
      timeSignature: timeSig,
      section: curSec?.name || '',
      activeSectionId: telemetry.activeSectionId || null,
      sections: (activeArrangement?.sections || []).map((s: any) => ({ id: s.id, name: s.name })),
      isPlaying: !!telemetry.isPlaying,
      positionSeconds: telemetry.positionSeconds || 0,
      durationSeconds: telemetry.durationSeconds || 0,
      padActive,
      padKey
    });
  }, [activeSong, activeArrangement, telemetry.isPlaying, Math.floor((telemetry.positionSeconds || 0) * 2), telemetry.activeSectionId, padActive, padKey, timeSig]);

  // Lista del repertorio izquierdo
  const setlistEntries = useMemo(() => {
    const base = activeSetlist?.items?.length
      ? activeSetlist.items.filter((i: any) => i.song)
      : (songs || []).map((s: any) => ({ songId: s.id, song: s, transitionType: 'SEAMLESS' }));
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((it: any) => (it.song?.title || '').toLowerCase().includes(q));
  }, [activeSetlist, songs, search]);

  const sections: any[] = activeArrangement?.sections || [];
  const lastSecEnd = sections.length ? Math.max(...sections.map((s) => Number(s.endTime) || 0)) : 230;
  const totalDur = telemetry.durationSeconds || lastSecEnd || 230;
  const effectiveBpm = Math.round((activeSong?.bpm || 120) * (telemetry.tempoMultiplier || 1));

  // Tap Tempo real
  const handleTapTempo = () => {
    const now = performance.now();
    const list = tapTimesRef.current.filter((t) => now - t < 2400);
    list.push(now);
    tapTimesRef.current = list;
    if (list.length >= 2) {
      let sum = 0;
      for (let i = 1; i < list.length; i++) sum += list[i] - list[i - 1];
      const avgMs = sum / (list.length - 1);
      const bpm = Math.max(45, Math.min(220, Math.round(60000 / avgMs)));
      const base = activeSong?.bpm || 120;
      audioEngine.setTempoMultiplier(Math.max(0.5, Math.min(1.6, bpm / base)));
    }
  };

  // Fade out suave de 4s
  const handleFadeOut = () => {
    if (isFading || !activeSong?.tracks?.length) {
      onStop();
      return;
    }
    setIsFading(true);
    const startVols = activeSong.tracks.map((t: any) => ({
      id: t.id,
      v: trackState[t.id]?.volume ?? 0.85
    }));
    const steps = 20;
    let i = 0;
    const iv = setInterval(() => {
      i++;
      const factor = Math.max(0, 1 - i / steps);
      startVols.forEach((sv: any) => audioEngine.setTrackVolume(sv.id, sv.v * factor));
      if (i >= steps) {
        clearInterval(iv);
        onStop();
        startVols.forEach((sv: any) => audioEngine.setTrackVolume(sv.id, sv.v));
        setIsFading(false);
      }
    }, 180);
  };

  const lyricsOnline = linkInfo.apps.some((a) => String(a.app || a.id).toLowerCase().includes('lyrics'));
  const keysOnline = linkInfo.apps.some((a) => String(a.app || a.id).toLowerCase().includes('keys'));
  const realTracks: any[] = activeSong?.tracks || [];
  const showStandbyMixer = realTracks.length === 0;
  const shownSections = sections.length ? sections : STANDBY_SECTIONS;
  const padKeys = showSharps ? SHARP_KEYS : NATURAL_KEYS;
  const masterMeterLevel = masterMute ? 0 : (telemetry.masterMeter || 0) * masterVol;

  return (
    <div className="h-full w-full grid grid-cols-[248px_minmax(0,1fr)_258px] xl:grid-cols-[268px_minmax(0,1fr)_274px] gap-2.5 min-h-0">
      {/* ===== 1. COLUMNA IZQUIERDA: SETLIST ===== */}
      <aside className="sanctum-panel rounded-2xl p-3 flex flex-col min-h-0 overflow-hidden">
        <div className="flex items-center justify-between mb-2.5 shrink-0">
          <span className="text-[11px] font-extrabold tracking-[0.09em] text-zinc-200 uppercase">
            Repertorio ({setlistEntries.length})
          </span>
          <button
            onClick={onOpenLibrary}
            className="px-2 py-1 rounded-lg bg-[#1c2336] hover:bg-rose-500/25 border border-slate-700/60 hover:border-rose-500/50 text-[10px] font-bold text-zinc-200 flex items-center gap-1 transition"
          >
            <Plus className="w-3 h-3" /> ADD
          </button>
        </div>

        <div className="relative mb-2.5 shrink-0">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar canción..."
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg sanctum-inset text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/60"
          />
        </div>

        <div className="flex-1 overflow-y-auto sanctum-scroll space-y-2 pr-0.5">
          {setlistEntries.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-700/70 p-4 text-center mt-2">
              <p className="text-[11px] text-zinc-400">Sin canciones cargadas aún.</p>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="mt-2.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-rose-500 to-pink-600 text-white text-[10px] font-bold shadow-[0_0_16px_rgba(244,63,94,0.4)]"
              >
                Cargar stems locales
              </button>
            </div>
          )}

          {setlistEntries.map((item: any, idx: number) => {
            const s = item.song;
            const isActive = activeSong?.id === s.id;
            const mode = transModes[s.id] || (item.transitionType as any) || 'SEAMLESS';
            const durSec = isActive ? totalDur : (s.durationSeconds || 270);
            const prog = isActive && totalDur > 0 ? Math.min(100, ((telemetry.positionSeconds || 0) / totalDur) * 100) : 0;

            return (
              <div
                key={`${s.id}-${idx}`}
                className={`rounded-xl p-2.5 border transition cursor-pointer ${
                  isActive
                    ? 'border-rose-500 bg-gradient-to-br from-rose-500/18 via-[#171c2e] to-[#111624] shadow-[0_0_20px_rgba(244,63,94,0.28)]'
                    : 'border-slate-700/45 bg-[#101523]/90 hover:border-slate-600/70'
                }`}
                onClick={() => onSelectSong(s, item.arrangementId, item.scheduledKey, item.scheduledBpm)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[12px] font-bold text-white truncate">
                      {idx + 1}. {s.title}
                    </div>
                    <div className="text-[10px] text-zinc-400 mt-0.5 tabular-nums">
                      {item.scheduledBpm || s.bpm || 120} BPM · Key{' '}
                      <span className={isActive ? 'text-rose-300 font-bold' : 'text-zinc-300 font-semibold'}>
                        {item.scheduledKey || s.originalKey || 'C'}
                      </span>{' '}
                      · {fmtShort(durSec)}
                    </div>
                  </div>
                  {isActive && (
                    <span className="w-5 h-5 rounded-full bg-rose-500/20 border border-rose-500/50 flex items-center justify-center shrink-0">
                      <span className="w-0 h-0 border-l-[6px] border-l-rose-400 border-y-[4px] border-y-transparent ml-0.5" />
                    </span>
                  )}
                </div>

                {/* Barra progreso */}
                <div className="h-[4px] w-full rounded-full bg-slate-800/90 mt-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-150 ${
                      isActive ? 'bg-gradient-to-r from-rose-500 to-pink-500' : 'bg-slate-600'
                    }`}
                    style={{ width: `${isActive ? Math.max(4, prog) : 0}%` }}
                  />
                </div>

                {/* Toggles de transicion */}
                <div className="grid grid-cols-3 gap-1 mt-2" onClick={(e) => e.stopPropagation()}>
                  {([
                    { id: 'CROSSFADE', label: 'CROSS', icon: Shuffle },
                    { id: 'SEAMLESS', label: 'SEAM', icon: ArrowRightLeft },
                    { id: 'MANUAL', label: 'MAN', icon: Hand }
                  ] as const).map((opt) => {
                    const Icon = opt.icon;
                    const sel = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => setTransModes((p) => ({ ...p, [s.id]: opt.id }))}
                        className={`py-0.5 rounded text-[8.5px] font-bold flex items-center justify-center gap-0.5 border transition ${
                          sel
                            ? 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                            : 'bg-slate-900/70 border-slate-800 text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        <Icon className="w-2.5 h-2.5" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* ===== 2. COLUMNA CENTRAL: ARREGLO + CUE PADS + CONSOLA 10 CANALES ===== */}
      <section className="flex flex-col gap-2.5 min-h-0 min-w-0 h-full">
        {/* PANEL SUPERIOR: ARREGLO + PADS */}
        <div className="sanctum-panel rounded-2xl p-3 shrink-0 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-extrabold tracking-[0.08em] text-zinc-200 uppercase truncate">
              Arreglo:{' '}
              <span className="text-white">
                {activeSong?.title ? activeSong.title.toUpperCase() : 'ESTACIÓN EN ESPERA'}
              </span>{' '}
              <span className="text-zinc-400 font-semibold">
                [KEY {activeSong?.originalKey || 'C'} · {effectiveBpm} BPM · {timeSig}]
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {telemetry.loopSectionId && (
                <button
                  onClick={() => {
                    audioEngine.setSectionLoop(null);
                    deviceManager.sendCommand('LOOP_SECTION', { loopSectionId: null });
                  }}
                  className="px-2 py-1 rounded-lg bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-bold flex items-center gap-1"
                >
                  <Repeat className="w-3 h-3" /> QUITAR LOOP
                </button>
              )}
              {detectedSummary && onOpenAnalyzer && (
                <button
                  onClick={onOpenAnalyzer}
                  className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[9.5px] font-bold flex items-center gap-1 transition"
                  title="Clic para editar BPM, tonalidad, compás o secciones"
                >
                  {detectedSummary}
                </button>
              )}
              {onOpenAnalyzer && (
                <button
                  onClick={onOpenAnalyzer}
                  disabled={isAnalyzing}
                  className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-rose-500/20 to-pink-500/20 hover:from-rose-500/35 hover:to-pink-500/35 border border-rose-500/50 text-[10px] font-bold text-rose-200 flex items-center gap-1.5 transition"
                  title="Auto-detectar o editar BPM, tonalidad, compás y secciones"
                >
                  <Sparkles className={`w-3 h-3 text-rose-400 ${isAnalyzing ? 'animate-spin' : ''}`} />
                  {isAnalyzing ? 'Analizando...' : 'Analizar'}
                </button>
              )}
              {onRefreshOutputs && (
                <button
                  onClick={onRefreshOutputs}
                  className="px-2 py-1 rounded-lg bg-[#141b2c] hover:bg-cyan-500/20 border border-slate-700/60 hover:border-cyan-500/50 text-[9.5px] font-bold text-cyan-300 transition"
                  title="Detectar canales de salida de tu interfaz de audio"
                >
                  {outputChannelCount ? `${outputChannelCount} salidas` : 'Salidas'}
                </button>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg bg-[#1a2236] hover:bg-rose-500/20 border border-slate-700/60 hover:border-rose-500/50 text-[10px] font-bold text-zinc-200 flex items-center gap-1.5 transition"
              >
                <Upload className="w-3 h-3 text-rose-400" /> Cargar stems
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  onLoadLocalOnly(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* FORMA DE ONDA POR SECCIONES */}
          <ArrangementWaveform
            sections={sections}
            duration={totalDur}
            position={telemetry.positionSeconds || 0}
            bpm={effectiveBpm}
            timeSig={timeSig}
            activeSectionId={telemetry.activeSectionId}
            songSeed={activeSong?.id || 'default'}
            mixPeaks={mixPeaks}
            onSeek={(t) => audioEngine.seekTo(t)}
          />

          {/* FILA DE CUE PADS TACTILES */}
          <div className="grid grid-cols-8 gap-2">
            {shownSections.slice(0, 6).map((sec, idx) => {
              const pal = colorForSection(sec.name, idx);
              const isReal = sections.length > 0;
              const isCurrent = isReal && telemetry.activeSectionId === sec.id;
              const isLoop = isReal && telemetry.loopSectionId === sec.id;
              return (
                <button
                  key={sec.id}
                  onClick={() => {
                    if (!isReal) {
                      onOpenSections();
                      return;
                    }
                    audioEngine.jumpToSection(sec.id);
                    deviceManager.sendCommand('JUMP_SECTION', { activeSectionId: sec.id, positionSeconds: sec.startTime });
                  }}
                  className={`relative h-[58px] rounded-xl px-2 flex flex-col items-center justify-center overflow-hidden border transition active:scale-[0.97] ${
                    isCurrent
                      ? 'bg-gradient-to-b from-rose-500/30 to-[#161a29] border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.45)]'
                      : 'bg-gradient-to-b from-[#1e263b] to-[#121725] border-slate-700/60 hover:border-slate-500/80'
                  }`}
                >
                  <span className={`text-[11px] font-extrabold tracking-wider uppercase truncate max-w-full ${isCurrent ? 'text-white' : 'text-zinc-200'}`}>
                    {sec.name}
                  </span>
                  <span className="text-[8.5px] font-semibold mt-0.5 text-zinc-400 tracking-wider">
                    {isLoop ? 'LOOP ACTIVO' : isCurrent ? 'EN VIVO' : isReal ? `${fmtShort(sec.startTime)}` : 'CONFIGURAR'}
                  </span>
                  <span
                    className="absolute bottom-0 left-0 right-0 h-[4px]"
                    style={{ backgroundColor: isLoop ? '#f59e0b' : pal.hex, boxShadow: isCurrent ? `0 0 10px ${pal.hex}` : 'none' }}
                  />
                </button>
              );
            })}

            {/* HOLD / REPEAT */}
            <button
              onClick={() => {
                const target = telemetry.loopSectionId
                  ? null
                  : (telemetry.activeSectionId || sections[0]?.id || null);
                if (!target) return;
                audioEngine.setSectionLoop(target);
                deviceManager.sendCommand('LOOP_SECTION', { loopSectionId: target });
              }}
              className={`relative h-[58px] rounded-xl px-1.5 flex flex-col items-center justify-center overflow-hidden border transition active:scale-[0.97] ${
                telemetry.loopSectionId
                  ? 'bg-gradient-to-b from-amber-500/30 to-[#1d1812] border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.4)]'
                  : 'bg-gradient-to-b from-[#25221a] to-[#16151c] border-amber-500/35 hover:border-amber-400/70'
              }`}
            >
              <span className="text-[10px] font-extrabold tracking-wider text-amber-200 uppercase">HOLD / REP</span>
              <span className="text-[8.5px] text-amber-400/80 font-semibold mt-0.5">
                {telemetry.loopSectionId ? 'ACTIVO' : 'BUCLE'}
              </span>
              <span className="absolute bottom-0 left-0 right-0 h-[4px] bg-amber-500" />
            </button>

            {/* FADE OUT */}
            <button
              onClick={handleFadeOut}
              disabled={isFading}
              className="relative h-[58px] rounded-xl px-1.5 flex flex-col items-center justify-center overflow-hidden border border-rose-500/40 bg-gradient-to-b from-[#2b1520] to-[#17121b] hover:border-rose-400 transition active:scale-[0.97]"
            >
              <span className="text-[10px] font-extrabold tracking-wider text-rose-200 uppercase">
                {isFading ? 'BAJANDO...' : 'FADE OUT'}
              </span>
              <span className="text-[8.5px] text-rose-400/80 font-semibold mt-0.5">4.0s</span>
              <span className="absolute bottom-0 left-0 right-0 h-[4px] bg-rose-500" />
            </button>
          </div>
        </div>

        {/* PANEL INFERIOR: CONSOLA MEZCLADORA DE 10 CANALES */}
        <div className="sanctum-panel rounded-2xl p-3 flex-1 min-h-[250px] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between mb-2 shrink-0">
            <span className="text-[11px] font-extrabold tracking-[0.08em] text-zinc-200 uppercase">
              Consola Mezcladora Multitrack ({showStandbyMixer ? '10' : realTracks.length + 1} Canales)
            </span>
            {showStandbyMixer && (
              <span className="text-[10px] text-zinc-400">
                Sube stems o pulsa <button onClick={() => fileInputRef.current?.click()} className="text-rose-400 hover:underline font-semibold">Cargar stems</button> para activar todas las pistas
              </span>
            )}
          </div>

          <div className="flex-1 min-h-0 flex gap-2 overflow-x-auto sanctum-scroll pb-0.5">
            {showStandbyMixer
              ? STANDBY_CHANNELS.map((ch) => {
                  const isClick = ch.id === '__click';
                  const isPad = ch.id === '__pad';
                  const chVol = isClick ? clickVol : isPad ? padVolume : 0.78;
                  const chMute = isClick ? !clickEnabled : isPad ? !padActive : false;
                  const fakeMeter = isClick && telemetry.isPlaying && clickEnabled
                    ? 0.45
                    : isPad && padActive
                      ? padVolume * 0.75
                      : 0;
                  return (
                    <div
                      key={ch.id}
                      className="flex-1 min-w-[72px] max-w-[124px] h-full rounded-xl bg-[#0c111d] border border-slate-800/80 p-1.5 flex flex-col items-center gap-1.5"
                    >
                      <MiniWave seed={ch.name} color={ch.color} active={!chMute && (isClick || isPad)} />
                      <RotaryKnob
                        size={36}
                        value={0}
                        min={-1}
                        max={1}
                        defaultValue={0}
                        bipolar
                        color={ch.color}
                        onChange={() => {}}
                      />
                      <div className="grid grid-cols-2 gap-1 w-full">
                        <button
                          onClick={() => {
                            if (isClick) {
                              const next = !clickEnabled;
                              setClickEnabled(next);
                              audioEngine.clickGuide?.configure({ enabled: next });
                            } else if (isPad) {
                              if (padActive) {
                                audioEngine.padPlayer?.stop(2.0);
                                setPadActive(false);
                              } else {
                                audioEngine.padPlayer?.play(padKey, 2.0);
                                setPadActive(true);
                              }
                            }
                          }}
                          className={`py-1 rounded text-[10px] font-bold border transition ${
                            chMute
                              ? 'bg-rose-600/90 border-rose-400 text-white shadow-[0_0_8px_rgba(244,63,94,0.45)]'
                              : 'bg-[#171d2c] border-slate-700/70 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          M
                        </button>
                        <button className="py-1 rounded text-[10px] font-bold bg-[#171d2c] border border-slate-700/70 text-zinc-500">
                          S
                        </button>
                      </div>
                      <div className="flex-1 min-h-[78px] w-full flex items-center justify-center gap-1.5 px-1">
                        <HardwareFader
                          value={chVol}
                          accent={ch.color}
                          onChange={(v) => {
                            if (isClick) {
                              setClickVol(v);
                              try { (audioEngine.clickGuide as any)?.configure?.({ volume: v }); } catch (_e) {}
                            } else if (isPad) {
                              setPadVolume(v);
                              try { (audioEngine.padPlayer as any)?.setVolume?.(v); } catch (_e) {}
                            }
                          }}
                        />
                        <LedMeter level={fakeMeter} />
                      </div>
                      <div className="w-full text-center">
                        <div
                          className="w-full py-1 rounded-md text-[9.5px] font-extrabold tracking-wider text-zinc-950 truncate px-1"
                          style={{ backgroundColor: ch.color }}
                        >
                          {ch.name}
                        </div>
                        <div className="text-[8.5px] text-zinc-500 font-semibold mt-0.5">{ch.out}</div>
                      </div>
                    </div>
                  );
                })
              : realTracks.map((track, idx) => {
                  const st = trackState[track.id] || { volume: 0.85, pan: 0, muted: false, solo: false };
                  const color = CHANNEL_COLORS[idx % CHANNEL_COLORS.length];
                  const meter = st.muted ? 0 : (telemetry.trackMeters?.[track.id] || 0);
                  return (
                    <div
                      key={track.id}
                      className="flex-1 min-w-[74px] max-w-[128px] h-full rounded-xl bg-[#0c111d] border border-slate-800/80 p-1.5 flex flex-col items-center gap-1.5"
                    >
                      <MiniWave seed={track.name} color={color} active={!st.muted} />
                      <RotaryKnob
                        size={36}
                        value={st.pan}
                        min={-1}
                        max={1}
                        defaultValue={0}
                        bipolar
                        color={color}
                        formatValue={(v) => `PAN ${v === 0 ? 'C' : v > 0 ? `R${Math.round(v * 100)}` : `L${Math.round(-v * 100)}`}`}
                        onChange={(pan) => {
                          setTrackState((prev) => ({ ...prev, [track.id]: { ...st, pan } }));
                          audioEngine.setTrackPan(track.id, pan);
                        }}
                      />
                      <div className="grid grid-cols-2 gap-1 w-full">
                        <button
                          onClick={() => {
                            const muted = !st.muted;
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, muted } }));
                            audioEngine.setTrackMute(track.id, muted);
                          }}
                          className={`py-1 rounded text-[10px] font-bold border transition ${
                            st.muted
                              ? 'bg-rose-600/90 border-rose-400 text-white shadow-[0_0_8px_rgba(244,63,94,0.45)]'
                              : 'bg-[#171d2c] border-slate-700/70 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          M
                        </button>
                        <button
                          onClick={() => {
                            const solo = !st.solo;
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, solo } }));
                            audioEngine.setTrackSolo(track.id, solo);
                          }}
                          className={`py-1 rounded text-[10px] font-bold border transition ${
                            st.solo
                              ? 'bg-amber-500 border-amber-300 text-zinc-950 shadow-[0_0_8px_rgba(245,158,11,0.45)]'
                              : 'bg-[#171d2c] border-slate-700/70 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          S
                        </button>
                      </div>
                      <div className="flex-1 min-h-[78px] w-full flex items-center justify-center gap-1.5 px-1">
                        <HardwareFader
                          value={st.volume}
                          accent={color}
                          onChange={(volume) => {
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, volume } }));
                            audioEngine.setTrackVolume(track.id, volume);
                          }}
                        />
                        <LedMeter level={meter} />
                      </div>
                      <div className="w-full text-center">
                        <div
                          className="w-full py-1 rounded-md text-[9.5px] font-extrabold tracking-wider text-zinc-950 truncate px-1 uppercase"
                          style={{ backgroundColor: color }}
                          title={track.name}
                        >
                          {track.name}
                        </div>
                        <div className="text-[8.5px] text-zinc-500 font-semibold mt-0.5 truncate">
                          {track.category || `OUT ${idx + 1}`}
                        </div>
                      </div>
                    </div>
                  );
                })}

            {/* CANAL MASTER DESTACADO */}
            <div className="shrink-0 w-[86px] xl:w-[96px] h-full rounded-xl bg-gradient-to-b from-rose-500/18 via-[#141422] to-[#0d0f1a] border border-rose-500/65 shadow-[0_0_22px_rgba(244,63,94,0.22)] p-1.5 flex flex-col items-center gap-1.5">
              <MiniWave seed="MASTER" color="#f43f5e" active={!masterMute} />
              <RotaryKnob
                size={36}
                value={masterPan}
                min={-1}
                max={1}
                defaultValue={0}
                bipolar
                color="#f43f5e"
                onChange={setMasterPan}
              />
              <div className="grid grid-cols-2 gap-1 w-full">
                <button
                  onClick={() => {
                    const next = !masterMute;
                    setMasterMute(next);
                    try { (audioEngine as any)?.setMasterMute?.(next); } catch (_e) {}
                  }}
                  className={`py-1 rounded text-[10px] font-bold border transition ${
                    masterMute
                      ? 'bg-rose-600 border-rose-400 text-white'
                      : 'bg-[#211a28] border-rose-500/35 text-rose-200'
                  }`}
                >
                  M
                </button>
                <button className="py-1 rounded text-[10px] font-bold bg-[#211a28] border border-rose-500/25 text-zinc-500">
                  S
                </button>
              </div>
              <div className="flex-1 min-h-[78px] w-full flex items-center justify-center gap-1.5 px-1">
                <HardwareFader
                  value={masterVol}
                  accent="#f43f5e"
                  onChange={(v) => {
                    setMasterVol(v);
                    try { (audioEngine as any)?.setMasterVolume?.(v); } catch (_e) {}
                  }}
                />
                <LedMeter level={masterMeterLevel} />
              </div>
              <div className="w-full text-center">
                <div className="w-full py-1 rounded-md bg-gradient-to-r from-rose-500 to-pink-600 text-[9.5px] font-extrabold tracking-wider text-white">
                  MASTER
                </div>
                <div className="text-[8.5px] text-rose-300/80 font-semibold mt-0.5">OUT 1-2</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== 3. COLUMNA DERECHA: AMBIENT PAD + TEMPO & CLICK + QR LINK ===== */}
      <aside className="flex flex-col gap-2.5 min-h-0 overflow-y-auto sanctum-scroll pr-0.5">
        {/* AMBIENT PAD GENERATOR */}
        <div className="sanctum-panel rounded-2xl p-3 flex flex-col gap-2.5 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-extrabold tracking-[0.08em] text-zinc-200 uppercase">
                Ambient Pad
              </div>
              <div className="text-[9.5px] text-zinc-500">Generador continuo drone</div>
            </div>
            <button
              onClick={() => setShowSharps((v) => !v)}
              className="px-2 py-0.5 rounded bg-[#1a2234] border border-slate-700/60 text-[9.5px] font-bold text-amber-300 hover:border-amber-400/50 transition"
              title="Alternar notas naturales / sostenidos"
            >
              {showSharps ? '♯/♭' : 'NAT'}
            </button>
          </div>

          <div className="flex items-center justify-between gap-1">
            {padKeys.map((k) => {
              const sel = padKey === k;
              return (
                <button
                  key={k}
                  onClick={() => {
                    setPadKey(k);
                    if (padActive) audioEngine.padPlayer?.play(k, 1.5);
                  }}
                  className={`flex-1 h-7 rounded-full text-[11px] font-extrabold transition border ${
                    sel
                      ? 'bg-gradient-to-br from-amber-400 to-orange-500 text-zinc-950 border-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.55)]'
                      : 'bg-[#171d2c] border-slate-700/60 text-zinc-300 hover:border-amber-500/40'
                  }`}
                >
                  {k}
                </button>
              );
            })}
          </div>

          <PadOscilloscope active={padActive} shimmer={padShimmer} filter={padFilter} decay={padDecay} />

          <div className="grid grid-cols-3 gap-1 pt-0.5">
            <RotaryKnob
              size={44}
              value={padShimmer}
              defaultValue={0.55}
              color="#f59e0b"
              label="SHIMMER"
              onChange={(v) => {
                setPadShimmer(v);
                try { (audioEngine.padPlayer as any)?.configure?.({ shimmer: v }); } catch (_e) {}
              }}
            />
            <RotaryKnob
              size={44}
              value={padFilter}
              defaultValue={0.62}
              color="#fbbf24"
              label="FILTER"
              onChange={(v) => {
                setPadFilter(v);
                try { (audioEngine.padPlayer as any)?.configure?.({ filter: v }); } catch (_e) {}
              }}
            />
            <RotaryKnob
              size={44}
              value={padDecay}
              defaultValue={0.48}
              color="#fb923c"
              label="DECAY"
              onChange={(v) => {
                setPadDecay(v);
                try { (audioEngine.padPlayer as any)?.configure?.({ decay: v }); } catch (_e) {}
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => {
                if (padActive) {
                  audioEngine.padPlayer?.stop(2.0);
                  setPadActive(false);
                  deviceManager.sendCommand('PAD_TOGGLE', { padActive: false });
                } else {
                  audioEngine.padPlayer?.play(padKey, 2.0);
                  setPadActive(true);
                  deviceManager.sendCommand('PAD_TOGGLE', { padActive: true, padKey });
                }
              }}
              className={`py-2 rounded-xl text-[10.5px] font-extrabold tracking-wider border transition ${
                padActive
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 border-amber-300 text-zinc-950 shadow-[0_0_16px_rgba(245,158,11,0.4)]'
                  : 'bg-[#1a2234] border-slate-700/70 text-zinc-200 hover:border-amber-500/50'
              }`}
            >
              {padActive ? 'DETENER PAD' : 'INICIAR PAD'}
            </button>
            <button
              onClick={() => {
                audioEngine.padPlayer?.stop(6.0);
                setPadActive(false);
                deviceManager.sendCommand('PAD_TOGGLE', { padActive: false });
              }}
              className="py-2 rounded-xl text-[10.5px] font-extrabold tracking-wider bg-[#151c2c] border border-slate-700/70 hover:border-slate-500 text-zinc-300 transition"
            >
              FADE 6s
            </button>
          </div>
        </div>

        {/* TEMPO & CLICK */}
        <div className="sanctum-panel rounded-2xl p-3 flex flex-col gap-2.5 shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold tracking-[0.08em] text-zinc-200 uppercase flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-rose-400" /> Tempo & Click
            </span>
            <button
              onClick={() => {
                const next = !clickEnabled;
                setClickEnabled(next);
                audioEngine.clickGuide?.configure({ enabled: next });
              }}
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-extrabold border transition ${
                clickEnabled
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                  : 'bg-zinc-800 border-zinc-700 text-zinc-400'
              }`}
            >
              {clickEnabled ? 'ON' : 'MUTE'}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={handleTapTempo}
              className="w-12 h-8 rounded-lg bg-[#1d2538] hover:bg-rose-500/20 border border-slate-700/70 hover:border-rose-500/50 flex items-center justify-center text-zinc-200 active:scale-95 transition"
              title="Tap Tempo"
            >
              <Hand className="w-4 h-4" />
            </button>
            {['4/4', '3/4', '6/8'].map((ts) => (
              <button
                key={ts}
                onClick={() => setTimeSig(ts)}
                className={`flex-1 h-8 rounded-lg text-[11px] font-bold border transition ${
                  timeSig === ts
                    ? 'bg-rose-500/20 border-rose-500/55 text-rose-200'
                    : 'bg-[#151c2c] border-slate-700/60 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {ts}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 flex flex-col gap-1.5">
              <div className="grid grid-cols-4 gap-1">
                {([
                  { id: 'QUARTER', lbl: '♩' },
                  { id: 'EIGHTH', lbl: '♪' },
                  { id: 'DOTTED_EIGHTH', lbl: '♪.' },
                  { id: 'SIXTEENTH', lbl: '♬' }
                ] as const).map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => {
                      setSubdivision(sub.id as any);
                      audioEngine.clickGuide?.configure({ subdivision: sub.id as any });
                    }}
                    className={`h-7 rounded-md text-[13px] font-bold border transition ${
                      subdivision === sub.id
                        ? 'bg-[#2a334b] border-rose-400/60 text-white'
                        : 'bg-[#121827] border-slate-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sub.lbl}
                  </button>
                ))}
              </div>
              <select
                value={clickSound}
                onChange={(e) => {
                  const val = e.target.value as any;
                  setClickSound(val);
                  audioEngine.clickGuide?.configure({ soundType: val });
                }}
                className="w-full px-2 py-1 rounded-md sanctum-inset text-[10.5px] text-zinc-200 focus:outline-none"
              >
                <option value="DIGITAL">Digital</option>
                <option value="WOODBLOCK">Woodblock</option>
                <option value="COWBELL">Cowbell</option>
                <option value="SOFT_TICK">Soft Tick</option>
              </select>
            </div>
            <RotaryKnob
              size={46}
              value={clickVol}
              defaultValue={0.75}
              color="#94a3b8"
              label="VOL"
              onChange={(v) => {
                setClickVol(v);
                try { (audioEngine.clickGuide as any)?.configure?.({ volume: v }); } catch (_e) {}
              }}
            />
          </div>
        </div>

        {/* SANCTUM LINK REMOTE (QR) */}
        <div className="sanctum-panel rounded-2xl p-3 flex flex-col gap-2 shrink-0">
          <div className="flex items-center gap-1.5 text-[10.5px] font-extrabold tracking-[0.08em] text-emerald-300 uppercase">
            <Wifi className="w-3.5 h-3.5" /> Sanctum Link Remote
          </div>
          <div className="flex items-center gap-2.5">
            <div className="w-[74px] h-[74px] rounded-lg bg-white p-1 shrink-0 flex items-center justify-center shadow">
              {linkInfo.qrDataUrl ? (
                <img src={linkInfo.qrDataUrl} alt="QR Sanctum Link" className="w-full h-full object-contain" />
              ) : (
                <div className="text-[8px] leading-tight font-bold text-zinc-900 text-center px-1">
                  QR LISTO AL INICIAR ELECTRON
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1 text-[9.5px]">
              <div className="font-bold text-zinc-200">
                {linkInfo.apps.length} APPS CONECTADAS
              </div>
              <div className={lyricsOnline ? 'text-emerald-400 font-semibold' : 'text-zinc-400'}>
                LYRICS SYNC: {lyricsOnline ? 'LIVE' : 'STANDBY'}
              </div>
              <div className={keysOnline ? 'text-amber-300 font-semibold' : 'text-zinc-400'}>
                KEYS SYNC: {keysOnline ? 'LIVE' : 'STANDBY'}
              </div>
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(linkInfo.url).catch(() => {});
                  setCopiedUrl(true);
                  setTimeout(() => setCopiedUrl(false), 1600);
                }}
                className="w-full mt-1 px-1.5 py-1 rounded bg-[#141c2e] hover:bg-emerald-500/15 border border-slate-700/70 flex items-center justify-between gap-1 text-[8.5px] font-mono text-zinc-300 transition"
                title={linkInfo.url}
              >
                <span className="truncate">{linkInfo.url.replace('http://', '')}</span>
                {copiedUrl ? <Check className="w-3 h-3 text-emerald-400 shrink-0" /> : <Copy className="w-3 h-3 text-zinc-400 shrink-0" />}
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
};

export default DirectorPlaybackView;