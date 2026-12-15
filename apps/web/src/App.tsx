import React, { useState, useEffect } from 'react';
import {
  Disc, Check, Activity, Sliders, Radio, Sparkles, HardDrive,
  Music, User, Users, Plus, Trash2, Search, Shield
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const MUSICAL_KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

export default function WebPortal() {
  const [page, setPage] = useState<'HOME' | 'FEATURES' | 'TONALIDADES' | 'DOWNLOADS' | 'DOCS' | 'SUPPORT' | 'STATUS' | 'DASHBOARD' | 'ADMIN'>('HOME');
  const [token, setToken] = useState<string | null>(localStorage.getItem('sanctum_web_token'));
  const [profile, setProfile] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [adminData, setAdminData] = useState<any>(null);

  // Estado del Organizador de Cantos por Nota y Voz (Hombre / Mujer)
  const [songs, setSongs] = useState<any[]>([]);
  const [filterVoice, setFilterVoice] = useState<'ALL' | 'HOMBRE' | 'MUJER'>('ALL');
  const [filterKey, setFilterKey] = useState<string>('ALL');
  const [searchSong, setSearchSong] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newArtist, setNewArtist] = useState('');
  const [newKey, setNewKey] = useState('C');
  const [newVoice, setNewVoice] = useState<'HOMBRE' | 'MUJER'>('HOMBRE');
  const [newBpm, setNewBpm] = useState('120');

  // Auth states
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER' | 'FORGOT'>('LOGIN');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');

  // Org management states
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'ADMIN' | 'MUSIC_DIRECTOR' | 'MUSICIAN'>('MUSICIAN');
  const [newOrgName, setNewOrgName] = useState('');
  const [supportSent, setSupportSent] = useState(false);

  useEffect(() => {
    fetch(`${API_URL}/api/health`).then((r) => r.json()).then(setHealth).catch(() => {});
    if (token) loadDashboard();
  }, [token]);

  async function api(path: string, opts: RequestInit = {}) {
    const res = await fetch(`${API_URL}${path}`, {
      ...opts,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(opts.headers || {})
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error en petición');
    return data;
  }

  async function loadDashboard() {
    try {
      const me = await api('/api/me');
      setProfile(me);
      const org = me.organizations?.[0];
      if (org) {
        const memList = await api(`/api/organizations/${org.id}/members`).catch(() => []);
        setMembers(memList);
        if (me.user?.isSuperAdmin || org.enableVocalKeyCatalog) {
          const songList = await api(`/api/organizations/${org.id}/songs`).catch(() => []);
          setSongs(songList);
        }
      }
      if (me.user?.isSuperAdmin) {
        const admin = await api('/api/admin/overview').catch(() => null);
        setAdminData(admin);
      } else {
        setAdminData(null);
      }
    } catch {
      localStorage.removeItem('sanctum_web_token');
      setToken(null);
    }
  }

  async function handleAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthMessage('');
    try {
      if (authMode === 'FORGOT') {
        const res = await api('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email })
        });
        setAuthMessage(res.message);
        return;
      }
      const url = authMode === 'REGISTER' ? '/api/auth/register' : '/api/auth/login';
      const body = authMode === 'REGISTER'
        ? { email, password, fullName, organizationName: orgName }
        : { email, password, deviceName: 'Web Cloud Portal', devicePlatform: 'WEB' };
      const data = await api(url, { method: 'POST', body: JSON.stringify(body) });
      localStorage.setItem('sanctum_web_token', data.token);
      setToken(data.token);
      setPage('DASHBOARD');
    } catch (err: any) {
      setAuthError(err.message);
    }
  }

  const activeOrg = profile?.organizations?.[0];
  const isSuperAdmin = Boolean(profile?.user?.isSuperAdmin);
  const canAccessVocalCatalog = isSuperAdmin || Boolean(activeOrg?.enableVocalKeyCatalog);

  const filteredSongs = songs.filter((s) => {
    const matchVoice = filterVoice === 'ALL' || (s.vocalRange || 'HOMBRE') === filterVoice;
    const matchKey = filterKey === 'ALL' || s.originalKey === filterKey;
    const matchSearch =
      !searchSong.trim() ||
      s.title.toLowerCase().includes(searchSong.toLowerCase()) ||
      (s.artist || '').toLowerCase().includes(searchSong.toLowerCase());
    return matchVoice && matchKey && matchSearch;
  });

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* NAVBAR OFICIAL */}
      <header className="border-b border-zinc-800 bg-zinc-950/90 backdrop-blur sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div onClick={() => setPage('HOME')} className="flex items-center gap-2.5 cursor-pointer">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center">
              <Disc className="w-5 h-5 text-white" />
            </div>
            <span className="font-black tracking-tight text-lg">SANCTUM AUDIO</span>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-sm text-zinc-400">
            <button onClick={() => setPage('HOME')} className={`hover:text-white ${page === 'HOME' ? 'text-white font-semibold' : ''}`}>Inicio</button>
            <button onClick={() => setPage('FEATURES')} className={`hover:text-white ${page === 'FEATURES' ? 'text-white font-semibold' : ''}`}>Características</button>
            {token && canAccessVocalCatalog && (
              <button
                onClick={() => setPage('TONALIDADES')}
                className={`hover:text-white flex items-center gap-1.5 ${page === 'TONALIDADES' ? 'text-indigo-400 font-bold' : 'text-indigo-300'}`}
              >
                <Music className="w-4 h-4" /> Cantos por Nota y Voz
              </button>
            )}
            <button onClick={() => setPage('DOWNLOADS')} className={`hover:text-white ${page === 'DOWNLOADS' ? 'text-white font-semibold' : ''}`}>Descargas</button>
            <button onClick={() => setPage('DOCS')} className={`hover:text-white ${page === 'DOCS' ? 'text-white font-semibold' : ''}`}>Documentación</button>
            <button onClick={() => setPage('SUPPORT')} className={`hover:text-white ${page === 'SUPPORT' ? 'text-white font-semibold' : ''}`}>Soporte</button>
            <button onClick={() => setPage('STATUS')} className={`hover:text-white ${page === 'STATUS' ? 'text-white font-semibold' : ''}`}>Estado</button>
          </nav>

          <div className="flex items-center gap-3">
            {token ? (
              <>
                {canAccessVocalCatalog && (
                  <button
                    onClick={() => setPage('TONALIDADES')}
                    className="lg:hidden px-3 py-2 bg-zinc-900 border border-indigo-500/40 text-indigo-300 rounded-lg text-xs font-bold"
                  >
                    Notas / Voz
                  </button>
                )}
                <button onClick={() => setPage('DASHBOARD')} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-bold">
                  Panel Ministerio
                </button>
                {isSuperAdmin && (
                  <button onClick={() => setPage('ADMIN')} className="px-3 py-2 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-lg text-xs font-semibold text-amber-400">
                    Admin Principal
                  </button>
                )}
              </>
            ) : (
              <button onClick={() => setPage('DASHBOARD')} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-bold">
                Iniciar Sesión / Registro
              </button>
            )}
          </div>
        </div>
      </header>

      {/* CONTENIDO PRINCIPAL */}
      <main className="flex-1 max-w-7xl mx-auto w-full px-6 py-12">
        {page === 'HOME' && (
          <div className="space-y-20">
            <section className="text-center max-w-3xl mx-auto space-y-6">
              <div className="inline-block px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 text-xs font-semibold">
                Ecosistema Multitrack Profesional para Iglesias
              </div>
              <h1 className="text-4xl md:text-6xl font-black tracking-tight leading-tight">
                Control total de tus secuencias en vivo, sin latencia ni fallos.
              </h1>
              <p className="text-zinc-400 text-lg">
                Conecta Sanctum Director en tu estación principal con Sanctum Player en los dispositivos de tu banda. Ruteo multicanal independiente, automatizaciones, SMPTE/LTC y pads continuos.
              </p>
              <div className="flex flex-wrap justify-center gap-4">
                <button onClick={() => setPage('DASHBOARD')} className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-xl font-bold text-sm">
                  Acceder al Portal
                </button>
                <button onClick={() => setPage('DOWNLOADS')} className="px-6 py-3 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 rounded-xl font-bold text-sm">
                  Descargar Director y Player
                </button>
              </div>
            </section>

            <section className="grid md:grid-cols-3 gap-6">
              {[
                {
                  title: 'Motor Multipista Sample-Accurate',
                  desc: 'Sincronización al sample mediante Web Audio Hardware Clock, transposición en 12 tonalidades, cambio de BPM, loops infinitos y medidores RMS.'
                },
                {
                  title: 'Buses Independientes & Smart Routing',
                  desc: 'Envía Click y Voz Guía únicamente a los monitores de los músicos (salidas 1-2) y dirige batería, bajo y sintetizadores a consola FOH.'
                },
                {
                  title: 'MIDI, SMPTE/LTC y Modo Offline',
                  desc: 'Automatiza letras en ProPresenter, OpenLP o FreeShow. Descarga repertorios completos en el Player para tocar sin conexión a internet.'
                }
              ].map((feat, i) => (
                <div key={i} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-2">
                  <h3 className="font-bold text-base text-white">{feat.title}</h3>
                  <p className="text-sm text-zinc-400">{feat.desc}</p>
                </div>
              ))}
            </section>
          </div>
        )}

        {page === 'FEATURES' && (
          <div className="space-y-8">
            <h2 className="text-3xl font-black">Arquitectura y Capacidades del Ecosistema</h2>
            <div className="grid md:grid-cols-2 gap-6">
              {[
                { icon: Sliders, title: 'Mezclador Multipista en Tiempo Real', desc: 'Control individual de ganancia, paneo estéreo L/R, Mute, Solo y medidores de nivel RMS por cada canal de instrumento.' },
                { icon: Radio, title: 'Click & Guía Polimétricos', desc: 'Soporte nativo para 2/4, 3/4, 4/4, 5/4, 6/8, 7/8, 9/8 y 12/8, subdivisiones configurables, 4 timbres y conteo de entrada.' },
                { icon: Sparkles, title: 'Automatizaciones y Ambient Pad Player', desc: 'Programa cambios de volumen, mutes, cambios de tonalidad de Pads continuos con crossfade y disparos MIDI por sección o segundo.' },
                { icon: HardDrive, title: 'Nube Privada por Iglesia + Offline', desc: 'Aislamiento multi-tenant estricto por organización, subida masiva de carpetas WAV/FLAC y caché local IndexedDB para escenario.' }
              ].map((item, idx) => {
                const Icon = item.icon;
                return (
                  <div key={idx} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex gap-4">
                    <div className="w-10 h-10 rounded-xl bg-indigo-600/20 text-indigo-400 flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-base">{item.title}</h3>
                      <p className="text-sm text-zinc-400 mt-1">{item.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* PÁGINA EXCLUSIVA: ORGANIZADOR DE CANTOS POR NOTA Y VOZ (HOMBRE / MUJER) */}
        {page === 'TONALIDADES' && token && canAccessVocalCatalog && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black flex items-center gap-2">
                  <Music className="w-6 h-6 text-indigo-400" /> Organizador de Cantos por Nota y Voz
                </h2>
                <p className="text-sm text-zinc-400 mt-1">
                  Clasifica tu repertorio por tonalidad musical y registro vocal (Hombre o Mujer) para preparar servicios rápidamente.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 font-bold">
                  Hombre: {songs.filter((s) => (s.vocalRange || 'HOMBRE') === 'HOMBRE').length}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-pink-500/10 border border-pink-500/30 text-pink-300 font-bold">
                  Mujer: {songs.filter((s) => s.vocalRange === 'MUJER').length}
                </span>
              </div>
            </div>

            {/* Formulario rápido para registrar canto con Nota y Voz */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!activeOrg || !newTitle.trim()) return;
                await api(`/api/organizations/${activeOrg.id}/songs`, {
                  method: 'POST',
                  body: JSON.stringify({
                    title: newTitle.trim(),
                    artist: newArtist.trim(),
                    originalKey: newKey,
                    vocalRange: newVoice,
                    bpm: Number(newBpm) || 120
                  })
                });
                setNewTitle('');
                setNewArtist('');
                await loadDashboard();
              }}
              className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
            >
              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Nombre del Canto</label>
                <input
                  required
                  placeholder="Ej. Way Maker / Aquí Estás"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Autor / Banda</label>
                <input
                  placeholder="Ej. Miel San Marcos"
                  value={newArtist}
                  onChange={(e) => setNewArtist(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Tonalidad (Nota)</label>
                <select
                  value={newKey}
                  onChange={(e) => setNewKey(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-bold text-indigo-300"
                >
                  {MUSICAL_KEYS.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">Registro Vocal</label>
                <select
                  value={newVoice}
                  onChange={(e) => setNewVoice(e.target.value as 'HOMBRE' | 'MUJER')}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm font-bold"
                >
                  <option value="HOMBRE">Hombre</option>
                  <option value="MUJER">Mujer</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 px-4 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" /> Guardar Canto
              </button>
            </form>

            {/* Barra de filtros por Voz, Nota y Búsqueda */}
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setFilterVoice('ALL')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${filterVoice === 'ALL' ? 'bg-indigo-600 text-white' : 'bg-zinc-950 text-zinc-400'}`}
                >
                  Todos ({songs.length})
                </button>
                <button
                  onClick={() => setFilterVoice('HOMBRE')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${filterVoice === 'HOMBRE' ? 'bg-sky-600 text-white' : 'bg-zinc-950 text-sky-300'}`}
                >
                  Voz Hombre
                </button>
                <button
                  onClick={() => setFilterVoice('MUJER')}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold ${filterVoice === 'MUJER' ? 'bg-pink-600 text-white' : 'bg-zinc-950 text-pink-300'}`}
                >
                  Voz Mujer
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  onClick={() => setFilterKey('ALL')}
                  className={`px-2.5 py-1 rounded text-xs font-bold ${filterKey === 'ALL' ? 'bg-zinc-700 text-white' : 'bg-zinc-950 text-zinc-400'}`}
                >
                  Todas las notas
                </button>
                {MUSICAL_KEYS.map((k) => (
                  <button
                    key={k}
                    onClick={() => setFilterKey(k)}
                    className={`px-2.5 py-1 rounded text-xs font-bold ${filterKey === k ? 'bg-indigo-600 text-white' : 'bg-zinc-950 text-zinc-400 hover:text-white'}`}
                  >
                    {k}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-64">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                <input
                  placeholder="Buscar canto..."
                  value={searchSong}
                  onChange={(e) => setSearchSong(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-9 pr-3 py-1.5 text-sm"
                />
              </div>
            </div>

            {/* Vista agrupada por Tonalidad */}
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              {MUSICAL_KEYS.filter((k) => filterKey === 'ALL' || filterKey === k).map((musicalKey) => {
                const keySongs = filteredSongs.filter((s) => s.originalKey === musicalKey);
                if (keySongs.length === 0 && filterKey === 'ALL') return null;

                return (
                  <div key={musicalKey} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 font-black flex items-center justify-center text-base">
                          {musicalKey}
                        </span>
                        <span className="font-bold text-sm text-zinc-200">Tonalidad {musicalKey}</span>
                      </div>
                      <span className="text-xs text-zinc-500 font-semibold">{keySongs.length} cantos</span>
                    </div>

                    {keySongs.length === 0 ? (
                      <p className="text-xs text-zinc-500 py-3">No hay cantos registrados en {musicalKey}.</p>
                    ) : (
                      <div className="space-y-2">
                        {keySongs.map((song) => {
                          const isFemale = song.vocalRange === 'MUJER';
                          return (
                            <div key={song.id} className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold text-sm text-white truncate">{song.title}</div>
                                <div className="text-[11px] text-zinc-400 truncate">
                                  {song.artist || 'Sin autor'} • {song.bpm} BPM
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  title="Cambiar entre Hombre y Mujer"
                                  onClick={async () => {
                                    const nextVoice = isFemale ? 'HOMBRE' : 'MUJER';
                                    await api(`/api/organizations/${activeOrg.id}/songs/${song.id}/classification`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ vocalRange: nextVoice })
                                    });
                                    await loadDashboard();
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-black ${
                                    isFemale
                                      ? 'bg-pink-500/15 text-pink-300 border border-pink-500/30'
                                      : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                  }`}
                                >
                                  {isFemale ? 'MUJER' : 'HOMBRE'}
                                </button>

                                <select
                                  aria-label="Cambiar nota"
                                  value={song.originalKey}
                                  onChange={async (e) => {
                                    await api(`/api/organizations/${activeOrg.id}/songs/${song.id}/classification`, {
                                      method: 'PATCH',
                                      body: JSON.stringify({ originalKey: e.target.value })
                                    });
                                    await loadDashboard();
                                  }}
                                  className="bg-zinc-900 border border-zinc-800 rounded px-1.5 py-1 text-[11px] font-bold text-indigo-300"
                                >
                                  {MUSICAL_KEYS.map((kOpt) => (
                                    <option key={kOpt} value={kOpt}>{kOpt}</option>
                                  ))}
                                </select>

                                <button
                                  title="Eliminar canto"
                                  onClick={async () => {
                                    await api(`/api/organizations/${activeOrg.id}/songs/${song.id}`, { method: 'DELETE' });
                                    await loadDashboard();
                                  }}
                                  className="p-1 text-zinc-500 hover:text-red-400"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {page === 'DOWNLOADS' && (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold">Instaladores Nativos y Distribución Multiplataforma</h2>
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
                <h3 className="text-xl font-bold">Sanctum Director (Windows & macOS)</h3>
                <p className="text-sm text-zinc-400">
                  Estación de escritorio (Electron) con acceso directo a interfaces de audio multicanal USB/Thunderbolt, WebMIDI y carga masiva de carpetas WAV/FLAC.
                </p>
                <div className="space-y-2 text-xs">
                  <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 font-mono">
                    Windows (.exe NSIS): npm --workspace=apps/director run package:win
                  </div>
                  <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 font-mono">
                    macOS (.dmg Universal): npm --workspace=apps/director run package:mac
                  </div>
                </div>
              </div>
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
                <h3 className="text-xl font-bold">Sanctum Player (Android, iOS & iPadOS)</h3>
                <p className="text-sm text-zinc-400">
                  Aplicación móvil y tablet (Capacitor) con interfaz táctil de alto contraste para escenario, descarga offline y recepción remota desde el Director.
                </p>
                <div className="space-y-2 text-xs">
                  <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 font-mono">
                    Android (.apk): npm --workspace=apps/player run cap:sync && npx cap open android
                  </div>
                  <div className="bg-zinc-950 p-3 rounded-lg border border-zinc-800 font-mono">
                    iOS / iPadOS (Xcode): npm --workspace=apps/player run cap:sync && npx cap open ios
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {page === 'DOCS' && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 space-y-6 max-w-4xl">
            <h2 className="text-2xl font-bold">Documentación Técnica e Integraciones MIDI / SMPTE</h2>
            <div className="space-y-5 text-sm text-zinc-300">
              <div>
                <h3 className="font-bold text-white text-base">1. Integración con ProPresenter 7+</h3>
                <p>Configura una entrada MIDI virtual (IAC Driver en macOS o loopMIDI en Windows). En Sanctum Director, crea un MIDI Cue en Canal 1 con Note On #60 para avanzar diapositiva o utiliza la salida SMPTE/LTC (30fps) conectada a la entrada de audio de ProPresenter para sincronización cuadro por cuadro.</p>
              </div>
              <div>
                <h3 className="font-bold text-white text-base">2. Integración con OpenLP y FreeShow</h3>
                <p>Habilita el módulo MIDI/OSC Bridge en FreeShow u OpenLP escuchando el Canal MIDI 2. Asigna notas MIDI específicas por sección (ej. Intro = Nota 48, Verso = Nota 50, Coro = Nota 52) en la pestaña Automatizaciones & MIDI de Sanctum Director.</p>
              </div>
              <div>
                <h3 className="font-bold text-white text-base">3. Ruteo Multicanal en Interfaces USB (Behringer X32, XR18, Focusrite)</h3>
                <p>En la pestaña Buses & Hardware, asigna el Bus Click a la Salida HW 1, el Bus Guía a la Salida HW 2, y los buses de instrumentos a las salidas 3 en adelante. El motor Web Audio configura el dispositivo en modo discreto sin mezcla automática.</p>
              </div>
            </div>
          </div>
        )}

        {page === 'SUPPORT' && (
          <div className="max-w-2xl bg-zinc-900 border border-zinc-800 rounded-2xl p-8 space-y-6">
            <h2 className="text-2xl font-bold">Centro de Ayuda y Soporte Técnico</h2>
            <div className="space-y-3 text-sm text-zinc-300">
              <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800">
                <div className="font-bold text-white">¿Cómo funciona la reproducción sin internet en el Player?</div>
                <p className="text-zinc-400 mt-1">Abre Sanctum Player con internet, entra a "Descargas Offline" y descarga tus canciones o repertorios. Los archivos de audio se almacenan en IndexedDB local para reproducirse sin conexión.</p>
              </div>
              <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800">
                <div className="font-bold text-white">¿Qué formatos de audio son compatibles?</div>
                <p className="text-zinc-400 mt-1">WAV (16/24-bit), FLAC, MP3 y OGG. Se recomienda WAV o FLAC para máxima fidelidad en vivo.</p>
              </div>
            </div>
            {supportSent ? (
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-xl text-sm">
                Tu consulta fue registrada. Nuestro equipo de ingeniería te responderá a la brevedad.
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setSupportSent(true);
                }}
                className="space-y-3"
              >
                <input required placeholder="Tu correo electrónico" className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm" />
                <textarea required rows={3} placeholder="Describe tu consulta o configuración de audio..." className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm" />
                <button type="submit" className="px-5 py-2.5 bg-indigo-600 rounded-lg text-sm font-bold">Enviar Ticket de Soporte</button>
              </form>
            )}
          </div>
        )}

        {page === 'STATUS' && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 max-w-2xl space-y-4">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Activity className="w-5 h-5 text-emerald-400" /> Estado de los Servicios en Tiempo Real
            </h2>
            {health ? (
              <div className="space-y-2 text-sm">
                <div className="flex justify-between p-3 bg-zinc-950 rounded-lg">
                  <span>API Central REST</span>
                  <span className="text-emerald-400 font-bold">{health.services.api}</span>
                </div>
                <div className="flex justify-between p-3 bg-zinc-950 rounded-lg">
                  <span>Base de Datos PostgreSQL</span>
                  <span className="text-emerald-400 font-bold">{health.services.database}</span>
                </div>
                <div className="flex justify-between p-3 bg-zinc-950 rounded-lg">
                  <span>Motor WebSockets Realtime</span>
                  <span className="text-emerald-400 font-bold">{health.services.realtimeSync}</span>
                </div>
                <div className="flex justify-between p-3 bg-zinc-950 rounded-lg">
                  <span>Almacenamiento de Stems ({health.services.storageEngine})</span>
                  <span className="text-emerald-400 font-bold">OPERATIONAL</span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-zinc-400">Conectando con servidor de telemetría (asegúrate de iniciar apps/api en puerto 4000)...</p>
            )}
          </div>
        )}

        {page === 'DASHBOARD' && (
          !token ? (
            <form onSubmit={handleAuth} className="max-w-md mx-auto bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
              <h2 className="text-lg font-bold">
                {authMode === 'REGISTER' ? 'Registrar Iglesia' : authMode === 'FORGOT' ? 'Recuperar Contraseña' : 'Iniciar Sesión'}
              </h2>
              {authError && <div className="p-2.5 bg-red-500/10 border border-red-500/30 text-red-400 text-xs rounded-lg">{authError}</div>}
              {authMessage && <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs rounded-lg">{authMessage}</div>}

              {authMode === 'REGISTER' && (
                <>
                  <input placeholder="Tu nombre completo" required value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm" />
                  <input placeholder="Nombre de la iglesia / ministerio" required value={orgName} onChange={(e) => setOrgName(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm" />
                </>
              )}
              <input type="email" placeholder="Correo electrónico" required value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm" />
              {authMode !== 'FORGOT' && (
                <input type="password" placeholder="Contraseña" required value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-sm" />
              )}
              <button type="submit" className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg font-bold text-sm">
                {authMode === 'FORGOT' ? 'Enviar Enlace de Recuperación' : 'Continuar'}
              </button>
              <div className="flex justify-between text-xs text-zinc-400 pt-2">
                <button type="button" onClick={() => setAuthMode(authMode === 'LOGIN' ? 'REGISTER' : 'LOGIN')}>
                  {authMode === 'LOGIN' ? 'Crear cuenta nueva' : 'Volver a Login'}
                </button>
                <button type="button" onClick={() => setAuthMode('FORGOT')}>
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-wrap justify-between items-center gap-4">
                <div>
                  <h2 className="text-xl font-bold">{activeOrg?.name}</h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Usuario: {profile?.user?.fullName} ({profile?.user?.email}) • Almacenamiento usado: {(Number(activeOrg?.storageUsedBytes || 0) / (1024 * 1024)).toFixed(2)} MB
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canAccessVocalCatalog && (
                    <button
                      onClick={() => setPage('TONALIDADES')}
                      className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-bold"
                    >
                      Abrir Organizador Nota / Voz
                    </button>
                  )}
                  <button
                    onClick={() => {
                      localStorage.removeItem('sanctum_web_token');
                      setToken(null);
                    }}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-xs"
                  >
                    Cerrar Sesión
                  </button>
                </div>
              </div>

              {/* INVITAR INTEGRANTES Y LISTADO */}
              <div className="grid md:grid-cols-2 gap-6">
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
                  <h3 className="font-bold text-sm">Invitar Integrantes al Ministerio</h3>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api(`/api/organizations/${activeOrg.id}/invitations`, {
                        method: 'POST',
                        body: JSON.stringify({ email: inviteEmail, role: inviteRole })
                      });
                      setInviteEmail('');
                      await loadDashboard();
                    }}
                    className="space-y-3"
                  >
                    <input
                      type="email"
                      required
                      placeholder="correo@iglesia.org"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                    />
                    <select
                      value={inviteRole}
                      onChange={(e) => setInviteRole(e.target.value as any)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                    >
                      <option value="MUSICIAN">Músico (Player)</option>
                      <option value="MUSIC_DIRECTOR">Director Musical</option>
                      <option value="ADMIN">Administrador</option>
                    </select>
                    <button type="submit" className="w-full py-2 bg-indigo-600 rounded-lg text-sm font-bold">
                      Enviar Invitación
                    </button>
                  </form>

                  <div className="pt-4 border-t border-zinc-800 space-y-2">
                    <h4 className="text-xs font-bold text-zinc-400">Miembros Activos ({members.length})</h4>
                    {members.map((m) => (
                      <div key={m.id} className="flex justify-between text-xs bg-zinc-950 p-2.5 rounded-lg border border-zinc-800">
                        <span>{m.user?.fullName} ({m.user?.email})</span>
                        <span className="text-indigo-400 font-semibold">{m.role}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* CREAR NUEVA ORGANIZACIÓN / CAMPUS */}
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
                  <h3 className="font-bold text-sm">Crear Nueva Organización / Campus</h3>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      await api('/api/organizations', {
                        method: 'POST',
                        body: JSON.stringify({ name: newOrgName })
                      });
                      setNewOrgName('');
                      await loadDashboard();
                    }}
                    className="space-y-3"
                  >
                    <input
                      required
                      placeholder="Nombre del nuevo campus o iglesia"
                      value={newOrgName}
                      onChange={(e) => setNewOrgName(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm"
                    />
                    <button type="submit" className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-sm font-bold">
                      Crear Organización
                    </button>
                  </form>
                </div>
              </div>
            </div>
          )
        )}

        {page === 'ADMIN' && (
          isSuperAdmin && adminData ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
                  <div className="text-xs text-zinc-400">Usuarios</div>
                  <div className="text-2xl font-black">{adminData.metrics.usersCount}</div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
                  <div className="text-xs text-zinc-400">Iglesias</div>
                  <div className="text-2xl font-black">{adminData.metrics.orgsCount}</div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
                  <div className="text-xs text-zinc-400">Canciones</div>
                  <div className="text-2xl font-black">{adminData.metrics.songsCount}</div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
                  <div className="text-xs text-zinc-400">Repertorios</div>
                  <div className="text-2xl font-black">{adminData.metrics.setlistsCount}</div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 p-4 rounded-xl">
                  <div className="text-xs text-zinc-400">Sesiones en Vivo</div>
                  <div className="text-2xl font-black text-emerald-400">{adminData.metrics.activeLiveSessions}</div>
                </div>
              </div>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm flex items-center gap-2">
                    <Shield className="w-4 h-4 text-amber-400" /> Control de Módulos por Cuenta / Organización
                  </h3>
                  <span className="text-xs text-zinc-400">Activa o desactiva el Organizador de Nota y Voz para cada cuenta</span>
                </div>
                <div className="space-y-2 text-xs">
                  {adminData.organizations.map((org: any) => (
                    <div key={org.id} className="p-3 bg-zinc-950 border border-zinc-800 rounded-lg flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="font-bold text-sm text-white">{org.name}</span>
                        <span className="text-zinc-400 ml-3">{org._count?.members} miembros • {org._count?.songs} canciones</span>
                      </div>
                      <button
                        onClick={async () => {
                          await api(`/api/admin/organizations/${org.id}/features`, {
                            method: 'PATCH',
                            body: JSON.stringify({ enableVocalKeyCatalog: !org.enableVocalKeyCatalog })
                          });
                          await loadDashboard();
                        }}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs ${
                          org.enableVocalKeyCatalog
                            ? 'bg-emerald-600/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-zinc-800 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {org.enableVocalKeyCatalog ? '✓ Organizador Nota/Voz Habilitado' : 'Habilitar Organizador Nota/Voz'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="text-sm text-zinc-400">Acceso exclusivo para el Administrador Principal.</div>
          )
        )}
      </main>
    </div>
  );
}
