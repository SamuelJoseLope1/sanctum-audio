import React, { useEffect, useRef, useState } from 'react';
import {
  Play, Pause, Square, SkipBack, SkipForward, Repeat,
  Sliders, Music, Layers, Sparkles, Cpu, ListMusic,
  LogOut, Speaker, Check
} from 'lucide-react';
import { applyOutputDeviceGlobal, listAudioOutputDevices, AudioSinkDevice } from './audioOutputRouter';

const KEYS_12 = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_MAP: Record<string, string> = {
  DB: 'C#', EB: 'D#', GB: 'F#', AB: 'G#', BB: 'A#'
};

function transposeKey(baseKey: string | undefined, shift: number): string {
  const raw = (baseKey || 'C').trim();
  const isMinor = raw.endsWith('m');
  const noteRaw = raw.replace('m', '').toUpperCase();
  const normalized = FLAT_MAP[noteRaw] || noteRaw;
  const idx = KEYS_12.indexOf(normalized);
  if (idx === -1) return raw || 'C';
  const next = KEYS_12[(idx + shift + 120) % 12];
  return isMinor ? `${next}m` : next;
}

function fmtClock(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const m = Math.floor(safe / 60).toString().padStart(2, '0');
  const s = Math.floor(safe % 60).toString().padStart(2, '0');
  const cs = Math.floor((safe % 1) * 100).toString().padStart(2, '0');
  return `${m}:${s}.${cs}`;
}

interface DirectorHeaderProps {
  activeSong: any;
  activeArrangement: any;
  activeOrg: any;
  activeSetlist: any;
  songs: any[];
  telemetry: any;
  effectiveBpm: number;
  countInBars: number;
  isLoadingSong: boolean;
  wsConnected: boolean;
  connectedDevices: any[];
  audioEngine: any;
  deviceManager: any;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onSelectSong: (song: any, arrangementId?: string, key?: string, bpm?: number) => Promise<void> | void;
  onLogout: () => void;
  activeTab: 'LIVE' | 'LIBRARY' | 'SECTIONS' | 'AUTOMATIONS' | 'BUSES_MIDI' | 'SETLISTS';
  setActiveTab: (tab: any) => void;
}

