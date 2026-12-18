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
import DirectorHeader from './DirectorHeader';
import DirectorPlaybackView from './DirectorPlaybackView';
import TrackAnalyzerModal from './TrackAnalyzerModal';
import {
  LocalMultitrackEngine,
  TrackRouteOption,
  TrackAnalysisResult
} from './localMultitrackEngine';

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
  const [selectedStemFiles, setSelectedStemFiles] = useState<FileList | null>(null);
  const [isUploadingStems, setIsUploadingStems] = useState(false);

  useEffect(() => {
    if (token) {
      fetchProfile();
    }
  }, [token]);

  // Motor local multitrack + analizador + auth local de escritorio
  const localSongFilesRef = useRef<Record<string, File[]>>({});

  function saveLocalSongs(list: SongDTO[]) {
    try {
      localStorage.setItem('sanctum_local_songs', JSON.stringify(list));
    } catch { /* noop */ }
  }

  function isLocalDesktopMode(): boolean {
    return Boolean(
      isDesktopAuth ||
      window.sanctumDesktop?.isElectron ||
      localStorage.getItem('sanctum_token') === 'local-desktop'
    );
  }

  const localEngineRef = useRef<LocalMultitrackEngine | null>(null);
  const [localMode, setLocalMode] = useState(false);
  const [isDesktopAuth, setIsDesktopAuth] = useState(false);
  const [trackRoutes, setTrackRoutes] = useState<TrackRouteOption[]>([]);
  const [trackRouteMap, setTrackRouteMap] = useState<Record<string, string>>({});
  const [outputChannelCount, setOutputChannelCount] = useState(2);
  const [mixPeaks, setMixPeaks] = useState<number[]>([]);
  const [analysisResult, setAnalysisResult] = useState<TrackAnalysisResult | null>(null);
  const [isAnalyzerOpen, setIsAnalyzerOpen] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const activeArrRef = useRef<ArrangementDTO | null>(null);
  const activeSongRef = useRef<SongDTO | null>(null);
  activeArrRef.current = activeArrangement;
  activeSongRef.current = activeSong;

  function getLocalEngine(): LocalMultitrackEngine {
    if (!localEngineRef.current) {
      localEngineRef.current = new LocalMultitrackEngine();
    }
    return localEngineRef.current;
  }

  useEffect(() => {
    const eng = getLocalEngine();
    const unsub = eng.subscribe((snap) => {
      setTrackRoutes(snap.routes);
      setOutputChannelCount(snap.outputChannelCount);
      if (snap.analysis) {
        setAnalysisResult(snap.analysis);
        setMixPeaks(snap.analysis.mixPeaks);
      }
      const rMap: Record<string, string> = {};
      snap.tracks.forEach((t) => {
        rMap[t.id] = t.routeId;
      });
      setTrackRouteMap(rMap);
    });
    void eng.refreshOutputs().catch(() => {});

    const onDeviceChange = () => {
      void eng.refreshOutputs().catch(() => {});
    };
    try {
      navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange);
    } catch {
      // noop
    }

    return () => {
      unsub();
      try {
        navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange);
      } catch {
        // noop
      }
      eng.dispose();
      localEngineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const desktop = window.sanctumDesktop;
    if (!desktop?.isElectron) return;
    setIsDesktopAuth(true);
    let alive = true;
    desktop.auth.getSession().then((res) => {
      if (!alive) return;
      if (res?.ok && res.user) {
        const localOrg = { id: 'local-org', name: 'Estudio Local', busConfigJson: '[]' };
        setUser({ id: res.user.id, fullName: res.user.name, email: res.user.email, role: res.user.role });
        setOrgs([localOrg]);
        setActiveOrg(localOrg);
        localStorage.setItem('sanctum_token', 'local-desktop');
        setToken('local-desktop');
      } else {
        if (localStorage.getItem('sanctum_token') === 'local-desktop') {
          localStorage.removeItem('sanctum_token');
          setToken(null);
        }
        if (res && !res.hasUsers) setIsRegister(true);
      }
    }).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!localMode) return;
    const eng = getLocalEngine();
    const timer = window.setInterval(() => {
      const snap = eng.getSnapshot();
      const pos = eng.getCurrentTime();
      const sections = (activeArrRef.current?.sections || []) as any[];
      const activeSec = sections.find((s) => pos >= (s.startTime || 0) && pos < (s.endTime || 0));

      setTelemetry((prev) => ({
        ...prev,
        isPlaying: snap.isPlaying,
        positionSeconds: pos,
        durationSeconds: snap.duration,
        activeSectionId: activeSec?.id || null,
        loopSectionId: snap.loop.enabled
          ? (sections.find((s) => Math.abs((s.startTime || 0) - snap.loop.startSec) < 0.6)?.id || prev.loopSectionId)
          : null,
        trackMeters: eng.getTrackMeters(),
        masterMeter: eng.getMasterMeter()
      }));

      if (window.sanctumDesktop?.link?.updateDirector) {
        void window.sanctumDesktop.link.updateDirector({
          songTitle: activeSongRef.current?.title || '',
          bpm: activeSongRef.current?.bpm || null,
          key: activeSongRef.current?.originalKey || '',
          timeSignature: activeSongRef.current?.timeSignature || '',
          isPlaying: snap.isPlaying,
          currentTime: pos,
          duration: snap.duration,
          activeSection: activeSec?.name || ''
        }).catch(() => {});
      }
    }, 55);
    return () => window.clearInterval(timer);
  }, [localMode]);


  useEffect(() => {
    if (!isDesktopAuth && !window.sanctumDesktop?.isElectron && localStorage.getItem('sanctum_token') !== 'local-desktop') return;
    setLocalMode(true);
    try {
      const rawSaved = localStorage.getItem('sanctum_local_songs');
      if (rawSaved) {
        const parsed = JSON.parse(rawSaved);
        if (Array.isArray(parsed) && parsed.length > 0) setSongs(parsed);
      }
    } catch { /* noop */ }
  }, [isDesktopAuth]);

  useEffect(() => {
    if (localMode || isLocalDesktopMode()) {
      getLocalEngine().padPlayer.setVolume(padVolume);
    }
  }, [padVolume, localMode, isDesktopAuth]);

  useEffect(() => {
    if (localMode || isLocalDesktopMode()) {
      getLocalEngine().clickGuide.configure({
        enabled: clickEnabled,
        soundType: clickSound,
        subdivision,
        bpm: (activeSong?.bpm || 120) * (telemetry.tempoMultiplier || 1),
        timeSignature: activeSong?.timeSignature || '4/4'
      });
    }
  }, [clickEnabled, clickSound, subdivision, activeSong?.bpm, activeSong?.timeSignature, telemetry.tempoMultiplier, localMode, isDesktopAuth]);

  async function apiFetch(path: string, options: RequestInit = {}) {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body instanceof FormData ? {} : { ...(options?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }) }),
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
    if (token === 'local-desktop' || (window.sanctumDesktop?.isElectron && localStorage.getItem('sanctum_token') === 'local-desktop')) {
      return;
    }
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
      if (window.sanctumDesktop?.isElectron) {
        const res = isRegister
          ? await window.sanctumDesktop.auth.register({
              name: fullName.trim() || email.trim(),
              email: email.trim(),
              password
            })
          : await window.sanctumDesktop.auth.login({
              email: email.trim(),
              password
            });
        if (!res.ok || !res.user) {
          setAuthError(res.error || 'No se pudo iniciar sesión local.');
          return;
        }
        const localOrg = { id: 'local-org', name: orgName.trim() || 'Estudio Local', busConfigJson: '[]' };
        setUser({ id: res.user.id, fullName: res.user.name, email: res.user.email, role: res.user.role });
        setOrgs([localOrg]);
        setActiveOrg(localOrg);
        localStorage.setItem('sanctum_token', 'local-desktop');
        setToken('local-desktop');
        return;
      }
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
    try { localEngineRef.current?.stop(); localEngineRef.current?.padPlayer?.stop(0.2); } catch { /* noop */ }
    setLocalMode(false);
    try { audioEngine?.stop?.(); } catch { /* noop */ }
    deviceManager.disconnect();
    if (window.sanctumDesktop?.isElectron) {
      void window.sanctumDesktop.auth.logout().catch(() => {});
    }
    localStorage.removeItem('sanctum_token');
    setToken(null);
    setUser(null);
    setActiveOrg(null);
  }

  async function selectSong(song: SongDTO, arrangementId?: string, scheduledKey?: string, scheduledBpm?: number) {
    if (isLocalDesktopMode() || String(song.id || '').startsWith('local-song-')) {
      setLocalMode(true);
      setActiveSong(song);
      const arr = song.arrangements?.find((a) => a.id === arrangementId) || song.arrangements?.[0] || { id: `local-arr-${Date.now()}`, name: 'Principal', sections: [] };
      setActiveArrangement(arr as any);
      setPadKey((scheduledKey || song.originalKey || 'C').replace('m', ''));
      const eng = getLocalEngine();
      const cached = localSongFilesRef.current[song.id];
      if (cached && cached.length > 0) {
        setIsLoadingSong(true);
        try {
          const loaded = await eng.loadFiles(cached);
          const st: Record<string, { volume: number; pan: number; muted: boolean; solo: boolean }> = {};
          const rMap: Record<string, string> = {};
          loaded.forEach((t) => {
            st[t.id] = { volume: t.volume, pan: t.pan, muted: t.muted, solo: t.solo };
            rMap[t.id] = t.routeId;
          });
          setTrackState(st);
          setTrackRouteMap(rMap);
          setMixPeaks(eng.getSnapshot().analysis?.mixPeaks || []);
          setActiveSong({
            ...song,
            tracks: loaded.map((t) => ({
              id: t.id,
              name: t.name,
              category: t.isClickOrGuide ? 'CLICK' : 'LOCAL',
              defaultVolume: t.volume,
              defaultPan: t.pan,
              defaultMuted: t.muted,
              defaultSolo: t.solo
            })) as any
          });
        } finally {
          setIsLoadingSong(false);
        }
      } else {
        eng.clearTracks();
        setTrackState({});
        setTrackRouteMap({});
        setMixPeaks([]);
      }
      setActiveTab('LIVE');
      return;
    }

    try { localEngineRef.current?.stop(); localEngineRef.current?.padPlayer?.stop(0.2); } catch { /* noop */ }
    setLocalMode(false);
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

  async function handleAnalyzeLocal() {
    const eng = getLocalEngine();
    if (eng.getSnapshot().tracks.length === 0) return;
    setIsAnalyzing(true);
    try {
      const result = await eng.analyzeLoadedTracks();
      setAnalysisResult(result);
      setMixPeaks(result.mixPeaks);
      if (activeSongRef.current) {
        const arrId = activeArrRef.current?.id || `local-arr-${Date.now()}`;
        const mappedSections = result.sections.map((s, idx) => ({
          id: s.id,
          arrangementId: arrId,
          name: (s.label || `Parte ${idx + 1}`).toUpperCase(),
          type: 'CUSTOM',
          startTime: s.startSec,
          endTime: s.endSec,
          order: idx
        })) as any;
        setActiveSong((prev) =>
          prev
            ? { ...prev, bpm: result.bpm, originalKey: result.key, timeSignature: result.timeSignature as any }
            : prev
        );
        setPadKey((result.key || 'C').replace('m', ''));
        setActiveArrangement((prev) =>
          prev ? { ...prev, sections: mappedSections } : ({ id: arrId, name: 'Principal', sections: mappedSections } as any)
        );
      }
    } catch (err) {
      console.warn('No se pudo analizar stems:', err);
    } finally {
      setIsAnalyzing(false);
    }
  }

  function handleApplyAnalysis(result: TrackAnalysisResult) {
    setAnalysisResult(result);
    setMixPeaks(result.mixPeaks);
    const arrId = activeArrangement?.id || `local-arr-${Date.now()}`;
    const mappedSections = result.sections.map((s, idx) => ({
      id: s.id,
      arrangementId: arrId,
      name: (s.label || `Parte ${idx + 1}`).toUpperCase(),
      type: 'CUSTOM',
      startTime: s.startSec,
      endTime: s.endSec,
      order: idx
    })) as any;

    if (activeSong) {
      const updated = {
        ...activeSong,
        bpm: result.bpm,
        originalKey: result.key,
        timeSignature: result.timeSignature as any
      };
      setActiveSong(updated);
      setSongs((prev) => {
        const next = prev.map((s) => (s.id === updated.id ? updated : s));
        saveLocalSongs(next);
        return next;
      });
    }
    setPadKey((result.key || 'C').replace('m', ''));
    setActiveArrangement((prev) =>
      prev ? { ...prev, sections: mappedSections } : ({ id: arrId, name: 'Principal', sections: mappedSections } as any)
    );
    setIsAnalyzerOpen(false);
  }

  async function handleLoadLocalOnly(files: FileList | null) {
    if (!files || files.length === 0) return;
    setIsLoadingSong(true);
    try {
      try { audioEngine?.stop?.(); } catch { /* noop */ }
      const eng = getLocalEngine();
      const loaded = await eng.loadFiles(files);
      if (loaded.length === 0) {
        alert(eng.getSnapshot().lastError || 'No se detectaron archivos de audio válidos.');
        return;
      }

      const baseTracks = loaded.map((t) => ({
        id: t.id,
        name: t.name,
        category: t.isClickOrGuide ? 'CLICK' : 'LOCAL',
        defaultVolume: t.volume,
        defaultPan: t.pan,
        defaultMuted: t.muted,
        defaultSolo: t.solo
      }));
      const localState: Record<string, { volume: number; pan: number; muted: boolean; solo: boolean }> = {};
      const rMap: Record<string, string> = {};
      loaded.forEach((t) => {
        localState[t.id] = { volume: t.volume, pan: t.pan, muted: t.muted, solo: t.solo };
        rMap[t.id] = t.routeId;
      });

      const reuseEmptySong = activeSong && (!activeSong.tracks || activeSong.tracks.length === 0);
      const songId = reuseEmptySong ? activeSong.id : `local-song-${Date.now()}`;
      const arrId = reuseEmptySong && activeArrangement?.id ? activeArrangement.id : `local-arr-${Date.now()}`;
      const localArr: any = { id: arrId, name: 'Principal', sections: [] };
      const localSong: any = {
        id: songId,
        title: reuseEmptySong
          ? activeSong.title
          : (loaded.length === 1 ? loaded[0].name : `${loaded[0].name} (+${loaded.length - 1})`),
        artist: reuseEmptySong ? (activeSong.artist || 'Local') : 'Local',
        bpm: activeSong?.bpm || 120,
        originalKey: activeSong?.originalKey || 'C',
        timeSignature: activeSong?.timeSignature || '4/4',
        arrangements: [localArr],
        tracks: baseTracks
      };

      localSongFilesRef.current[songId] = eng.getLoadedFiles();
      setLocalMode(true);
      setTrackState(localState);
      setTrackRouteMap(rMap);
      setActiveSong(localSong);
      setActiveArrangement(localArr);
      setSongs((prev) => {
        const exists = prev.some((s) => s.id === songId);
        const next = exists ? prev.map((s) => (s.id === songId ? localSong : s)) : [localSong, ...prev];
        saveLocalSongs(next);
        return next;
      });
      setTelemetry((prev) => ({
        ...prev,
        isPlaying: false,
        positionSeconds: 0,
        durationSeconds: eng.getDuration(),
        activeSectionId: null,
        loopSectionId: null,
        tempoMultiplier: 1.0
      }));
      setActiveTab('LIVE');

      // Soltar carga antes de analizar para reproducir de inmediato
      setIsLoadingSong(false);
      window.setTimeout(() => {
        void handleAnalyzeLocal();
      }, 60);
    } catch (err) {
      console.error('Error cargando stems locales:', err);
      alert('No se pudieron cargar algunos archivos de audio: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setIsLoadingSong(false);
    }
  }
  function handlePlay() {
    if (localMode || isLocalDesktopMode()) {
      setLocalMode(true);
      void getLocalEngine().play().then((ok) => {
        if (!ok) {
          const msg = getLocalEngine().getSnapshot().lastError;
          if (msg) console.warn('[Director Play]', msg);
        }
      });
      return;
    }
    try {
      audioEngine?.play?.(undefined, countInBars);
      deviceManager.sendCommand('PLAY', {
        isPlaying: true,
        positionSeconds: audioEngine.getCurrentPosition(),
        tempoMultiplier: telemetry.tempoMultiplier,
        semitoneShift: telemetry.semitoneShift
      });
    } catch (err) {
      console.error('[Director Play]', err);
    }
  }

  function handlePause() {
    if (localMode || isLocalDesktopMode()) {
      getLocalEngine().pause();
      return;
    }
    try {
      audioEngine?.pause?.();
      deviceManager.sendCommand('PAUSE', {
        isPlaying: false,
        positionSeconds: audioEngine.getCurrentPosition()
      });
    } catch { /* noop */ }
  }

  function handleStop() {
    if (localMode || isLocalDesktopMode()) {
      getLocalEngine().stop();
      return;
    }
    try { audioEngine?.stop?.(); } catch { /* noop */ }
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
    if (!newSongTitle.trim()) return;
    if (isLocalDesktopMode() || localMode) {
      const songId = `local-song-${Date.now()}`;
      const arrId = `local-arr-${Date.now()}`;
      const localArr: any = { id: arrId, name: 'Principal', sections: [] };
      const created: any = {
        id: songId,
        title: newSongTitle.trim(),
        artist: newSongArtist.trim() || 'Local',
        bpm: Number(newSongBpm) || 120,
        originalKey: newSongKey || 'C',
        timeSignature: newSongTimeSig || '4/4',
        arrangements: [localArr],
        tracks: []
      };
      getLocalEngine().clearTracks();
      setLocalMode(true);
      setSongs((prev) => {
        const next = [created, ...prev];
        saveLocalSongs(next);
        return next;
      });
      setActiveSong(created);
      setActiveArrangement(localArr);
      setTrackState({});
      setTrackRouteMap({});
      setMixPeaks([]);
      setNewSongTitle('');
      setNewSongArtist('');
      setActiveTab('LIVE');
      return;
    }
    if (!activeOrg) return;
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
    if (!files || files.length === 0) return;
    if (isLocalDesktopMode() || localMode) {
      await handleLoadLocalOnly(files);
      setSelectedStemFiles(null);
      if (folderInputRef.current) folderInputRef.current.value = '';
      return;
    }
    if (!activeOrg || !activeSong) {
      alert('Primero selecciona una canción en la lista antes de subir stems.');
      return;
    }
    const formData = new FormData();
    let count = 0;
    Array.from(files).forEach((file) => {
      if (file.type.startsWith('audio/') || /\.(wav|mp3|flac|ogg|m4a)$/i.test(file.name)) {
        formData.append('files', file, file.name);
        count++;
      }
    });
    if (count === 0) {
      alert('No se detectaron archivos de audio válidos (.wav, .mp3, .flac, .ogg, .m4a).');
      return;
    }
    setIsUploadingStems(true);
    try {
      await apiFetch(`/api/organizations/${activeOrg.id}/songs/${activeSong.id}/tracks/upload`, {
        method: 'POST',
        body: formData
      });
      const refreshedSongs = await apiFetch(`/api/organizations/${activeOrg.id}/songs`);
      setSongs(refreshedSongs);
      const updated = refreshedSongs.find((s: SongDTO) => s.id === activeSong.id);
      if (updated) await selectSong(updated);
      alert(`¡Listo! Se subieron ${count} stems a "${activeSong.title}". Ya puedes verlos en Consola en Vivo.`);
    } catch (err: any) {
      console.error('Error subiendo stems:', err);
      alert('Error al subir los stems: ' + (err?.message || err));
    } finally {
      setIsUploadingStems(false);
      setSelectedStemFiles(null);
      if (folderInputRef.current) folderInputRef.current.value = '';
    }
  }

  async function handleSaveArrangement() {
    if (!activeArrangement) return;
    if (isLocalDesktopMode() || localMode) {
      setSongs((prev) => {
        const next = prev.map((s) =>
          s.id === activeSong?.id ? { ...s, arrangements: [activeArrangement] } : s
        );
        saveLocalSongs(next);
        return next;
      });
      return;
    }
    if (!activeOrg) return;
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
      <div className="min-h-screen flex items-center justify-center bg-[#090b12] p-6 relative overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-rose-600/15 blur-3xl rounded-full pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-pink-600/10 blur-3xl rounded-full pointer-events-none" />
        <div className="w-full max-w-md sanctum-panel rounded-2xl p-8 relative z-10 border border-slate-700/50">
          <div className="flex items-center gap-3.5 mb-6">
            <img
              src="./logo.svg"
              alt="Sanctum Director"
              className="w-12 h-12 rounded-2xl shadow-[0_0_24px_rgba(244,63,94,0.4)] ring-1 ring-rose-500/35"
            />
            <div>
              <h1 className="text-xl font-extrabold tracking-wide text-white">SANCTUM DIRECTOR</h1>
              <p className="text-xs text-zinc-400">Consola Multitrack Profesional en Vivo</p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-300 text-sm">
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
                    className="w-full px-3 py-2.5 sanctum-inset rounded-lg text-sm text-white focus:outline-none focus:border-rose-500/60"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    {isDesktopAuth ? 'Nombre de la Iglesia / Ministerio (opcional)' : 'Nombre de la Iglesia / Ministerio'}
                  </label>
                  <input
                    type="text"
                    required={!isDesktopAuth}
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3 py-2.5 sanctum-inset rounded-lg text-sm text-white focus:outline-none focus:border-rose-500/60"
                  />
                </div>
              </>
            )}
            <div>
              <label className="block text-xs text-zinc-400 mb-1">{isDesktopAuth ? 'Correo o Usuario' : 'Correo Electrónico'}</label>
              <input
                type={isDesktopAuth ? 'text' : 'email'}
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2.5 sanctum-inset rounded-lg text-sm text-white focus:outline-none focus:border-rose-500/60"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1">Contraseña</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2.5 sanctum-inset rounded-lg text-sm text-white focus:outline-none focus:border-rose-500/60"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 rounded-xl font-bold text-sm text-white shadow-[0_0_20px_rgba(244,63,94,0.38)] transition"
            >
              {isRegister ? (isDesktopAuth ? 'Crear Cuenta Local' : 'Crear Cuenta y Ministerio') : 'Iniciar Sesión en Director'}
            </button>
          </form>

          <button
            onClick={() => {
              setAuthError('');
              setIsRegister(!isRegister);
            }}
            className="mt-4 w-full text-center text-xs text-zinc-400 hover:text-rose-300 transition"
          >
            {isRegister
              ? '¿Ya tienes cuenta? Inicia sesión'
              : (isDesktopAuth ? '¿Sin cuenta local? Crear cuenta' : '¿Nuevo ministerio? Regístrate gratis')}
          </button>
        </div>
      </div>
    );
  }

  const effectiveBpm = Math.round((activeSong?.bpm || 120) * telemetry.tempoMultiplier);

  const effectiveAudioEngine = (localMode || isLocalDesktopMode())
    ? {
        clickGuide: getLocalEngine().clickGuide,
        padPlayer: getLocalEngine().padPlayer,
        midiService: (audioEngine as any)?.midiService,
        play: () => handlePlay(),
        pause: () => handlePause(),
        stop: () => handleStop(),
        seekTo: (t: number) => getLocalEngine().seek(t),
        getCurrentPosition: () => getLocalEngine().getCurrentTime(),
        setTrackPan: (id: string, pan: number) => getLocalEngine().setTrackPan(id, pan),
        setTrackMute: (id: string, muted: boolean) => getLocalEngine().setTrackMute(id, muted),
        setTrackSolo: (id: string, solo: boolean) => getLocalEngine().setTrackSolo(id, solo),
        setTrackVolume: (id: string, vol: number) => getLocalEngine().setTrackVolume(id, vol),
        setMasterVolume: (vol: number) => getLocalEngine().setMasterVolume(vol),
        setTempoMultiplier: (mult: number) => {
          getLocalEngine().setTempoMultiplier(mult);
          setTelemetry((prev) => ({ ...prev, tempoMultiplier: mult }));
        },
        setSemitoneShift: () => {},
        jumpToSection: (sectionId: string) => {
          const sec = ((activeArrRef.current?.sections || []) as any[]).find((s) => s.id === sectionId);
          if (sec) getLocalEngine().seek(sec.startTime || 0);
        },
        setSectionLoop: (sectionId: string | null) => {
          if (!sectionId) {
            getLocalEngine().clearLoop();
            setTelemetry((prev) => ({ ...prev, loopSectionId: null }));
            return;
          }
          const sec = ((activeArrRef.current?.sections || []) as any[]).find((s) => s.id === sectionId);
          if (sec) {
            getLocalEngine().setLoop(true, sec.startTime || 0, sec.endTime || 0);
            setTelemetry((prev) => ({ ...prev, loopSectionId: sectionId }));
          }
        }
      }
    : audioEngine;

  const detectedSummary =
    localMode && analysisResult
      ? `${analysisResult.bpm} BPM · ${analysisResult.key} · ${analysisResult.timeSignature}`
      : null;

  return (
    <div className="h-screen flex flex-col bg-[#090b12] text-zinc-100 overflow-hidden select-none">
      <DirectorHeader
        activeSong={activeSong}
        activeArrangement={activeArrangement}
        activeOrg={activeOrg}
        activeSetlist={activeSetlist}
        songs={songs}
        telemetry={telemetry}
        effectiveBpm={effectiveBpm}
        countInBars={countInBars}
        isLoadingSong={isLoadingSong}
        wsConnected={wsConnected}
        connectedDevices={connectedDevices}
        audioEngine={effectiveAudioEngine}
        deviceManager={deviceManager}
        onPlay={handlePlay}
        onPause={handlePause}
        onStop={handleStop}
        onSelectSong={selectSong}
        onLogout={handleLogout}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
      />

      <main className={activeTab === 'LIVE' ? 'flex-1 min-h-0 overflow-hidden p-2.5' : 'flex-1 min-h-0 overflow-auto p-4 sanctum-scroll'}>
        {activeTab === 'LIVE' && (
          <>
            <DirectorPlaybackView
              songs={songs}
              setlists={setlists}
              activeSetlist={activeSetlist}
              setActiveSetlist={setActiveSetlist}
              activeSong={activeSong}
              activeArrangement={activeArrangement}
              telemetry={telemetry}
              trackState={trackState}
              setTrackState={setTrackState}
              clickEnabled={clickEnabled}
              setClickEnabled={setClickEnabled}
              clickSound={clickSound}
              setClickSound={setClickSound}
              subdivision={subdivision}
              setSubdivision={setSubdivision}
              padActive={padActive}
              setPadActive={setPadActive}
              padKey={padKey}
              setPadKey={setPadKey}
              padVolume={padVolume}
              setPadVolume={setPadVolume}
              padPreset={padPreset}
              setPadPreset={setPadPreset}
              audioEngine={effectiveAudioEngine}
              deviceManager={deviceManager}
              onSelectSong={selectSong}
              onPlay={handlePlay}
              onPause={handlePause}
              onStop={handleStop}
              onLoadLocalOnly={handleLoadLocalOnly}
              onOpenLibrary={() => setActiveTab('LIBRARY')}
              onOpenSections={() => setActiveTab('SECTIONS')}
              onOpenSetlists={() => setActiveTab('SETLISTS')}
              onOpenAnalyzer={
                localMode
                  ? () => {
                      setIsAnalyzerOpen(true);
                      if (!analysisResult) void handleAnalyzeLocal();
                    }
                  : undefined
              }
              isAnalyzing={isAnalyzing}
              detectedSummary={detectedSummary}
              mixPeaks={localMode ? mixPeaks : undefined}
              trackRoutes={localMode ? trackRoutes : undefined}
              trackRouteMap={localMode ? trackRouteMap : undefined}
              onChangeTrackRoute={
                localMode
                  ? (trackId, routeId) => getLocalEngine().setTrackRoute(trackId, routeId)
                  : undefined
              }
              onRefreshOutputs={
                localMode
                  ? () => {
                      void getLocalEngine().refreshOutputs();
                    }
                  : undefined
              }
              outputChannelCount={localMode ? outputChannelCount : undefined}
            />
            <TrackAnalyzerModal
              isOpen={isAnalyzerOpen}
              isAnalyzing={isAnalyzing}
              songTitle={activeSong?.title || 'Stems locales'}
              initialResult={analysisResult}
              onClose={() => setIsAnalyzerOpen(false)}
              onReanalyze={() => void handleAnalyzeLocal()}
              onApply={handleApplyAnalysis}
            />
          </>
        )}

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
                    onChange={(e) => setSelectedStemFiles(e.target.files)}
                    className="block w-full text-xs text-zinc-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-white hover:file:bg-zinc-700"
                  />
                  <button
                    type="button"
                    disabled={!selectedStemFiles || selectedStemFiles.length === 0 || isUploadingStems}
                    onClick={() => handleUploadStems(selectedStemFiles)}
                    className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition"
                  >
                    {isUploadingStems
                      ? 'Subiendo archivos...'
                      : selectedStemFiles && selectedStemFiles.length > 0
                        ? `Subir ${selectedStemFiles.length} archivo(s) a "${activeSong.title}"`
                        : 'Subir archivos'}
                  </button>
                  <button
                    type="button"
                    disabled={!selectedStemFiles || selectedStemFiles.length === 0}
                    onClick={() => handleLoadLocalOnly(selectedStemFiles)}
                    className="w-full py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition"
                  >
                    Cargar solo en mezclador (sin subir)
                  </button>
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
