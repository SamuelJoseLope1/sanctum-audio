import React, { useState, useEffect, useRef } from 'react';
import {
  Play, Pause, Square, RotateCcw, Plus, Upload, Music, Sliders,
  Layers, Radio, Cpu, ListMusic, Volume2, VolumeX, Repeat,
  Save, Copy, Wifi, WifiOff, Disc, Settings, Sparkles, Trash2
} from 'lucide-react';
import {
  SongDTO, ArrangementDTO, SectionDTO, SetlistDTO, BusConfiguration,
  CHROMATIC_SCALE, TIME_SIGNATURES, INSTRUMENT_CATEGORIES, SECTION_TYPES,
  AutomationEventDTO, MidiCueDTO
} from '@sanctum/shared';
import {
  audioEngine, EngineTelemetry, deviceManager, offlineStorage,
  ClickSoundType, SubdivisionType, PadPresetType
} from '@sanctum/audio-core';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('sanctum_token'));
  const [user, setUser] = useState<any>(null);
  const [orgs, setOrgs] = useState<any[]>([]);
  const [activeOrg, setActiveOrg] = useState<any>(null);

  // Auth form
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [authError, setAuthError] = useState('');

  // Navigation tabs
  const [activeTab, setActiveTab] = useState<'LIVE' | 'LIBRARY' | 'SECTIONS' | 'AUTOMATIONS' | 'BUSES_MIDI' | 'SETLISTS'>('LIVE');

  // Data
  const [songs, setSongs] = useState<SongDTO[]>([]);
  const [setlists, setSetlists] = useState<SetlistDTO[]>([]);
  const [activeSong, setActiveSong] = useState<SongDTO | null>(null);
  const [activeArrangement, setActiveArrangement] = useState<ArrangementDTO | null>(null);
  const [activeSetlist, setActiveSetlist] = useState<SetlistDTO | null>(null);
  const [buses, setBuses] = useState<BusConfiguration[]>([]);

  // Telemetry & Live state
  const [telemetry, setTelemetry] = useState<EngineTelemetry>({
    isPlaying: false,
    positionSeconds: 0,
    durationSeconds: 0,
    activeSectionId: null,
    loopSectionId: null,
    tempoMultiplier: 1.0,
    semitoneShift: 0,
    trackMeters: {},
    masterMeter: 0
  });
  const [wsConnected, setWsConnected] = useState(false);
  const [connectedDevices, setConnectedDevices] = useState<any[]>([]);
  const [trackState, setTrackState] = useState<Record<string, { volume: number; pan: number; muted: boolean; solo: boolean }>>({});
  const [isLoadingSong, setIsLoadingSong] = useState(false);

  // Click & Pad state
  const [clickEnabled, setClickEnabled] = useState(true);
  const [clickSound, setClickSound] = useState<ClickSoundType>('DIGITAL');
  const [subdivision, setSubdivision] = useState<SubdivisionType>('QUARTER');
  const [countInBars, setCountInBars] = useState(1);
  const [padActive, setPadActive] = useState(false);
  const [padKey, setPadKey] = useState('C');
  const [padVolume, setPadVolume] = useState(0.45);
  const [padPreset, setPadPreset] = useState<PadPresetType>('WARM_SHIMMER');
  const [smpteEnabled, setSmpteEnabled] = useState(false);

  // New Song / Upload modal
  const [newSongTitle, setNewSongTitle] = useState('');
  const [newSongArtist, setNewSongArtist] = useState('');
  const [newSongBpm, setNewSongBpm] = useState(120);
  const [newSongKey, setNewSongKey] = useState('C');
  const [newSongTimeSig, setNewSongTimeSig] = useState('4/4');
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (token) {
      fetchProfile();
    }
  }, [token]);

  async function apiFetch(path: string, options: RequestInit = {}) {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Error de red' }));
      throw new Error(err.error || 'Error en servidor');
    }
    return res.json();
  }

  async function fetchProfile() {
    try {
      const data = await apiFetch('/api/me');
      setUser(data.user);
      setOrgs(data.organizations);
      if (data.organizations.length > 0) {
        const org = data.organizations[0];
        setActiveOrg(org);
        const parsedBuses = JSON.parse(org.busConfigJson || '[]');
        setBuses(parsedBuses);
        await audioEngine.init(parsedBuses, setTelemetry, handleSongEnded);
        connectRealtime(org.id, data.user.id);
        await loadOrgData(org.id);
      }
    } catch {
      handleLogout();
    }
  }

  function connectRealtime(orgId: string, userId: string) {
    deviceManager.connect({
      apiUrl: API_URL,
      organizationId: orgId,
      userId,
      deviceId: `director_${userId}`,
      deviceName: 'Sanctum Director Studio',
      role: 'DIRECTOR',
      onStateUpdate: () => {},
      onDevicesUpdate: setConnectedDevices,
      onConnectionChange: setWsConnected
    });
  }

  async function loadOrgData(orgId: string) {
    const [songsList, setlistsList] = await Promise.all([
      apiFetch(`/api/organizations/${orgId}/songs`),
      apiFetch(`/api/organizations/${orgId}/setlists`)
    ]);
    setSongs(songsList);
    setSetlists(setlistsList);
    if (songsList.length > 0 && !activeSong) {
      await selectSong(songsList[0]);
    }
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const body = isRegister
        ? { email, password, fullName, organizationName: orgName }
        : { email, password, deviceName: 'Sanctum Director Desktop', devicePlatform: 'DIRECTOR_DESKTOP' };
      const data = await apiFetch(endpoint, { method: 'POST', body: JSON.stringify(body) });
      localStorage.setItem('sanctum_token', data.token);
      setToken(data.token);
    } catch (err: any) {
      setAuthError(err.message);
    }
  }

  function handleLogout() {
    audioEngine.stop();
    deviceManager.disconnect();
    localStorage.removeItem('sanctum_token');
    setToken(null);
    setUser(null);
    setActiveOrg(null);
  }

  async function selectSong(song: SongDTO, arrangementId?: string, scheduledKey?: string, scheduledBpm?: number) {
    setIsLoadingSong(true);
    try {
      setActiveSong(song);
      const arr = song.arrangements.find((a) => a.id === arrangementId) || song.arrangements[0] || null;
      setActiveArrangement(arr);

      const initialTracks: Record<string, any> = {};
      song.tracks.forEach((t) => {
        initialTracks[t.id] = {
          volume: t.defaultVolume,
          pan: t.defaultPan,
          muted: t.defaultMuted,
          solo: t.defaultSolo
        };
      });
      setTrackState(initialTracks);
      setPadKey((scheduledKey || song.originalKey || 'C').replace('m', ''));

      await audioEngine.loadSong(song, arr?.id, scheduledKey, scheduledBpm);

      deviceManager.sendCommand('SONG_LOADED', {
        activeSongId: song.id,
        activeArrangementId: arr?.id || null,
        isPlaying: false,
        positionSeconds: 0
      });
    } finally {
      setIsLoadingSong(false);
    }
  }

  function handlePlay() {
    audioEngine.play(undefined, countInBars);
    deviceManager.sendCommand('PLAY', {
      isPlaying: true,
      positionSeconds: audioEngine.getCurrentPosition(),
      tempoMultiplier: telemetry.tempoMultiplier,
      semitoneShift: telemetry.semitoneShift
    });
  }

  function handlePause() {
    audioEngine.pause();
    deviceManager.sendCommand('PAUSE', {
      isPlaying: false,
      positionSeconds: audioEngine.getCurrentPosition()
    });
  }

  function handleStop() {
    audioEngine.stop();
    deviceManager.sendCommand('STOP', {
      isPlaying: false,
      positionSeconds: 0,
      loopSectionId: null
    });
  }

  function handleSongEnded() {
    if (!activeSetlist || !activeSong) return;
    const idx = activeSetlist.items.findIndex((i) => i.songId === activeSong.id);
    if (idx >= 0 && idx < activeSetlist.items.length - 1) {
      const currentItem = activeSetlist.items[idx];
      const nextItem = activeSetlist.items[idx + 1];
      if (currentItem.transitionType !== 'MANUAL' && nextItem.song) {
        selectSong(nextItem.song, nextItem.arrangementId, nextItem.scheduledKey, nextItem.scheduledBpm).then(() => {
          handlePlay();
        });
      }
    }
  }

  async function handleCreateSong(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrg || !newSongTitle) return;
    const created = await apiFetch(`/api/organizations/${activeOrg.id}/songs`, {
      method: 'POST',
      body: JSON.stringify({
        title: newSongTitle,
        artist: newSongArtist,
        bpm: newSongBpm,
        originalKey: newSongKey,
        timeSignature: newSongTimeSig
      })
    });
    setNewSongTitle('');
    setNewSongArtist('');
    await loadOrgData(activeOrg.id);
    await selectSong(created);
  }

  async function handleUploadStems(files: FileList | null) {
    if (!files || files.length === 0 || !activeOrg || !activeSong) return;
    const formData = new FormData();
    Array.from(files).forEach((file) => {
      if (file.type.startsWith('audio/') || /\.(wav|mp3|flac|ogg|m4a)$/i.test(file.name)) {
        formData.append('files', file, file.name);
      }
    });
    await apiFetch(`/api/organizations/${activeOrg.id}/songs/${activeSong.id}/tracks/upload`, {
      method: 'POST',
      body: formData
    });
    const refreshedSongs = await apiFetch(`/api/organizations/${activeOrg.id}/songs`);
    setSongs(refreshedSongs);
    const updated = refreshedSongs.find((s: SongDTO) => s.id === activeSong.id);
    if (updated) await selectSong(updated);
  }

  async function handleSaveArrangement() {
    if (!activeOrg || !activeArrangement) return;
    const updated = await apiFetch(
      `/api/organizations/${activeOrg.id}/arrangements/${activeArrangement.id}`,
      {
        method: 'PUT',
        body: JSON.stringify(activeArrangement)
      }
    );
    setActiveArrangement(updated);
    await loadOrgData(activeOrg.id);
  }

  function addSection() {
    if (!activeArrangement) return;
    const lastEnd = activeArrangement.sections.length > 0
      ? activeArrangement.sections[activeArrangement.sections.length - 1].endTime
      : 0;
    const newSec: SectionDTO = {
      id: `temp_${Date.now()}`,
      arrangementId: activeArrangement.id,
      name: `Sección ${activeArrangement.sections.length + 1}`,
      type: 'CHORUS',
      startTime: lastEnd,
      endTime: lastEnd + 16,
      loopEnabled: false,
      loopCount: 0,
      color: '#6366f1',
      orderIndex: activeArrangement.sections.length
    };
    setActiveArrangement({
      ...activeArrangement,
      sections: [...activeArrangement.sections, newSec]
    });
  }

  function addAutomation() {
    if (!activeArrangement) return;
    const newAuto: AutomationEventDTO = {
      id: `auto_${Date.now()}`,
      arrangementId: activeArrangement.id,
      name: 'Subir Pad en Coro',
      triggerType: 'TIME',
      triggerTime: Math.round(telemetry.positionSeconds),
      targetType: 'PAD_ACTIVE',
      value: 1,
      stringValue: activeSong?.originalKey || 'C'
    };
    setActiveArrangement({
      ...activeArrangement,
      automations: [...activeArrangement.automations, newAuto]
    });
  }

  function addMidiCue() {
    if (!activeArrangement) return;
    const newCue: MidiCueDTO = {
      id: `midi_${Date.now()}`,
      arrangementId: activeArrangement.id,
      name: 'ProPresenter Slide Next',
      triggerTime: Math.round(telemetry.positionSeconds),
      channel: 1,
      messageType: 'NOTE_ON',
      data1: 60,
      data2: 127,
      integrationTarget: 'PROPRESENTER'
    };
    setActiveArrangement({
      ...activeArrangement,
      midiCues: [...activeArrangement.midiCues, newCue]
    });
  }

  // PANTALLA DE LOGIN / REGISTRO
  if (!token) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 p-6">
        <div className="w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-2xl p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center">
              <Disc className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">SANCTUM DIRECTOR</h1>
              <p className="text-xs text-zinc-400">Estación Multitrack Profesional para Iglesias</p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/40 text-red-400 text-sm">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            {isRegister && (
              <>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nombre Completo</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Nombre de la Iglesia / Ministerio</label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Correo Electrónico</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Contraseña</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg font-semibold text-sm transition"
            >
              {isRegister ? 'Crear Cuenta y Ministerio' : 'Iniciar Sesión en Director'}
            </button>
          </form>

          <button
            onClick={() => setIsRegister(!isRegister)}
            className="mt-4 w-full text-center text-xs text-zinc-400 hover:text-zinc-200"
          >
            {isRegister ? '¿Ya tienes cuenta? Inicia sesión' : '¿Nuevo ministerio? Regístrate gratis'}
          </button>
        </div>
      </div>
    );
  }

  const effectiveBpm = Math.round((activeSong?.bpm || 120) * telemetry.tempoMultiplier);

  return (
    <div className="h-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* BARRA SUPERIOR DE TRANSPORTE MAESTRO */}
      <header className="h-16 bg-zinc-900 border-b border-zinc-800 px-4 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-indigo-600 flex items-center justify-center">
            <Disc className="w-5 h-5" />
          </div>
          <div>
            <div className="font-bold text-sm leading-none">{activeSong?.title || 'Sin canción cargada'}</div>
            <div className="text-xs text-zinc-400 mt-1">
              {activeOrg?.name} • {activeArrangement?.name || 'Original'}
            </div>
          </div>
        </div>

        {/* CONTROLES DE TRANSPORTE */}
        <div className="flex items-center gap-2 bg-zinc-950 px-3 py-1.5 rounded-xl border border-zinc-800">
          <button
            onClick={() => audioEngine.seekTo(0)}
            className="p-2 hover:bg-zinc-800 rounded-lg text-zinc-300"
            title="Reiniciar"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          {!telemetry.isPlaying ? (
            <button
              onClick={handlePlay}
              disabled={!activeSong || isLoadingSong}
              className="p-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-lg text-white"
              title="Play"
            >
              <Play className="w-5 h-5 fill-current" />
            </button>
          ) : (
            <button
              onClick={handlePause}
              className="p-2.5 bg-amber-500 hover:bg-amber-400 rounded-lg text-zinc-950"
              title="Pausa"
            >
              <Pause className="w-5 h-5 fill-current" />
            </button>
          )}
          <button
            onClick={handleStop}
            className="p-2 hover:bg-zinc-800 rounded-lg text-red-400"
            title="Detener"
          >
            <Square className="w-4 h-4 fill-current" />
          </button>

          <div className="h-6 w-px bg-zinc-800 mx-1" />

          {/* RELOJ DE TIEMPO */}
          <div className="font-mono text-lg font-bold px-2 text-indigo-400">
            {Math.floor(telemetry.positionSeconds / 60).toString().padStart(2, '0')}:
            {Math.floor(telemetry.positionSeconds % 60).toString().padStart(2, '0')}
            <span className="text-xs text-zinc-500">
              .{Math.floor((telemetry.positionSeconds % 1) * 10)}
            </span>
          </div>

          <div className="h-6 w-px bg-zinc-800 mx-1" />

          {/* TEMPO Y TONALIDAD EN VIVO */}
          <div className="flex items-center gap-2 text-xs">
            <div className="bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">
              <span className="text-zinc-400 block text-[10px]">BPM</span>
              <div className="flex items-center gap-1 font-bold">
                <button onClick={() => audioEngine.setTempoMultiplier(telemetry.tempoMultiplier - 0.02)} className="px-1 hover:text-indigo-400">-</button>
                <span>{effectiveBpm}</span>
                <button onClick={() => audioEngine.setTempoMultiplier(telemetry.tempoMultiplier + 0.02)} className="px-1 hover:text-indigo-400">+</button>
              </div>
            </div>

            <div className="bg-zinc-900 px-2.5 py-1 rounded border border-zinc-800">
              <span className="text-zinc-400 block text-[10px]">TONO ({telemetry.semitoneShift >= 0 ? `+${telemetry.semitoneShift}` : telemetry.semitoneShift})</span>
              <div className="flex items-center gap-1 font-bold">
                <button
                  onClick={() => {
                    const next = telemetry.semitoneShift - 1;
                    audioEngine.setSemitoneShift(next);
                    deviceManager.sendCommand('KEY_CHANGE', { semitoneShift: next });
                  }}
                  className="px-1 hover:text-indigo-400"
                >-</button>
                <span>{activeSong?.originalKey || 'C'}</span>
                <button
                  onClick={() => {
                    const next = telemetry.semitoneShift + 1;
                    audioEngine.setSemitoneShift(next);
                    deviceManager.sendCommand('KEY_CHANGE', { semitoneShift: next });
                  }}
                  className="px-1 hover:text-indigo-400"
                >+</button>
              </div>
            </div>
          </div>
        </div>

        {/* ESTADO DE SINCRONIZACIÓN Y SALIDA */}
        <div className="flex items-center gap-3">
          <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${wsConnected ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-red-500/10 border-red-500/30 text-red-400'}`}>
            {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{connectedDevices.length} disp.</span>
          </div>
          <button onClick={handleLogout} className="text-xs text-zinc-400 hover:text-white">
            Salir
          </button>
        </div>
      </header>

      {/* NAVEGACIÓN DE MÓDULOS */}
      <nav className="bg-zinc-900/60 border-b border-zinc-800 px-4 flex items-center gap-1 shrink-0">
        {[
          { id: 'LIVE', label: 'Consola en Vivo', icon: Sliders },
          { id: 'LIBRARY', label: 'Biblioteca & Stems', icon: Music },
          { id: 'SECTIONS', label: 'Secciones & Arreglos', icon: Layers },
          { id: 'AUTOMATIONS', label: 'Automatizaciones & MIDI', icon: Sparkles },
          { id: 'BUSES_MIDI', label: 'Buses & Hardware', icon: Cpu },
          { id: 'SETLISTS', label: 'Repertorios', icon: ListMusic }
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center gap-2 px-4 py-2.5 text-xs font-medium border-b-2 transition ${
                activeTab === tab.id
                  ? 'border-indigo-500 text-white bg-zinc-800/40'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* CONTENIDO PRINCIPAL */}
      <main className="flex-1 overflow-auto p-4">
        {activeTab === 'LIVE' && (
          <div className="h-full flex flex-col gap-4">
            {/* BARRA DE SECCIONES EN VIVO (JUMP & LOOP) */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Mapa de Secciones en Vivo (Clic para saltar • Icono Loop para bucle infinito)
                </span>
                {telemetry.loopSectionId && (
                  <button
                    onClick={() => audioEngine.setSectionLoop(null)}
                    className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded border border-amber-500/40"
                  >
                    Desactivar Loop Activo
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {activeArrangement?.sections.length ? (
                  activeArrangement.sections.map((sec) => {
                    const isCurrent = telemetry.activeSectionId === sec.id;
                    const isLooping = telemetry.loopSectionId === sec.id;
                    return (
                      <div
                        key={sec.id}
                        className={`flex items-center rounded-lg border overflow-hidden transition ${
                          isCurrent
                            ? 'border-white ring-2 ring-indigo-500 bg-indigo-600'
                            : 'border-zinc-700 bg-zinc-800 hover:bg-zinc-750'
                        }`}
                      >
                        <button
                          onClick={() => {
                            audioEngine.jumpToSection(sec.id);
                            deviceManager.sendCommand('JUMP_SECTION', { activeSectionId: sec.id, positionSeconds: sec.startTime });
                          }}
                          className="px-3 py-2 text-xs font-bold text-left"
                        >
                          <div>{sec.name}</div>
                          <div className="text-[10px] opacity-75">{sec.startTime}s - {sec.endTime}s</div>
                        </button>
                        <button
                          onClick={() => {
                            const nextLoop = isLooping ? null : sec.id;
                            audioEngine.setSectionLoop(nextLoop);
                            deviceManager.sendCommand('LOOP_SECTION', { loopSectionId: nextLoop });
                          }}
                          className={`px-2 py-3 border-l border-zinc-700 ${isLooping ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400 hover:text-white'}`}
                          title="Loop Sección"
                        >
                          <Repeat className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <p className="text-xs text-zinc-500">No hay secciones definidas. Ve a la pestaña "Secciones & Arreglos" para crear marcadores.</p>
                )}
              </div>
            </div>

            {/* MEZCLADOR MULTIPISTA + CLICK/GUIDE + PAD PLAYER */}
            <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
              {/* CANALES DE PISTAS */}
              <div className="col-span-9 bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex gap-3 overflow-x-auto">
                {activeSong?.tracks.map((track) => {
                  const st = trackState[track.id] || { volume: 0.85, pan: 0, muted: false, solo: false };
                  const meter = telemetry.trackMeters[track.id] || 0;
                  return (
                    <div
                      key={track.id}
                      className="w-28 shrink-0 bg-zinc-950 border border-zinc-800 rounded-xl p-2.5 flex flex-col items-center justify-between"
                    >
                      <div className="w-full text-center">
                        <div className="text-xs font-bold truncate" title={track.name}>{track.name}</div>
                        <div className="text-[10px] text-indigo-400 truncate">{track.category}</div>
                      </div>

                      {/* PANEO ESTÉREO */}
                      <div className="w-full my-1">
                        <div className="flex justify-between text-[9px] text-zinc-500">
                          <span>L</span>
                          <span>PAN {st.pan.toFixed(1)}</span>
                          <span>R</span>
                        </div>
                        <input
                          type="range"
                          min="-1"
                          max="1"
                          step="0.1"
                          value={st.pan}
                          onChange={(e) => {
                            const pan = parseFloat(e.target.value);
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, pan } }));
                            audioEngine.setTrackPan(track.id, pan);
                          }}
                          className="w-full accent-indigo-500 h-1"
                        />
                      </div>

                      {/* FADER + MEDIDOR RMS EN TIEMPO REAL */}
                      <div className="flex items-center gap-2 my-2">
                        <input
                          type="range"
                          min="0"
                          max="1.2"
                          step="0.01"
                          value={st.volume}
                          onChange={(e) => {
                            const volume = parseFloat(e.target.value);
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, volume } }));
                            audioEngine.setTrackVolume(track.id, volume);
                          }}
                          className="fader-vertical accent-indigo-500"
                        />
                        <div className="w-2.5 h-36 bg-zinc-900 rounded-full overflow-hidden flex flex-col justify-end border border-zinc-800">
                          <div
                            className={`w-full transition-all duration-75 ${meter > 0.85 ? 'bg-red-500' : meter > 0.6 ? 'bg-amber-400' : 'bg-emerald-500'}`}
                            style={{ height: `${Math.min(100, meter * 100)}%` }}
                          />
                        </div>
                      </div>

                      {/* MUTE & SOLO */}
                      <div className="grid grid-cols-2 gap-1.5 w-full">
                        <button
                          onClick={() => {
                            const muted = !st.muted;
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, muted } }));
                            audioEngine.setTrackMute(track.id, muted);
                          }}
                          className={`py-1 rounded text-xs font-bold ${st.muted ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}
                        >
                          M
                        </button>
                        <button
                          onClick={() => {
                            const solo = !st.solo;
                            setTrackState((prev) => ({ ...prev, [track.id]: { ...st, solo } }));
                            audioEngine.setTrackSolo(track.id, solo);
                          }}
                          className={`py-1 rounded text-xs font-bold ${st.solo ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-800 text-zinc-400'}`}
                        >
                          S
                        </button>
                      </div>
                    </div>
                  );
                })}
                {(!activeSong || activeSong.tracks.length === 0) && (
                  <div className="w-full flex flex-col items-center justify-center text-zinc-500">
                    <Music className="w-10 h-10 mb-2 opacity-40" />
                    <p className="text-sm">Esta canción no tiene pistas aún. Súbelas en "Biblioteca & Stems".</p>
                  </div>
                )}
              </div>

              {/* PANEL DERECHO: CLICK/GUIDE + PAD PLAYER CONTINUO */}
              <div className="col-span-3 flex flex-col gap-4">
                {/* CLICK & GUIDE ENGINE */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-indigo-400 flex items-center gap-1.5">
                      <Radio className="w-4 h-4" /> Click & Guía
                    </span>
                    <button
                      onClick={() => {
                        const next = !clickEnabled;
                        setClickEnabled(next);
                        audioEngine.clickGuide?.configure({ enabled: next });
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-bold ${clickEnabled ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}
                    >
                      {clickEnabled ? 'ACTIVO' : 'MUTE'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-zinc-400 block mb-1">Sonido</label>
                      <select
                        value={clickSound}
                        onChange={(e) => {
                          const val = e.target.value as ClickSoundType;
                          setClickSound(val);
                          audioEngine.clickGuide?.configure({ soundType: val });
                        }}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5"
                      >
                        <option value="DIGITAL">Digital</option>
                        <option value="WOODBLOCK">Woodblock</option>
                        <option value="COWBELL">Cowbell</option>
                        <option value="SOFT_TICK">Soft Tick</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-zinc-400 block mb-1">Subdivisión</label>
                      <select
                        value={subdivision}
                        onChange={(e) => {
                          const val = e.target.value as SubdivisionType;
                          setSubdivision(val);
                          audioEngine.clickGuide?.configure({ subdivision: val });
                        }}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5"
                      >
                        <option value="QUARTER">Negras (1/4)</option>
                        <option value="EIGHTH">Corcheas (1/8)</option>
                        <option value="TRIPLET">Tresillos</option>
                        <option value="SIXTEENTH">Semicorcheas</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-400">Conteo de entrada:</span>
                    <select
                      value={countInBars}
                      onChange={(e) => setCountInBars(Number(e.target.value))}
                      className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1"
                    >
                      <option value={0}>Sin conteo</option>
                      <option value={1}>1 Compás</option>
                      <option value={2}>2 Compases</option>
                    </select>
                  </div>
                </div>

                {/* PAD PLAYER CONTINUO */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-purple-400">Ambient Pad Player</span>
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
                      className={`px-3 py-1 rounded text-xs font-bold ${padActive ? 'bg-purple-600 text-white' : 'bg-zinc-800 text-zinc-300'}`}
                    >
                      {padActive ? 'DETENER PAD' : 'INICIAR PAD'}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {CHROMATIC_SCALE.map((k) => (
                      <button
                        key={k}
                        onClick={() => {
                          setPadKey(k);
                          if (padActive) {
                            audioEngine.padPlayer?.play(k, 2.0);
                            deviceManager.sendCommand('PAD_KEY', { padKey: k });
                          }
                        }}
                        className={`py-1.5 rounded text-xs font-bold border ${
                          padKey === k
                            ? 'bg-purple-600 border-purple-400 text-white'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {k}
                      </button>
                    ))}
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span>Volumen Pad</span>
                      <span>{Math.round(padVolume * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.02"
                      value={padVolume}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setPadVolume(v);
                        audioEngine.padPlayer?.setVolume(v);
                      }}
                      className="w-full accent-purple-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PESTAÑA BIBLIOTECA Y SUBIDA DE CARPETAS / STEMS */}
        {activeTab === 'LIBRARY' && (
          <div className="grid grid-cols-12 gap-6">
            <div className="col-span-4 bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
              <h2 className="font-bold text-sm">Nueva Canción en Biblioteca</h2>
              <form onSubmit={handleCreateSong} className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="Título de la canción"
                  required
                  value={newSongTitle}
                  onChange={(e) => setNewSongTitle(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2"
                />
                <input
                  type="text"
                  placeholder="Artista / Ministerio"
                  value={newSongArtist}
                  onChange={(e) => setNewSongArtist(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2"
                />
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-zinc-400 block mb-1">BPM</label>
                    <input
                      type="number"
                      value={newSongBpm}
                      onChange={(e) => setNewSongBpm(Number(e.target.value))}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2"
                    />
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Tonalidad</label>
                    <select
                      value={newSongKey}
                      onChange={(e) => setNewSongKey(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2"
                    >
                      {CHROMATIC_SCALE.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-zinc-400 block mb-1">Compás</label>
                    <select
                      value={newSongTimeSig}
                      onChange={(e) => setNewSongTimeSig(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2"
                    >
                      {TIME_SIGNATURES.map((ts) => <option key={ts} value={ts}>{ts}</option>)}
                    </select>
                  </div>
                </div>
                <button type="submit" className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg font-semibold">
                  Crear Canción
                </button>
              </form>

              {activeSong && (
                <div className="pt-4 border-t border-zinc-800 space-y-2">
                  <h3 className="font-bold text-xs text-indigo-400">Subir Stems a: {activeSong.title}</h3>
                  <p className="text-[11px] text-zinc-400">
                    Selecciona múltiples archivos WAV/MP3/FLAC o una carpeta completa. El sistema detectará automáticamente Click, Guía, Batería, Bajo y Guitarras.
                  </p>
                  <input
                    ref={folderInputRef}
                    type="file"
                    multiple
                    accept="audio/*"
                    onChange={(e) => handleUploadStems(e.target.files)}
                    className="block w-full text-xs text-zinc-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-white hover:file:bg-zinc-700"
                  />
                </div>
              )}
            </div>

            <div className="col-span-8 bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <h2 className="font-bold text-sm mb-3">Repertorio Maestro de la Iglesia ({songs.length})</h2>
              <div className="space-y-2">
                {songs.map((s) => (
                  <div
                    key={s.id}
                    className={`p-3 rounded-lg border flex items-center justify-between ${
                      activeSong?.id === s.id ? 'bg-indigo-950/30 border-indigo-500/50' : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-sm">{s.title}</div>
                      <div className="text-xs text-zinc-400">
                        {s.artist || 'Sin artista'} • {s.bpm} BPM • Tono {s.originalKey} • {s.timeSignature} • {s.tracks.length} pistas
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => selectSong(s)}
                        className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-semibold"
                      >
                        Cargar en Consola
                      </button>
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/organizations/${activeOrg.id}/songs/${s.id}/duplicate`, { method: 'POST' });
                          await loadOrgData(activeOrg.id);
                        }}
                        className="p-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-zinc-300"
                        title="Duplicar canción"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* PESTAÑA SECCIONES Y ARREGLOS */}
        {activeTab === 'SECTIONS' && activeArrangement && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-bold text-sm">Editor de Secciones y Arreglos — {activeSong?.title}</h2>
                <p className="text-xs text-zinc-400">Define los tiempos exactos en segundos para saltos y loops sin interrupciones.</p>
              </div>
              <div className="flex gap-2">
                <button onClick={addSection} className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Agregar Sección
                </button>
                <button onClick={handleSaveArrangement} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 rounded-lg text-xs font-semibold flex items-center gap-1">
                  <Save className="w-3.5 h-3.5" /> Guardar Cambios
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {activeArrangement.sections.map((sec, idx) => (
                <div key={sec.id} className="grid grid-cols-12 gap-2 items-center bg-zinc-950 p-2.5 rounded-lg border border-zinc-800 text-xs">
                  <input
                    className="col-span-3 bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5"
                    value={sec.name}
                    onChange={(e) => {
                      const copy = [...activeArrangement.sections];
                      copy[idx] = { ...sec, name: e.target.value };
                      setActiveArrangement({ ...activeArrangement, sections: copy });
                    }}
                  />
                  <select
                    className="col-span-3 bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5"
                    value={sec.type}
                    onChange={(e) => {
                      const copy = [...activeArrangement.sections];
                      copy[idx] = { ...sec, type: e.target.value as any };
                      setActiveArrangement({ ...activeArrangement, sections: copy });
                    }}
                  >
                    {SECTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                  <div className="col-span-2 flex items-center gap-1">
                    <span className="text-zinc-500">Inicio:</span>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5"
                      value={sec.startTime}
                      onChange={(e) => {
                        const copy = [...activeArrangement.sections];
                        copy[idx] = { ...sec, startTime: parseFloat(e.target.value) };
                        setActiveArrangement({ ...activeArrangement, sections: copy });
                      }}
                    />
                  </div>
                  <div className="col-span-2 flex items-center gap-1">
                    <span className="text-zinc-500">Fin:</span>
                    <input
                      type="number"
                      step="0.1"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded px-2 py-1.5"
                      value={sec.endTime}
                      onChange={(e) => {
                        const copy = [...activeArrangement.sections];
                        copy[idx] = { ...sec, endTime: parseFloat(e.target.value) };
                        setActiveArrangement({ ...activeArrangement, sections: copy });
                      }}
                    />
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <button
                      onClick={() => {
                        const copy = activeArrangement.sections.filter((_, i) => i !== idx);
                        setActiveArrangement({ ...activeArrangement, sections: copy });
                      }}
                      className="p-1.5 text-red-400 hover:bg-zinc-900 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PESTAÑA AUTOMATIZACIONES Y MIDI CUES */}
        {activeTab === 'AUTOMATIONS' && activeArrangement && (
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-sm">Automatizaciones de Mezcla y Pads</h3>
                <div className="flex gap-2">
                  <button onClick={addAutomation} className="px-2.5 py-1 bg-indigo-600 rounded text-xs">+ Automatización</button>
                  <button onClick={handleSaveArrangement} className="px-2.5 py-1 bg-emerald-600 rounded text-xs">Guardar</button>
                </div>
              </div>
              {activeArrangement.automations.map((a, idx) => (
                <div key={a.id} className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs space-y-2">
                  <div className="flex justify-between">
                    <input
                      value={a.name}
                      onChange={(e) => {
                        const copy = [...activeArrangement.automations];
                        copy[idx] = { ...a, name: e.target.value };
                        setActiveArrangement({ ...activeArrangement, automations: copy });
                      }}
                      className="bg-zinc-900 border border-zinc-800 rounded px-2 py-1 font-semibold"
                    />
                    <span className="text-zinc-400">Seg: {a.triggerTime}s</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex justify-between items-center">
                <h3 className="font-bold text-sm">MIDI Cues (ProPresenter / OpenLP / FreeShow / Luces)</h3>
                <button onClick={addMidiCue} className="px-2.5 py-1 bg-indigo-600 rounded text-xs">+ MIDI Cue</button>
              </div>
              {activeArrangement.midiCues.map((cue, idx) => (
                <div key={cue.id} className="p-2.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs flex items-center justify-between">
                  <div>
                    <div className="font-bold">{cue.name} ({cue.integrationTarget})</div>
                    <div className="text-zinc-400">Tiempo: {cue.triggerTime}s • Canal {cue.channel} • {cue.messageType} #{cue.data1}</div>
                  </div>
                  <button
                    onClick={() => audioEngine.midiService.sendCue(cue)}
                    className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 rounded text-xs"
                  >
                    Probar Envío
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* PESTAÑA BUSES MULTICANAL Y SMPTE */}
        {activeTab === 'BUSES_MIDI' && (
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="font-bold text-sm">Routing de Salidas Físicas Multicanal (Buses)</h3>
              <p className="text-xs text-zinc-400">
                Asigna cada bus a los canales físicos de tu interfaz de audio USB/Thunderbolt. Ejemplo: Canal 1-2 para Click/Guía a músicos, Canal 3-8 para consola FOH.
              </p>
              {buses.map((bus, idx) => (
                <div key={bus.id} className="p-3 bg-zinc-950 border border-zinc-800 rounded-lg flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold">{bus.name}</div>
                    <div className="text-zinc-400">{bus.isStereo ? 'Estéreo' : 'Mono'}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span>Salida HW:</span>
                    <input
                      type="number"
                      min="1"
                      max="32"
                      value={bus.outputChannelStart + 1}
                      onChange={(e) => {
                        const copy = [...buses];
                        copy[idx] = { ...bus, outputChannelStart: Math.max(0, Number(e.target.value) - 1) };
                        setBuses(copy);
                        audioEngine.configureBuses(copy);
                      }}
                      className="w-16 bg-zinc-900 border border-zinc-800 rounded px-2 py-1"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="font-bold text-sm">Sincronización SMPTE / LTC Timecode</h3>
              <p className="text-xs text-zinc-400">
                Genera señal de código de tiempo LTC a 30fps por salida dedicada para sincronizar ProPresenter, Resolume o consolas de iluminación.
              </p>
              <button
                onClick={() => {
                  const next = !smpteEnabled;
                  setSmpteEnabled(next);
                }}
                className={`px-4 py-2 rounded-lg text-xs font-bold ${smpteEnabled ? 'bg-emerald-600 text-white' : 'bg-zinc-800 text-zinc-300'}`}
              >
                {smpteEnabled ? 'Generador SMPTE LTC Activo (30fps)' : 'Activar Salida SMPTE LTC'}
              </button>
            </div>
          </div>
        )}

        {/* PESTAÑA REPERTORIOS */}
        {activeTab === 'SETLISTS' && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-sm">Repertorios de Servicio ({setlists.length})</h3>
              <button
                onClick={async () => {
                  if (!activeOrg || songs.length === 0) return;
                  await apiFetch(`/api/organizations/${activeOrg.id}/setlists`, {
                    method: 'POST',
                    body: JSON.stringify({
                      title: `Servicio Domingo ${new Date().toLocaleDateString()}`,
                      items: songs.slice(0, 4).map((s) => ({
                        songId: s.id,
                        arrangementId: s.arrangements[0]?.id,
                        scheduledKey: s.originalKey,
                        scheduledBpm: s.bpm,
                        transitionType: 'MANUAL'
                      }))
                    })
                  });
                  await loadOrgData(activeOrg.id);
                }}
                className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-semibold"
              >
                + Crear Repertorio con Biblioteca Actual
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {setlists.map((sl) => (
                <div key={sl.id} className="p-4 bg-zinc-950 border border-zinc-800 rounded-xl space-y-2">
                  <div className="flex justify-between items-center">
                    <div className="font-bold text-sm">{sl.title}</div>
                    <button
                      onClick={() => {
                        setActiveSetlist(sl);
                        if (sl.items[0]?.song) selectSong(sl.items[0].song);
                        setActiveTab('LIVE');
                      }}
                      className="px-2.5 py-1 bg-emerald-600 rounded text-xs font-semibold"
                    >
                      Cargar Repertorio
                    </button>
                  </div>
                  <div className="space-y-1">
                    {sl.items.map((item, i) => (
                      <div key={item.id} className="text-xs text-zinc-400 flex justify-between bg-zinc-900 px-2.5 py-1.5 rounded">
                        <span>{i + 1}. {item.song?.title}</span>
                        <span>Tono {item.scheduledKey} • {item.scheduledBpm} BPM</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