export const DirectorHeader: React.FC<DirectorHeaderProps> = ({
  activeSong,
  activeArrangement,
  activeSetlist,
  songs,
  telemetry,
  effectiveBpm,
  isLoadingSong,
  wsConnected,
  connectedDevices,
  audioEngine,
  deviceManager,
  onPlay,
  onPause,
  onStop,
  onSelectSong,
  onLogout,
  activeTab,
  setActiveTab
}) => {
  const [linkStatus, setLinkStatus] = useState<{ ok: boolean; apps: any[] }>({ ok: false, apps: [] });
  const [showAudioMenu, setShowAudioMenu] = useState(false);
  const [outputs, setOutputs] = useState<AudioSinkDevice[]>([]);
  const [selectedOut, setSelectedOut] = useState<string>('default');
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch('http://127.0.0.1:9800/api/link/status');
        if (!res.ok) throw new Error('offline');
        const data = await res.json();
        if (alive) setLinkStatus({ ok: true, apps: Array.isArray(data.apps) ? data.apps : [] });
      } catch (_e) {
        if (alive) setLinkStatus({ ok: false, apps: [] });
      }
    };
    poll();
    const id = setInterval(poll, 2500);
    return () => { alive = false; clearInterval(id); };
  }, []);

  useEffect(() => {
    if (!showAudioMenu) return;
    listAudioOutputDevices().then(setOutputs).catch(() => {});
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowAudioMenu(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showAudioMenu]);

  const queueItems: any[] = activeSetlist?.items?.length
    ? activeSetlist.items.filter((i: any) => i.song)
    : (songs || []).map((s: any) => ({ songId: s.id, song: s }));

  const currentIdx = activeSong
    ? queueItems.findIndex((i: any) => (i.songId || i.song?.id) === activeSong.id)
    : -1;

  const jumpQueue = (delta: number) => {
    if (!queueItems.length) return;
    const nextIdx = currentIdx < 0
      ? 0
      : (currentIdx + delta + queueItems.length) % queueItems.length;
    const it = queueItems[nextIdx];
    if (it?.song) {
      onSelectSong(it.song, it.arrangementId, it.scheduledKey, it.scheduledBpm);
    }
  };

  const activeSec = activeArrangement?.sections?.find((s: any) => s.id === telemetry.activeSectionId);
  const lastSecEnd = activeArrangement?.sections?.length
    ? Math.max(...activeArrangement.sections.map((s: any) => Number(s.endTime) || 0))
    : 0;
  const totalDur = telemetry.durationSeconds || lastSecEnd || 0;
  const liveKey = transposeKey(activeSong?.originalKey, telemetry.semitoneShift || 0);
  const lyricsOnline = linkStatus.apps.some((a) => String(a.app || a.id).toLowerCase().includes('lyrics'));
  const keysOnline = linkStatus.apps.some((a) => String(a.app || a.id).toLowerCase().includes('keys'));
  const isLooping = !!telemetry.loopSectionId;

  const toggleCurrentLoop = () => {
    const target = isLooping
      ? null
      : (telemetry.activeSectionId || activeArrangement?.sections?.[0]?.id || null);
    audioEngine.setSectionLoop(target);
    deviceManager.sendCommand('LOOP_SECTION', { loopSectionId: target });
  };

  const tabs = [
    { id: 'LIVE', label: 'Consola en Vivo', icon: Sliders },
    { id: 'LIBRARY', label: 'Biblioteca & Stems', icon: Music },
    { id: 'SECTIONS', label: 'Secciones & Arreglos', icon: Layers },
    { id: 'AUTOMATIONS', label: 'Automatizaciones & MIDI', icon: Sparkles },
    { id: 'BUSES_MIDI', label: 'Buses & Hardware', icon: Cpu },
    { id: 'SETLISTS', label: 'Repertorios', icon: ListMusic }
  ];

  return (
    <div className="shrink-0 bg-[#0b0f1a] border-b border-slate-800/80">
      {/* FILA PRINCIPAL DE TRANSPORTE */}
      <header className="h-[68px] px-4 flex items-center justify-between gap-3">
        {/* LOGO Y MARCA */}
        <div className="flex items-center gap-3 min-w-[215px]">
          <img
            src="./logo.svg"
            alt="Sanctum Director"
            className="w-10 h-10 rounded-xl shadow-[0_0_20px_rgba(244,63,94,0.32)] ring-1 ring-rose-500/30"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-extrabold tracking-[0.04em] text-white leading-none">
                SANCTUM DIRECTOR
              </span>
            </div>
            <div className="flex items-center gap-1.5 mt-1">
              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-[9px] font-bold text-rose-300 leading-none">
                LIVE PRO
              </span>
              <span className="text-[10px] text-zinc-400 truncate max-w-[145px]">
                {activeSong?.title || 'Sin canción'}
              </span>
            </div>
          </div>
        </div>

        {/* TRANSPORTE MAESTRO + LCD */}
        <div className="flex items-center gap-3 px-3 py-1.5 rounded-2xl sanctum-inset border border-slate-700/40">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => jumpQueue(-1)}
              className="w-8 h-8 rounded-lg bg-[#161c2c] hover:bg-[#1e263b] border border-slate-700/50 flex items-center justify-center text-zinc-300 transition"
              title="Canción anterior"
            >
              <SkipBack className="w-3.5 h-3.5 fill-current" />
            </button>
            <button
              onClick={onStop}
              className="w-8 h-8 rounded-lg bg-[#161c2c] hover:bg-[#1e263b] border border-slate-700/50 flex items-center justify-center text-zinc-200 transition"
              title="Detener"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
            {!telemetry.isPlaying ? (
              <button
                onClick={onPlay}
                disabled={!activeSong || isLoadingSong}
                className="w-11 h-11 rounded-full bg-gradient-to-br from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 disabled:opacity-40 flex items-center justify-center text-white shadow-[0_0_24px_rgba(244,63,94,0.55)] ring-2 ring-rose-300/30 transition active:scale-95"
                title="Reproducir"
              >
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </button>
            ) : (
              <button
                onClick={onPause}
                className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 flex items-center justify-center text-zinc-950 shadow-[0_0_24px_rgba(245,158,11,0.5)] ring-2 ring-amber-200/40 transition active:scale-95"
                title="Pausar"
              >
                <Pause className="w-5 h-5 fill-current" />
              </button>
            )}
            <button
              onClick={toggleCurrentLoop}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition ${
                isLooping
                  ? 'bg-amber-500/20 border-amber-400/60 text-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                  : 'bg-[#161c2c] hover:bg-[#1e263b] border-slate-700/50 text-zinc-300'
              }`}
              title="Bucle de sección actual"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => jumpQueue(1)}
              className="w-8 h-8 rounded-lg bg-[#161c2c] hover:bg-[#1e263b] border border-slate-700/50 flex items-center justify-center text-zinc-300 transition"
              title="Siguiente canción"
            >
              <SkipForward className="w-3.5 h-3.5 fill-current" />
            </button>
          </div>

          <div className="h-9 w-px bg-slate-700/50 mx-1" />

          {/* LCD DIGITAL */}
          <div className="flex flex-col min-w-[238px]">
            <div className="flex items-baseline gap-1.5 font-mono tabular-nums leading-none">
              <span className="text-[20px] font-bold text-white tracking-tight">
                {fmtClock(telemetry.positionSeconds)}
              </span>
              <span className="text-[12px] text-zinc-500 font-semibold">/</span>
              <span className="text-[16px] font-semibold text-zinc-400">
                {fmtClock(totalDur)}
              </span>
            </div>
            <div className="flex items-center gap-2.5 mt-1 text-[10px] font-semibold tracking-wider text-zinc-400">
              <span className="flex items-center gap-1">
                <button
                  onClick={() => audioEngine.setTempoMultiplier(Math.max(0.5, (telemetry.tempoMultiplier || 1) - 0.02))}
                  className="hover:text-rose-400 px-0.5"
                >−</button>
                <span className="text-zinc-200 tabular-nums">{effectiveBpm}</span> BPM
                <button
                  onClick={() => audioEngine.setTempoMultiplier(Math.min(1.6, (telemetry.tempoMultiplier || 1) + 0.02))}
                  className="hover:text-rose-400 px-0.5"
                >+</button>
              </span>
              <span className="flex items-center gap-1">
                <button
                  onClick={() => {
                    const next = (telemetry.semitoneShift || 0) - 1;
                    audioEngine.setSemitoneShift(next);
                    deviceManager.sendCommand('KEY_CHANGE', { semitoneShift: next });
                  }}
                  className="hover:text-rose-400 px-0.5"
                >−</button>
                KEY <span className="text-rose-400 font-bold">{liveKey}</span>
                <button
                  onClick={() => {
                    const next = (telemetry.semitoneShift || 0) + 1;
                    audioEngine.setSemitoneShift(next);
                    deviceManager.sendCommand('KEY_CHANGE', { semitoneShift: next });
                  }}
                  className="hover:text-rose-400 px-0.5"
                >+</button>
              </span>
              <span>
                COMPÁS <span className="text-zinc-200">{activeSong?.timeSignature || '4/4'}</span>
              </span>
              {activeSec && (
                <span className="text-sky-400 truncate max-w-[90px]">
                  {String(activeSec.name).toUpperCase()}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* PILLS DE ESTADO EN VIVO */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden xl:flex flex-col gap-1 items-end">
            <div className="flex items-center gap-1.5">
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border flex items-center gap-1.5 ${
                linkStatus.ok
                  ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                  : 'bg-zinc-800/70 border-zinc-700 text-zinc-400'
              }`}>
                <span className={`w-1.5 h-1.5 rounded-full ${linkStatus.ok ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-500'}`} />
                SANCTUM LINK :9800
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border ${
                lyricsOnline
                  ? 'bg-sky-500/10 border-sky-500/35 text-sky-300'
                  : 'bg-zinc-800/70 border-zinc-700/70 text-zinc-400'
              }`}>
                LYRICS: {lyricsOnline ? 'CONECTADO' : 'LISTO'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border ${
                keysOnline
                  ? 'bg-amber-500/10 border-amber-500/35 text-amber-300'
                  : 'bg-zinc-800/70 border-zinc-700/70 text-zinc-400'
              }`}>
                KEYS: {keysOnline ? 'SYNC' : 'EN ESPERA'}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold tracking-wider border ${
                wsConnected
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              }`}>
                {wsConnected ? `SYNC: ${connectedDevices.length}` : 'MODO LOCAL'}
              </span>
            </div>
          </div>

          {/* SELECTOR RAPIDO DE SALIDA DE AUDIO */}
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setShowAudioMenu((v) => !v)}
              className="w-8 h-8 rounded-lg bg-[#141a2a] hover:bg-[#1e263b] border border-slate-700/50 flex items-center justify-center text-zinc-300 hover:text-rose-300 transition"
              title="Salida de audio"
            >
              <Speaker className="w-4 h-4" />
            </button>
            {showAudioMenu && (
              <div className="absolute right-0 mt-2 w-64 rounded-xl sanctum-panel p-2 z-50 border border-slate-700/80 shadow-2xl">
                <div className="text-[10px] font-bold tracking-wider uppercase text-zinc-400 px-2 pb-1.5 border-b border-slate-800">
                  Interfaz / Salida de audio
                </div>
                <div className="mt-1 max-h-52 overflow-y-auto sanctum-scroll space-y-0.5">
                  {outputs.length === 0 && (
                    <div className="text-[11px] text-zinc-500 px-2 py-2">Salida predeterminada del sistema</div>
                  )}
                  {outputs.map((d) => (
                    <button
                      key={d.deviceId}
                      onClick={async () => {
                        setSelectedOut(d.deviceId);
                        try { await (applyOutputDeviceGlobal as any)(d.deviceId); } catch (_e) {}
                        setShowAudioMenu(false);
                      }}
                      className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 transition ${
                        selectedOut === d.deviceId
                          ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                          : 'hover:bg-slate-800/70 text-zinc-300'
                      }`}
                    >
                      <span className="truncate">{d.label}</span>
                      {selectedOut === d.deviceId && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={onLogout}
            className="w-8 h-8 rounded-lg bg-[#141a2a] hover:bg-rose-500/20 border border-slate-700/50 hover:border-rose-500/40 flex items-center justify-center text-zinc-400 hover:text-rose-300 transition"
            title="Cerrar sesión"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* NAVEGACION ULTRA COMPACTA */}
      <nav className="h-[32px] px-4 flex items-center gap-1 bg-[#090c15] border-t border-slate-800/50 overflow-x-auto sanctum-scroll">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`h-full px-3 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide border-b-2 transition whitespace-nowrap ${
                active
                  ? 'border-rose-500 text-white bg-gradient-to-t from-rose-500/12 to-transparent'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className={`w-3 h-3 ${active ? 'text-rose-400' : ''}`} />
              {t.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
};

export default DirectorHeader;