import React, { useState, useEffect } from 'react';
import {
  Play, Pause, Square, Download, CheckCircle2, Wifi, WifiOff,
  Radio, Repeat, Volume2, Disc, HardDrive, RefreshCw
} from 'lucide-react';
import { SongDTO, SetlistDTO, RealtimeSessionState, CHROMATIC_SCALE } from '@sanctum/shared';
import { audioEngine, EngineTelemetry, deviceManager, offlineStorage } from '@sanctum/audio-core';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export default function App() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('sanctum_player_token'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [user, setUser] = useState<any>(null);
  const [activeOrg, setActiveOrg] = useState<any>(null);

  const [songs, setSongs] = useState<SongDTO[]>([]);
  const [setlists, setSetlists] = useState<SetlistDTO[]>([]);
  const [activeSong, setActiveSong] = useState<SongDTO | null>(null);
  const [cachedStatus, setCachedStatus] = useState<Record<string, boolean>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [offlineStats, setOfflineStats] = useState({ totalBytes: 0, songsCount: 0, tracksCount: 0 });

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [directorSynced, setDirectorSynced] = useState(false);
  const [followDirector, setFollowDirector] = useState(true);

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

  const [padActive, setPadActive] = useState(false);
  const [padKey, setPadKey] = useState('C');
  const [tab, setTab] = useState<'STAGE' | 'OFFLINE_MANAGER'>('STAGE');

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (token) initializePlayer();
  }, [token]);

  async function initializePlayer() {
    await audioEngine.init(undefined, setTelemetry);
    const stats = await offlineStorage.getStorageStats();
    setOfflineStats(stats);

    try {
      const res = await fetch(`${API_URL}/api/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Offline mode');
      const data = await res.json();
      setUser(data.user);
      const org = data.organizations[0];
      setActiveOrg(org);
      localStorage.setItem('sanctum_cached_org', JSON.stringify(org));

      const [songsRes, setlistsRes] = await Promise.all([
        fetch(`${API_URL}/api/organizations/${org.id}/songs`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API_URL}/api/organizations/${org.id}/setlists`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      const cloudSongs: SongDTO[] = await songsRes.json();
      const cloudSetlists: SetlistDTO[] = await setlistsRes.json();
      setSongs(cloudSongs);
      setSetlists(cloudSetlists);

      for (const sl of cloudSetlists) await offlineStorage.saveSetlist(sl);
      await refreshCachedFlags(cloudSongs);

      deviceManager.connect({
        apiUrl: API_URL,
        organizationId: org.id,
        userId: data.user.id,
        deviceId: `player_${data.user.id}_${Date.now()}`,
        deviceName: 'Sanctum Stage Player',
        role: 'PLAYER',
        onStateUpdate: handleDirectorState,
        onConnectionChange: setDirectorSynced
      });
    } catch {
      // Recuperación automática en modo 100% sin internet
      const savedOrgRaw = localStorage.getItem('sanctum_cached_org');
      if (savedOrgRaw) {
        const org = JSON.parse(savedOrgRaw);
        setActiveOrg(org);
        const localSongs = await offlineStorage.getCachedSongs(org.id);
        const localSetlists = await offlineStorage.getCachedSetlists(org.id);
        setSongs(localSongs);
        setSetlists(localSetlists);
        await refreshCachedFlags(localSongs);
      }
    }
  }

  async function refreshCachedFlags(songList: SongDTO[]) {
    const map: Record<string, boolean> = {};
    for (const s of songList) {
      map[s.id] = await offlineStorage.isSongCachedOffline(s);
    }
    setCachedStatus(map);
    setOfflineStats(await offlineStorage.getStorageStats());
  }

  function handleDirectorState(state: RealtimeSessionState) {
    if (!followDirector) return;
    if (state.activeSongId && state.activeSongId !== activeSong?.id) {
      const target = songs.find((s) => s.id === state.activeSongId);
      if (target) {
        loadSongIntoStage(target, state.activeArrangementId || undefined);
      }
    }
    if (state.isPlaying && !audioEngine.getCurrentPosition()) {
      audioEngine.play(state.positionSeconds);
    } else if (!state.isPlaying) {
      audioEngine.pause();
    }
    if (state.semitoneShift !== undefined) {
      audioEngine.setSemitoneShift(state.semitoneShift);
    }
  }

  async function loadSongIntoStage(song: SongDTO, arrangementId?: string) {
    setActiveSong(song);
    setPadKey((song.originalKey || 'C').replace('m', ''));
    await audioEngine.loadSong(song, arrangementId);
  }

  async function handleDownloadOffline(song: SongDTO) {
    setDownloadingId(song.id);
    try {
      await offlineStorage.downloadAndCacheSong(song);
      await refreshCachedFlags(songs);
    } finally {
      setDownloadingId(null);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${API_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, deviceName: 'Sanctum Player Mobile/Tablet', devicePlatform: 'PLAYER_MOBILE' })
    });
    if (res.ok) {
      const data = await res.json();
      localStorage.setItem('sanctum_player_token', data.token);
      setToken(data.token);
    }
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-6">
        <form onSubmit={handleLogin} className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Disc className="w-8 h-8 text-emerald-500" />
            <div>
              <h1 className="font-bold text-lg">SANCTUM PLAYER</h1>
              <p className="text-xs text-zinc-400">Reproducción en Escenario & Offline</p>
            </div>
          </div>
          <input
            type="email"
            placeholder="Correo electrónico"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full bg-black border border-zinc-800 rounded-xl p-3 text-sm"
          />
          <input
            type="password"
            placeholder="Contraseña"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full bg-black border border-zinc-800 rounded-xl p-3 text-sm"
          />
          <button type="submit" className="w-full py-3 bg-emerald-600 rounded-xl font-bold text-sm">
            Conectar Player
          </button>
        </form>
      </div>
    );
  }

  const activeArrangement = activeSong?.arrangements[0];

  return (
    <div className="min-h-screen bg-black text-white flex flex-col">
      {/* HEADER DE ESTADO DE ESCENARIO */}
      <header className="bg-zinc-950 border-b border-zinc-800 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Disc className="w-6 h-6 text-emerald-500" />
          <div>
            <div className="font-bold text-sm">{activeSong?.title || 'Selecciona una canción'}</div>
            <div className="text-[11px] text-zinc-400">{activeOrg?.name}</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setFollowDirector(!followDirector)}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border ${
              directorSynced && followDirector
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
                : 'bg-zinc-900 border-zinc-800 text-zinc-400'
            }`}
          >
            {directorSynced ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {followDirector ? 'Sync Director ON' : 'Modo Local'}
          </button>

          <button
            onClick={() => setTab(tab === 'STAGE' ? 'OFFLINE_MANAGER' : 'STAGE')}
            className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs font-semibold flex items-center gap-1.5"
          >
            <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
            {tab === 'STAGE' ? 'Descargas Offline' : 'Volver a Escenario'}
          </button>
        </div>
      </header>

      {tab === 'STAGE' ? (
        <main className="flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* LISTA RÁPIDA DE CANCIONES */}
          <div className="lg:col-span-4 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 space-y-2 overflow-auto">
            <h2 className="text-xs font-bold uppercase text-zinc-400 mb-2">Canciones Disponibles</h2>
            {songs.map((song) => (
              <div
                key={song.id}
                onClick={() => loadSongIntoStage(song)}
                className={`p-3.5 rounded-xl border flex items-center justify-between cursor-pointer active:scale-[0.99] transition ${
                  activeSong?.id === song.id
                    ? 'bg-emerald-950/40 border-emerald-500'
                    : 'bg-zinc-900 border-zinc-800'
                }`}
              >
                <div>
                  <div className="font-bold text-sm">{song.title}</div>
                  <div className="text-xs text-zinc-400">
                    Tono {song.originalKey} • {song.bpm} BPM • {song.timeSignature}
                  </div>
                </div>
                {cachedStatus[song.id] ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownloadOffline(song);
                    }}
                    className="p-2 bg-zinc-800 rounded-lg text-zinc-300"
                    title="Descargar para uso sin internet"
                  >
                    <Download className={`w-4 h-4 ${downloadingId === song.id ? 'animate-bounce text-indigo-400' : ''}`} />
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* CONTROLES TÁCTILES GRANDES DE ESCENARIO */}
          <div className="lg:col-span-8 flex flex-col gap-4">
            {/* TRANSPORTE DE ALTO CONTRASTE */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {!telemetry.isPlaying ? (
                  <button
                    onClick={() => audioEngine.play()}
                    disabled={!activeSong}
                    className="w-20 h-20 rounded-2xl bg-emerald-600 active:bg-emerald-500 disabled:opacity-30 flex items-center justify-center shadow-lg"
                  >
                    <Play className="w-10 h-10 fill-current" />
                  </button>
                ) : (
                  <button
                    onClick={() => audioEngine.pause()}
                    className="w-20 h-20 rounded-2xl bg-amber-500 text-black flex items-center justify-center shadow-lg"
                  >
                    <Pause className="w-10 h-10 fill-current" />
                  </button>
                )}
                <button
                  onClick={() => audioEngine.stop()}
                  className="w-16 h-20 rounded-2xl bg-zinc-900 border border-zinc-800 text-red-400 flex items-center justify-center"
                >
                  <Square className="w-7 h-7 fill-current" />
                </button>
              </div>

              <div className="text-right">
                <div className="font-mono text-4xl font-black text-emerald-400">
                  {Math.floor(telemetry.positionSeconds / 60).toString().padStart(2, '0')}:
                  {Math.floor(telemetry.positionSeconds % 60).toString().padStart(2, '0')}
                </div>
                <div className="text-xs text-zinc-400 mt-1">
                  {Math.round((activeSong?.bpm || 120) * telemetry.tempoMultiplier)} BPM • Tono {activeSong?.originalKey || 'C'}
                </div>
              </div>
            </div>

            {/* BOTONES DE SECCIONES TÁCTILES */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
              <div className="text-xs font-bold uppercase text-zinc-400 mb-3">Secciones de Canción</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {activeArrangement?.sections.map((sec) => {
                  const active = telemetry.activeSectionId === sec.id;
                  return (
                    <button
                      key={sec.id}
                      onClick={() => audioEngine.jumpToSection(sec.id)}
                      className={`p-4 rounded-xl font-bold text-sm border text-left transition ${
                        active
                          ? 'bg-indigo-600 border-white text-white scale-[1.02]'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-200'
                      }`}
                    >
                      <div>{sec.name}</div>
                      <div className="text-[11px] opacity-70 mt-1">{sec.startTime}s</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* PAD PLAYER TÁCTIL */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase text-purple-400">Pads Ambientales Continuos</span>
                <button
                  onClick={() => {
                    if (padActive) {
                      audioEngine.padPlayer?.stop(2.0);
                      setPadActive(false);
                    } else {
                      audioEngine.padPlayer?.play(padKey, 2.0);
                      setPadActive(true);
                    }
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold ${padActive ? 'bg-purple-600' : 'bg-zinc-900 border border-zinc-700'}`}
                >
                  {padActive ? 'PAD ACTIVO' : 'ACTIVAR PAD'}
                </button>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {CHROMATIC_SCALE.map((k) => (
                  <button
                    key={k}
                    onClick={() => {
                      setPadKey(k);
                      if (padActive) audioEngine.padPlayer?.play(k, 2.0);
                    }}
                    className={`py-3 rounded-xl font-bold text-sm border ${
                      padKey === k ? 'bg-purple-600 border-purple-300' : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                    }`}
                  >
                    {k}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </main>
      ) : (
        /* GESTOR DE ALMACENAMIENTO OFFLINE */
        <main className="flex-1 p-6 max-w-3xl mx-auto w-full space-y-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-2xl p-5 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-base">Caché Local Offline (IndexedDB)</h2>
              <p className="text-xs text-zinc-400 mt-1">
                {offlineStats.songsCount} canciones • {offlineStats.tracksCount} pistas descargadas • {(offlineStats.totalBytes / (1024 * 1024)).toFixed(2)} MB ocupados
              </p>
            </div>
          </div>

          <div className="space-y-2">
            {songs.map((song) => (
              <div key={song.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <div className="font-bold text-sm">{song.title}</div>
                  <div className="text-xs text-zinc-400">{song.tracks.length} pistas multipista</div>
                </div>
                {cachedStatus[song.id] ? (
                  <button
                    onClick={async () => {
                      await offlineStorage.purgeSongCache(song.id);
                      await refreshCachedFlags(songs);
                    }}
                    className="px-3 py-1.5 bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg text-xs"
                  >
                    Eliminar Caché
                  </button>
                ) : (
                  <button
                    onClick={() => handleDownloadOffline(song)}
                    className="px-3 py-1.5 bg-indigo-600 rounded-lg text-xs font-semibold"
                  >
                    Descargar Offline
                  </button>
                )}
              </div>
            ))}
          </div>
        </main>
      )}
    </div>
  );
}
