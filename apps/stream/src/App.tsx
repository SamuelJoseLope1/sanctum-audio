
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent as RPE } from 'react';

import {

  ArrowDown, ArrowUp, Bookmark, Camera, Circle, Clock, Download, Eye, EyeOff, Image as ImageIcon,

  Layers, Maximize2, MessageSquare, Mic, MicOff, Monitor, Moon, Palette, Plus, Radio, RotateCcw,

  Scissors, Sliders, Smartphone, Square, Sun, Trash2, Tv, Type, Volume2, VolumeX, Wifi, Zap,

} from 'lucide-react';

import OutputSelector from './components/OutputSelector';

import RotaryKnob from './components/RotaryKnob';

import ConsoleFader from './components/ConsoleFader';

import LedMeter from './components/LedMeter';

import {

  createId, createInitialAudioChannels, createInitialDestinations, createInitialScenes,

  faderPosToDbString, formatMMSS, formatTimecode,

  type AudioChannelState, type ChapterMarker, type CountdownState, type LowerThirdState,

  type LowerThirdStyle, type Orientation, type SocialDestination, type SourceKind,

  type StreamScene, type StreamSource, type ThemeMode, type TickerState, type TransitionType, type ViewMode,

} from './stream/types';

import { streamAudio } from './stream/audioEngine';
import { sanctumSync, type SyncConnState } from './stream/sanctumSync';

import { renderProgramFrame, renderSceneToCanvas, type MediaRegistry, type OverlayBundle } from './stream/compositor';

import './stream.css';



const H_W = 1280;

const H_H = 720;

const V_W = 720;

const V_H = 1280;



type ToolTab = 'DSK' | 'TICKER' | 'TIMER' | 'SUBS';



function downloadBlob(blob: Blob, filename: string) {

  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');

  a.href = url;

  a.download = filename;

  a.click();

  window.setTimeout(() => URL.revokeObjectURL(url), 5000);

}



export function App() {

  const [theme, setTheme] = useState<ThemeMode>(() => {

    try { return localStorage.getItem('stream_console_theme_v1') === 'silver' ? 'silver' : 'dark'; } catch { return 'dark'; }

  });

  const [audioOutputId, setAudioOutputId] = useState(() => {

    try { return localStorage.getItem('audioOut_stream') || 'default'; } catch { return 'default'; }

  });

  const [view, setView] = useState<ViewMode>('STUDIO');

  const [toolTab, setToolTab] = useState<ToolTab>('DSK');



  const [scenes, setScenes] = useState<StreamScene[]>(createInitialScenes);

  const [previewId, setPreviewId] = useState<string>('sc-cam1');

  const [programId, setProgramId] = useState<string>('sc-intro');

  const [transType, setTransType] = useState<TransitionType>('MIX');

  const [transMs, setTransMs] = useState<number>(600);

  const [tBar, setTBar] = useState<number>(0);

  const [ftb, setFtb] = useState<boolean>(false);

  const [showSafeZones, setShowSafeZones] = useState<boolean>(true);



  const [dsk, setDsk] = useState<LowerThirdState>({

    enabled: false,

    title: 'TRANSMISION EN VIVO',

    subtitle: 'Horizontal 16:9 + Vertical 9:16',

    style: 'banner',

  });

  const [ticker, setTicker] = useState<TickerState>({

    enabled: false,

    text: 'BIENVENIDOS A LA TRANSMISION EN VIVO  |  SIGUENOS EN TODAS LAS REDES SOCIALES',

    speed: 95,

  });

  const [countdown, setCountdown] = useState<CountdownState>({

    enabled: false,

    secondsLeft: 300,

    running: false,

    label: 'INICIAMOS EN',

  });

  const [captionsEnabled, setCaptionsEnabled] = useState(false);

  const [captionText, setCaptionText] = useState('');



  const [destinations, setDestinations] = useState<SocialDestination[]>(() => {

    try {

      const saved = localStorage.getItem('sanctum_stream_dests_v2');

      return saved ? (JSON.parse(saved) as SocialDestination[]) : createInitialDestinations();

    } catch {

      return createInitialDestinations();

    }

  });

  const [relayUrl, setRelayUrl] = useState('ws://localhost:8787');

  const [liveStatus, setLiveStatus] = useState<'OFFLINE' | 'LIVE'>('OFFLINE');

  const [liveSeconds, setLiveSeconds] = useState(0);



  const [channels, setChannels] = useState<AudioChannelState[]>(createInitialAudioChannels);

  const [masterVol, setMasterVol] = useState<number>(0.84);

  const [autoDuck, setAutoDuck] = useState<boolean>(true);

  const [duckLit, setDuckLit] = useState<boolean>(false);



  const [camActive, setCamActive] = useState(false);

  const [screenActive, setScreenActive] = useState(false);

  const [recording, setRecording] = useState(false);

  const [recSeconds, setRecSeconds] = useState(0);

  const [clipArmed, setClipArmed] = useState(false);

  const [markers, setMarkers] = useState<ChapterMarker[]>([]);

  const [statusMsg, setStatusMsg] = useState('Motor Dual 16:9 + 9:16 listo');

  const [syncCue, setSyncCue] = useState<{ title: string; detail: string } | null>(null);
  const [syncState, setSyncState] = useState<SyncConnState>('LOCAL');
  const [autoSyncDsk, setAutoSyncDsk] = useState<boolean>(true);
  const [logoBugEnabled, setLogoBugEnabled] = useState<boolean>(true);



  const pvwCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const pgmHCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const pgmVCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const bufHARef = useRef<HTMLCanvasElement | null>(null);

  const bufHBRef = useRef<HTMLCanvasElement | null>(null);

  const bufVARef = useRef<HTMLCanvasElement | null>(null);

  const bufVBRef = useRef<HTMLCanvasElement | null>(null);



  const camStreamRef = useRef<MediaStream | null>(null);

  const screenStreamRef = useRef<MediaStream | null>(null);

  const mediaRegRef = useRef<MediaRegistry>({ cameraVideo: null, screenVideo: null, images: new Map(), brandLogo: null });

  const recHRef = useRef<MediaRecorder | null>(null);

  const recVRef = useRef<MediaRecorder | null>(null);

  const chunksHRef = useRef<Blob[]>([]);

  const chunksVRef = useRef<Blob[]>([]);



  const clipARef = useRef<{ rec: MediaRecorder | null; chunks: Blob[]; startedAt: number }>({ rec: null, chunks: [], startedAt: 0 });

  const clipBRef = useRef<{ rec: MediaRecorder | null; chunks: Blob[]; startedAt: number }>({ rec: null, chunks: [], startedAt: 0 });

  const clipTimersRef = useRef<number[]>([]);



  const wsHRef = useRef<WebSocket | null>(null);

  const wsVRef = useRef<WebSocket | null>(null);

  const liveRecHRef = useRef<MediaRecorder | null>(null);

  const liveRecVRef = useRef<MediaRecorder | null>(null);



  const speechRef = useRef<{ stop?: () => void } | null>(null);

  const tBarDragRef = useRef(false);

  const autoAnimRef = useRef<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);



  const previewScene = useMemo(() => scenes.find((s) => s.id === previewId) || scenes[0], [scenes, previewId]);

  const programScene = useMemo(() => scenes.find((s) => s.id === programId) || scenes[0], [scenes, programId]);



  const enabledH = useMemo(() => destinations.filter((d) => d.enabled && d.orientation === 'horizontal'), [destinations]);

  const enabledV = useMemo(() => destinations.filter((d) => d.enabled && d.orientation === 'vertical'), [destinations]);



  const stateRef = useRef({

    previewScene, programScene, tBar, transType, ftb,

    dsk, ticker, countdown, captionsEnabled, captionText, logoBugEnabled,
  });

  stateRef.current = {

    previewScene, programScene, tBar, transType, ftb,

    dsk, ticker, countdown, captionsEnabled, captionText, logoBugEnabled,
  };



  useEffect(() => {

    document.documentElement.dataset.theme = theme;

    try { localStorage.setItem('stream_console_theme_v1', theme); } catch {}

  }, [theme]);



  useEffect(() => {

    try { localStorage.setItem('sanctum_stream_dests_v2', JSON.stringify(destinations)); } catch {}

  }, [destinations]);



  useEffect(() => { streamAudio.setSinkId(audioOutputId); }, [audioOutputId]);

  useEffect(() => { streamAudio.setMaster(masterVol); }, [masterVol]);

  useEffect(() => { streamAudio.syncChannels(channels); }, [channels]);

  useEffect(() => { streamAudio.setAutoDucking(autoDuck); }, [autoDuck]);



  useEffect(() => {

    const id = window.setInterval(() => setDuckLit(streamAudio.isDuckingActive()), 140);

    return () => window.clearInterval(id);

  }, []);



  useEffect(() => {

    if (!countdown.running) return undefined;

    const id = window.setInterval(() => {

      setCountdown((c) => {

        if (c.secondsLeft <= 1) return { ...c, secondsLeft: 0, running: false };

        return { ...c, secondsLeft: c.secondsLeft - 1 };

      });

    }, 1000);

    return () => window.clearInterval(id);

  }, [countdown.running]);



  useEffect(() => {

    if (!recording) return undefined;

    const id = window.setInterval(() => setRecSeconds((s) => s + 1), 1000);

    return () => window.clearInterval(id);

  }, [recording]);



  useEffect(() => {

    if (liveStatus !== 'LIVE') return undefined;

    const id = window.setInterval(() => setLiveSeconds((s) => s + 1), 1000);

    return () => window.clearInterval(id);

  }, [liveStatus]);



  useEffect(() => {

    let ch: BroadcastChannel | null = null;

    try {

      ch = new BroadcastChannel('sanctum-sync');

      ch.onmessage = (ev) => {

        const d = ev.data;

        if (!d || typeof d !== 'object') return;

        if (d.title || d.songTitle) {

          const title = String(d.title || d.songTitle);

          const detail = d.subtitle

            ? String(d.subtitle)

            : [d.key ? `Tonalidad ${d.key}` : '', d.bpm ? `${d.bpm} BPM` : ''].filter(Boolean).join(' \u00B7 ');

          setSyncCue({ title, detail });

        }

      };

    } catch {}

    return () => { try { ch?.close(); } catch {} };

  }, []);



  useEffect(() => {

    if (!captionsEnabled) {

      try { speechRef.current?.stop?.(); } catch {}

      speechRef.current = null;

      return;

    }

    const W = window as unknown as {

      SpeechRecognition?: new () => {

        lang: string; continuous: boolean; interimResults: boolean;

        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;

        onerror: (() => void) | null;

        onend: (() => void) | null;

        start: () => void; stop: () => void;

      };

      webkitSpeechRecognition?: new () => {

        lang: string; continuous: boolean; interimResults: boolean;

        onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;

        onerror: (() => void) | null;

        onend: (() => void) | null;

        start: () => void; stop: () => void;

      };

    };

    const SR = W.SpeechRecognition || W.webkitSpeechRecognition;

    if (!SR) {

      setStatusMsg('Subtitulos automaticos requieren Chrome o Edge');

      return;

    }

    const rec = new SR();

    rec.lang = 'es-ES';

    rec.continuous = true;

    rec.interimResults = true;

    rec.onresult = (ev) => {

      const idx = ev.results.length - 1;

      if (idx >= 0) setCaptionText(ev.results[idx][0].transcript);

    };

    rec.onerror = () => {};

    rec.onend = () => {

      if (stateRef.current.captionsEnabled) {

        try { rec.start(); } catch {}

      }

    };

    try { rec.start(); } catch {}

    speechRef.current = rec;

    return () => {

      rec.onend = null;

      try { rec.stop(); } catch {}

    };

  }, [captionsEnabled]);



  useEffect(() => {

    const mk = (w: number, h: number) => {

      const c = document.createElement('canvas'); c.width = w; c.height = h; return c;

    };

    if (!bufHARef.current) bufHARef.current = mk(H_W, H_H);

    if (!bufHBRef.current) bufHBRef.current = mk(H_W, H_H);

    if (!bufVARef.current) bufVARef.current = mk(V_W, V_H);

    if (!bufVBRef.current) bufVBRef.current = mk(V_W, V_H);



    let raf = 0;

    let lastDraw = 0;

    const loop = (now: number) => {

      if (now - lastDraw >= 32) {

        lastDraw = now;

        const st = stateRef.current;

        const ov: OverlayBundle = {

          dsk: st.dsk,

          ticker: st.ticker,

          countdown: st.countdown,

          captionsEnabled: st.captionsEnabled,

          captionText: st.captionText,

          nowMs: now,
          logoBugEnabled: st.logoBugEnabled,
        };

        const pvwCtx = pvwCanvasRef.current?.getContext('2d');

        if (pvwCtx) {

          renderSceneToCanvas(pvwCtx, st.previewScene, H_W, H_H, mediaRegRef.current);

        }

        const pgmHCtx = pgmHCanvasRef.current?.getContext('2d');

        if (pgmHCtx && bufHARef.current && bufHBRef.current) {

          renderProgramFrame(

            pgmHCtx, bufHARef.current, bufHBRef.current,

            st.programScene, st.previewScene, st.tBar, st.transType, st.ftb, ov, mediaRegRef.current

          );

        }

        const pgmVCtx = pgmVCanvasRef.current?.getContext('2d');

        if (pgmVCtx && bufVARef.current && bufVBRef.current) {

          renderProgramFrame(

            pgmVCtx, bufVARef.current, bufVBRef.current,

            st.programScene, st.previewScene, st.tBar, st.transType, st.ftb, ov, mediaRegRef.current

          );

        }

      }

      raf = window.requestAnimationFrame(loop);

    };

    raf = window.requestAnimationFrame(loop);

    return () => window.cancelAnimationFrame(raf);

  }, []);



  const stopClipBuffer = useCallback(() => {

    clipTimersRef.current.forEach((t) => window.clearTimeout(t));

    clipTimersRef.current = [];

    try { clipARef.current.rec?.stop(); } catch {}

    try { clipBRef.current.rec?.stop(); } catch {}

    clipARef.current = { rec: null, chunks: [], startedAt: 0 };

    clipBRef.current = { rec: null, chunks: [], startedAt: 0 };

    setClipArmed(false);

  }, []);



  const stopMultistream = useCallback(() => {

    try { liveRecHRef.current?.stop(); } catch {}

    try { liveRecVRef.current?.stop(); } catch {}

    liveRecHRef.current = null;

    liveRecVRef.current = null;

    try { wsHRef.current?.send(JSON.stringify({ type: 'STOP' })); wsHRef.current?.close(); } catch {}

    try { wsVRef.current?.send(JSON.stringify({ type: 'STOP' })); wsVRef.current?.close(); } catch {}

    wsHRef.current = null;

    wsVRef.current = null;

    setLiveStatus('OFFLINE');

  }, []);



  useEffect(() => () => {

    camStreamRef.current?.getTracks().forEach((t) => t.stop());

    screenStreamRef.current?.getTracks().forEach((t) => t.stop());

    stopClipBuffer();

    stopMultistream();

    window.cancelAnimationFrame(autoAnimRef.current);

  }, [stopClipBuffer, stopMultistream]);



  const performSwap = useCallback(() => {

    setProgramId((curPgm) => {

      setPreviewId(curPgm);

      return previewId;

    });

    setTBar(0);

  }, [previewId]);



  const handleCut = () => {

    window.cancelAnimationFrame(autoAnimRef.current);

    performSwap();

  };



  const handleAuto = () => {

    window.cancelAnimationFrame(autoAnimRef.current);

    const start = performance.now();

    const dur = Math.max(150, transMs);

    const step = (now: number) => {

      const p = Math.min(1, (now - start) / dur);

      setTBar(p);

      if (p < 1) autoAnimRef.current = window.requestAnimationFrame(step);

      else performSwap();

    };

    autoAnimRef.current = window.requestAnimationFrame(step);

  };



  const updateTBarFromPointer = (el: HTMLDivElement, clientY: number) => {

    const r = el.getBoundingClientRect();

    const p = Math.min(1, Math.max(0, (clientY - (r.top + 10)) / Math.max(1, r.height - 20)));

    setTBar(p);

    if (p >= 0.985) {

      tBarDragRef.current = false;

      performSwap();

    }

  };



  const toggleCamera = async () => {

    if (camActive) {

      camStreamRef.current?.getTracks().forEach((t) => t.stop());

      camStreamRef.current = null;

      mediaRegRef.current.cameraVideo = null;

      setCamActive(false);

      return;

    }

    try {

      const stream = await navigator.mediaDevices.getUserMedia({

        video: { width: { ideal: 1280 }, height: { ideal: 720 } },

        audio: false,

      });

      const vid = document.createElement('video');

      vid.srcObject = stream; vid.muted = true; vid.playsInline = true;

      await vid.play();

      camStreamRef.current = stream;

      mediaRegRef.current.cameraVideo = vid;

      setCamActive(true);

      setStatusMsg('Camara conectada a 16:9 y 9:16');

    } catch {

      setStatusMsg('No se pudo abrir la camara (revisa permisos)');

    }

  };



  const toggleScreen = async () => {

    if (screenActive) {

      screenStreamRef.current?.getTracks().forEach((t) => t.stop());

      screenStreamRef.current = null;

      mediaRegRef.current.screenVideo = null;

      setScreenActive(false);

      return;

    }

    try {

      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });

      const vid = document.createElement('video');

      vid.srcObject = stream; vid.muted = true; vid.playsInline = true;

      await vid.play();

      screenStreamRef.current = stream;

      mediaRegRef.current.screenVideo = vid;

      setScreenActive(true);

      const mediaCh = channels.find((c) => c.id === 'ch-media');

      if (mediaCh && stream.getAudioTracks().length > 0) streamAudio.attachMediaStream(mediaCh, stream);

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {

        mediaRegRef.current.screenVideo = null;

        setScreenActive(false);

      });

      setStatusMsg('Pantalla compartida en ambos formatos');

    } catch {

      setStatusMsg('Captura de pantalla cancelada');

    }

  };



  const updatePreviewScene = (fn: (sc: StreamScene) => StreamScene) => {

    setScenes((prev) => prev.map((s) => (s.id === previewScene.id ? fn(s) : s)));

  };



  const moveSource = (index: number, delta: -1 | 1) => {

    updatePreviewScene((sc) => {

      const target = index + delta;

      if (target < 0 || target >= sc.sources.length) return sc;

      const list = [...sc.sources];

      const [item] = list.splice(index, 1);

      list.splice(target, 0, item);

      return { ...sc, sources: list };

    });

  };



  const addSource = (kind: SourceKind, imageUrl?: string, customName?: string) => {

    const names: Record<SourceKind, string> = {

      camera: 'Camara en Vivo',

      screen: 'Captura Pantalla',

      image: customName || 'Imagen / Logo',

      color: 'Fondo Estudio',

      text: 'Texto en Escena',

    };

    const next: StreamSource = {

      id: createId('src'),

      name: names[kind],

      kind,

      visible: true,

      opacity: 1,

      scale: 1,

      colorHex: '#181410',

      colorHex2: '#090a0d',

      titleText: 'TITULO EN VIVO',

      subtitleText: 'Subtitulo de escena',

      imageUrl,

    };

    updatePreviewScene((sc) => ({ ...sc, sources: [...sc.sources, next] }));

  };



  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {

    const file = e.target.files?.[0];

    if (!file) return;

    const url = URL.createObjectURL(file);

    const img = new Image(); img.src = url;

    mediaRegRef.current.images.set(url, img);

    addSource('image', url, file.name);

    e.target.value = '';

  };



  const addScene = () => {

    const idx = scenes.length + 1;

    const sc: StreamScene = {

      id: createId('sc'),

      name: `${String(idx).padStart(2, '0')} Escena ${idx}`,

      tag: `SC ${idx}`,

      verticalPanX: 0,

      verticalZoom: 1,

      sources: [{ id: createId('src'), name: 'Fondo Oscuro', kind: 'color', visible: true, opacity: 1, colorHex: '#14161b', colorHex2: '#08090c' }],

    };

    setScenes((p) => [...p, sc]);

    setPreviewId(sc.id);

  };



  const deleteScene = (id: string) => {

    if (scenes.length <= 1) return;

    const rem = scenes.filter((s) => s.id !== id);

    setScenes(rem);

    if (previewId === id) setPreviewId(rem[0].id);

    if (programId === id) setProgramId(rem[0].id);

  };



  const patchChannel = (id: string, patch: Partial<AudioChannelState>) => {

    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));

  };



  const toggleInputChannel = async (ch: AudioChannelState) => {

    if (ch.armed) {

      streamAudio.detachChannelInput(ch.id);

      patchChannel(ch.id, { armed: false });

      return;

    }

    const ok = await streamAudio.attachInputToChannel(ch);

    patchChannel(ch.id, { armed: ok });

    setStatusMsg(ok ? `${ch.name} armado` : 'No se pudo abrir la entrada de audio');

  };



  const buildCombinedStream = (canvas: HTMLCanvasElement) => {

    const vStream = canvas.captureStream(30);

    const aStream = streamAudio.getRecordingStream();

    return new MediaStream([...vStream.getVideoTracks(), ...(aStream ? aStream.getAudioTracks() : [])]);

  };



  const toggleDualRecording = () => {

    if (recording) {

      try { recHRef.current?.stop(); } catch {}

      try { recVRef.current?.stop(); } catch {}

      setRecording(false);

      return;

    }

    if (!pgmHCanvasRef.current || !pgmVCanvasRef.current || typeof MediaRecorder === 'undefined') {

      setStatusMsg('MediaRecorder no disponible');

      return;

    }

    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')

      ? 'video/webm;codecs=vp9,opus'

      : 'video/webm';

    const stamp = new Date().toISOString().replace(/[:.]/g, '-');



    chunksHRef.current = [];

    const mrH = new MediaRecorder(buildCombinedStream(pgmHCanvasRef.current), { mimeType: mime, videoBitsPerSecond: 4_500_000 });

    mrH.ondataavailable = (ev) => { if (ev.data.size > 0) chunksHRef.current.push(ev.data); };

    mrH.onstop = () => downloadBlob(new Blob(chunksHRef.current, { type: 'video/webm' }), `sanctum-16x9-${stamp}.webm`);



    chunksVRef.current = [];

    const mrV = new MediaRecorder(buildCombinedStream(pgmVCanvasRef.current), { mimeType: mime, videoBitsPerSecond: 3_800_000 });

    mrV.ondataavailable = (ev) => { if (ev.data.size > 0) chunksVRef.current.push(ev.data); };

    mrV.onstop = () => downloadBlob(new Blob(chunksVRef.current, { type: 'video/webm' }), `sanctum-9x16-vertical-${stamp}.webm`);



    mrH.start(1000);

    mrV.start(1000);

    recHRef.current = mrH;

    recVRef.current = mrV;

    setRecSeconds(0);

    setRecording(true);

    setStatusMsg('Grabando 16:9 + 9:16 simultaneamente...');

  };



  const startClipSlot = (slot: { rec: MediaRecorder | null; chunks: Blob[]; startedAt: number }) => {

    if (!pgmVCanvasRef.current || typeof MediaRecorder === 'undefined') return;

    try { slot.rec?.stop(); } catch {}

    slot.chunks = [];

    slot.startedAt = Date.now();

    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus' : 'video/webm';

    const rec = new MediaRecorder(buildCombinedStream(pgmVCanvasRef.current), { mimeType: mime, videoBitsPerSecond: 3_500_000 });

    rec.ondataavailable = (ev) => { if (ev.data.size > 0) slot.chunks.push(ev.data); };

    rec.start(1000);

    slot.rec = rec;

  };



  const toggleClipBuffer = () => {

    if (clipArmed) {

      stopClipBuffer();

      setStatusMsg('Buffer de Auto-Clip 30s desactivado');

      return;

    }

    setClipArmed(true);

    startClipSlot(clipARef.current);

    const t1 = window.setTimeout(() => startClipSlot(clipBRef.current), 15_000);

    const ivA = window.setInterval(() => startClipSlot(clipARef.current), 30_000);

    const t2 = window.setTimeout(() => {

      const ivB = window.setInterval(() => startClipSlot(clipBRef.current), 30_000);

      clipTimersRef.current.push(ivB);

    }, 15_000);

    clipTimersRef.current = [t1, ivA, t2];

    setStatusMsg('Buffer Auto-Clip 9:16 armado (guarda los ultimos 15-30s)');

  };



  const saveInstantClip = () => {

    const a = clipARef.current;

    const b = clipBRef.current;

    const pick = (a.chunks.length >= b.chunks.length ? a : b);

    if (pick.chunks.length === 0) {

      setStatusMsg('Activa primero el buffer CLIP o espera 2 segundos');

      return;

    }

    const blob = new Blob([...pick.chunks], { type: 'video/webm' });

    downloadBlob(blob, `sanctum-clip-9x16-${new Date().toISOString().replace(/[:.]/g, '-')}.webm`);

    setStatusMsg('Clip vertical 9:16 exportado al instante');

  };



  const addMarker = () => {

    const t = liveStatus === 'LIVE' ? liveSeconds : recSeconds;

    const next: ChapterMarker = {

      id: createId('mk'),

      timeSec: t,

      label: `Momento ${markers.length + 1} (${programScene.name})`,

    };

    setMarkers((prev) => [...prev, next]);

    setStatusMsg(`Marcador guardado en ${formatTimecode(t)}`);

  };



  const exportMarkers = () => {

    if (markers.length === 0) return;

    const txt = markers.map((m) => `${formatTimecode(m.timeSec)} ${m.label}`).join('\n');

    downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), 'sanctum-capitulos-youtube.txt');

  };



  const startRelayFeed = (orientation: Orientation, canvas: HTMLCanvasElement, targets: SocialDestination[]) => {

    const valid = targets

      .filter((t) => t.rtmpUrl.trim() && t.streamKey.trim())

      .map((t) => ({ name: t.name, url: `${t.rtmpUrl.trim()}${t.streamKey.trim()}` }));

    if (valid.length === 0) return false;



    const ws = new WebSocket(relayUrl);

    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=h264,opus')

      ? 'video/webm;codecs=h264,opus'

      : 'video/webm;codecs=vp8,opus';



    ws.onopen = () => {

      ws.send(JSON.stringify({ type: 'START', orientation, targets: valid }));

      const mr = new MediaRecorder(buildCombinedStream(canvas), {

        mimeType: mime,

        videoBitsPerSecond: orientation === 'vertical' ? 3_800_000 : 4_500_000,

      });

      mr.ondataavailable = (ev) => {

        if (ev.data.size > 0 && ws.readyState === WebSocket.OPEN) {

          ev.data.arrayBuffer().then((buf) => {

            if (ws.readyState === WebSocket.OPEN) ws.send(buf);

          });

        }

      };

      mr.start(500);

      if (orientation === 'horizontal') liveRecHRef.current = mr;

      else liveRecVRef.current = mr;

    };



    ws.onmessage = (ev) => {

      try {

        const msg = JSON.parse(String(ev.data));

        if (msg.message) setStatusMsg(msg.message);

      } catch {}

    };



    ws.onerror = () => {

      setStatusMsg('No se encontro el relay local. Ejecuta "npm run relay" en apps/stream');

      stopMultistream();

    };



    if (orientation === 'horizontal') wsHRef.current = ws;

    else wsVRef.current = ws;

    return true;

  };



  const toggleMultistream = () => {

    if (liveStatus === 'LIVE') {

      stopMultistream();

      setStatusMsg('Multistream detenido');

      return;

    }

    const readyH = enabledH.filter((d) => d.streamKey.trim());

    const readyV = enabledV.filter((d) => d.streamKey.trim());

    if (readyH.length === 0 && readyV.length === 0) {

      setView('SOCIAL');

      setStatusMsg('Agrega al menos una Stream Key en la pestana SOCIAL');

      return;

    }

    let started = false;

    if (readyH.length > 0 && pgmHCanvasRef.current) {

      started = startRelayFeed('horizontal', pgmHCanvasRef.current, readyH) || started;

    }

    if (readyV.length > 0 && pgmVCanvasRef.current) {

      started = startRelayFeed('vertical', pgmVCanvasRef.current, readyV) || started;

    }

    if (started) {

      setLiveSeconds(0);

      setLiveStatus('LIVE');

      setStatusMsg(`Conectando a ${readyH.length} red(es) 16:9 + ${readyV.length} red(es) 9:16...`);

    }

  };



  const patchDest = (id: string, patch: Partial<SocialDestination>) => {

    setDestinations((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  };



  const addCustomDest = () => {

    setDestinations((prev) => [

      ...prev,

      {

        id: createId('dst'),

        platform: 'custom',

        name: `RTMP Personalizado ${prev.length + 1}`,

        rtmpUrl: 'rtmp://',

        streamKey: '',

        orientation: 'horizontal',

        enabled: true,

      },

    ]);

  };



  const getML = useCallback(() => streamAudio.getMasterAnalysers().left, []);

  const getMR = useCallback(() => streamAudio.getMasterAnalysers().right, []);

  const hasSolo = channels.some((c) => c.solo);

  const totalReadyDests = destinations.filter((d) => d.enabled && d.streamKey.trim()).length;



  return (

    <div className="app-shell">

      <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleImageUpload} />



      <header className="topbar">

        <div className="tb-g">

          <div className="brand">
            <img src="./sanctum-logo.png" alt="Sanctum" className="brand-logo" />
            <span className={`dot ${liveStatus === 'LIVE' || recording ? 'is-r' : 'is-a'}`} />
            <span>sanctum stream</span>
          </div>
          <div className={`sync-pill ${syncState === 'LINKED' ? 'is-linked' : ''}`} title="Estado de Sanctum Sync (BroadcastChannel + Hub local 8788)">
            <Radio size={11} />
            <span>SYNC {syncState === 'LINKED' ? 'HUB' : 'LOCAL'}</span>
          </div>

          <div className="oled oled-c tabular">

            <span className={`dot ${liveStatus === 'LIVE' ? 'is-r' : ''}`} />

            <span>{liveStatus === 'LIVE' ? `LIVE ${formatTimecode(liveSeconds)}` : 'STANDBY'}</span>

            <span className="oled-d">|</span>

            <span>16:9 + 9:16</span>

            <span className="oled-d">|</span>

            <span>REC {formatTimecode(recSeconds)}</span>

          </div>

        </div>



        <nav className="view-sw" aria-label="Vistas">

          {(['STUDIO', 'SOCIAL', 'MULTIVIEW', 'AUDIO'] as const).map((v) => (

            <button key={v} type="button" className={`seg-btn ${view === v ? 'is-on' : ''}`} onClick={() => setView(v)}>

              {v === 'SOCIAL' ? `REDES (${enabledH.length + enabledV.length})` : v}

            </button>

          ))}

        </nav>



        <div className="tb-g">

          <button type="button" className={`c-btn ${liveStatus === 'LIVE' ? 'is-live' : 'is-ac'}`} onClick={toggleMultistream}>

            <Wifi size={11} /> {liveStatus === 'LIVE' ? 'STOP LIVE' : `GO LIVE (${totalReadyDests})`}

          </button>

          <button type="button" className={`c-btn ${recording ? 'is-live' : 'is-r'}`} onClick={toggleDualRecording} title="Grabar 16:9 y 9:16 al mismo tiempo">

            {recording ? <Square size={10} /> : <Circle size={10} />} {recording ? 'STOP' : 'REC DUAL'}

          </button>

          <button type="button" className={`c-btn ${clipArmed ? 'is-g' : ''}`} onClick={clipArmed ? saveInstantClip : toggleClipBuffer}

            onContextMenu={(e) => { e.preventDefault(); toggleClipBuffer(); }}

            title={clipArmed ? 'Clic: Guardar Clip 9:16 (ultimos 30s) | Clic derecho: Desactivar buffer' : 'Activar buffer de Auto-Clip Vertical 30s'}>

            <Scissors size={11} /> {clipArmed ? 'SAVE CLIP 9:16' : 'ARM CLIP 30s'}

          </button>

          <button type="button" className={`c-btn ${logoBugEnabled ? 'is-ac' : ''}`} onClick={() => setLogoBugEnabled((v) => !v)} title="Mostrar/Ocultar logo de Sanctum en 16:9 y 9:16">LOGO</button><button type="button" className={`c-btn ${autoSyncDsk ? 'is-g' : ''}`} onClick={() => setAutoSyncDsk((v) => !v)} title="Auto-DSK: muestra automaticamente canciones/cues de Sanctum Sync">AUTO-SYNC</button><button type="button" className="c-btn" onClick={addMarker} title="Guardar marcador de capitulo para YouTube">

            <Bookmark size={11} /> MARK ({markers.length})

          </button>

          <OutputSelector storageKey="audioOut_stream" value={audioOutputId} onChange={setAudioOutputId} label="Out" />

          <button type="button" className="c-btn" onClick={() => setTheme((t) => (t === 'dark' ? 'silver' : 'dark'))} title="Dark / Studio Silver">

            {theme === 'dark' ? <Sun size={12} /> : <Moon size={12} />}

          </button>

        </div>

      </header>



      <main className="workspace">

        <section className="monitors-row" style={{ display: view === 'STUDIO' ? 'grid' : 'none' }}>

          <div className="mon-box is-pvw">

            <div className="mon-hd">

              <span className="mon-lbl"><span className="dot is-g" /> PREVIEW 16:9</span>

              <span className="oled oled-t">{previewScene.name}</span>

            </div>

            <div className="mon-frame">

              <canvas ref={pvwCanvasRef} width={H_W} height={H_H} className="mon-canvas is-16x9" />

            </div>

          </div>



          <div className="trans-rack">

            <div className="mod-hd"><span className="mod-tt">SWITCHER</span><span className="oled oled-t tabular">{transMs}ms</span></div>

            <div className="trans-types">

              {(['MIX', 'DIP', 'WIPE'] as const).map((t) => (

                <button key={t} type="button" className={`trans-btn ${transType === t ? 'is-on' : ''}`} onClick={() => setTransType(t)}>{t}</button>

              ))}

            </div>

            <div className="trans-types">

              {[300, 600, 1000].map((ms) => (

                <button key={ms} type="button" className={`trans-btn tabular ${transMs === ms ? 'is-on' : ''}`} onClick={() => setTransMs(ms)}>{ms}</button>

              ))}

            </div>

            <div className="tbar-wrap">

              <div

                className="tbar-track"

                title="T-Bar manual (aplica a 16:9 y 9:16 simultaneamente)"

                onPointerDown={(e: RPE<HTMLDivElement>) => {

                  e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId);

                  tBarDragRef.current = true; updateTBarFromPointer(e.currentTarget, e.clientY);

                }}

                onPointerMove={(e: RPE<HTMLDivElement>) => {

                  if (!tBarDragRef.current) return;

                  updateTBarFromPointer(e.currentTarget, e.clientY);

                }}

                onPointerUp={(e: RPE<HTMLDivElement>) => {

                  tBarDragRef.current = false;

                  try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}

                }}

              >

                <div className="tbar-slot" />

                <div className="tbar-handle" style={{ top: `calc(10px + ${tBar} * (100% - 20px))` }}><span className="tbar-bar" /></div>

              </div>

            </div>

            <div className="trans-ops">

              <button type="button" className="big-btn is-cut" onClick={handleCut}>CUT</button>

              <button type="button" className="big-btn is-auto" onClick={handleAuto}>AUTO</button>

            </div>

            <div className="trans-ops">

              <button type="button" className={`c-btn ${dsk.enabled ? 'is-on' : ''}`} onClick={() => setDsk((d) => ({ ...d, enabled: !d.enabled }))}>DSK</button>

              <button type="button" className={`c-btn ${ftb ? 'is-live' : ''}`} onClick={() => setFtb((v) => !v)}>FTB</button>

            </div>

          </div>



          <div className="mon-box is-pgm">

            <div className="mon-hd">

              <span className="mon-lbl"><span className="dot is-r" /><Tv size={11} /> PROGRAM 16:9</span>

              <div className="tb-g">

                <span className="oled oled-t">{enabledH.length} REDES</span>

                <button type="button" className="tiny-btn" title="Pantalla completa 16:9" onClick={() => pgmHCanvasRef.current?.requestFullscreen?.()}>

                  <Maximize2 size={10} />

                </button>

              </div>

            </div>

            <div className="mon-frame">

              <canvas ref={pgmHCanvasRef} width={H_W} height={H_H} className="mon-canvas is-16x9" />

            </div>

          </div>



          <div className="mon-box is-vert">

            <div className="mon-hd">

              <span className="mon-lbl"><Smartphone size={11} /> VERTICAL 9:16</span>

              <div className="tb-g">

                <button type="button" className={`tiny-btn ${showSafeZones ? 'is-on' : ''}`} onClick={() => setShowSafeZones((v) => !v)} title="Guias de Zona Segura TikTok/Reels/Shorts">

                  SAFE

                </button>

                <span className="oled oled-t">{enabledV.length}</span>

              </div>

            </div>

            <div className="mon-frame">

              <canvas ref={pgmVCanvasRef} width={V_W} height={V_H} className="mon-canvas is-9x16" />

              {showSafeZones && (

                <div className="safe-overlay">

                  <div className="safe-top">TOP UI</div>

                  <div className="safe-mid"><div className="safe-right" /></div>

                  <div className="safe-bot">COMENTARIOS / TIKTOK / REELS</div>

                </div>

              )}

            </div>

          </div>

        </section>



        {view === 'STUDIO' && (

          <section className="dock-row">

            <div className="rack-mod">

              <div className="mod-hd">

                <span className="mod-tt"><Layers size={11} style={{ display: 'inline', marginRight: 4 }} />ESCENAS</span>

                <button type="button" className="tiny-btn" onClick={addScene} title="Nueva escena"><Plus size={11} /></button>

              </div>

              <div className="scroll-list">

                {scenes.map((sc) => {

                  const isPvw = sc.id === previewScene.id;

                  const isPgm = sc.id === programScene.id;

                  const cls = isPvw && isPgm ? 'is-both' : isPgm ? 'is-pgm' : isPvw ? 'is-pvw' : '';

                  return (

                    <div key={sc.id} className={`sc-row ${cls}`} onClick={() => setPreviewId(sc.id)} onDoubleClick={() => setProgramId(sc.id)}>

                      <span className="sc-name">{sc.name}</span>

                      {isPvw && <span className="tally-pill pvw">PVW</span>}

                      {isPgm && <span className="tally-pill pgm">PGM</span>}

                      {scenes.length > 1 && (

                        <button type="button" className="tiny-btn" onClick={(e) => { e.stopPropagation(); deleteScene(sc.id); }}><Trash2 size={10} /></button>

                      )}

                    </div>

                  );

                })}

              </div>

              <div style={{ borderTop: '1px solid var(--hl)', paddingTop: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>

                <div className="range-row">

                  <span>9:16 PAN</span>

                  <input type="range" min={-1} max={1} step={0.05} value={previewScene.verticalPanX}

                    onChange={(e) => updatePreviewScene((sc) => ({ ...sc, verticalPanX: parseFloat(e.target.value) }))} />

                  <span className="tabular">{Math.round(previewScene.verticalPanX * 100)}%</span>

                </div>

                <div className="range-row">

                  <span>9:16 ZOOM</span>

                  <input type="range" min={1} max={2} step={0.05} value={previewScene.verticalZoom}

                    onChange={(e) => updatePreviewScene((sc) => ({ ...sc, verticalZoom: parseFloat(e.target.value) }))} />

                  <span className="tabular">{previewScene.verticalZoom.toFixed(2)}x</span>

                </div>

              </div>

            </div>



            <div className="rack-mod">

              <div className="mod-hd">

                <span className="mod-tt">FUENTES (PVW)</span>

                <div className="tb-g">

                  <button type="button" className={`tiny-btn ${camActive ? 'is-g' : ''}`} onClick={toggleCamera} title="Camara"><Camera size={11} /></button>

                  <button type="button" className={`tiny-btn ${screenActive ? 'is-g' : ''}`} onClick={toggleScreen} title="Pantalla"><Monitor size={11} /></button>

                  <button type="button" className="tiny-btn" onClick={() => fileInputRef.current?.click()} title="Imagen/Logo"><ImageIcon size={11} /></button>

                  <button type="button" className="tiny-btn" onClick={() => addSource('text')} title="Texto"><Type size={11} /></button>

                  <button type="button" className="tiny-btn" onClick={() => addSource('color')} title="Fondo"><Palette size={11} /></button>

                </div>

              </div>

              <div className="scroll-list">

                {previewScene.sources.map((src, idx) => (

                  <div key={src.id} className="src-row">

                    <div className="src-top">

                      <button type="button" className={`tiny-btn ${src.visible ? '' : 'is-off'}`} onClick={() =>

                        updatePreviewScene((sc) => ({ ...sc, sources: sc.sources.map((x) => x.id === src.id ? { ...x, visible: !x.visible } : x) }))

                      }>

                        {src.visible ? <Eye size={11} /> : <EyeOff size={11} />}

                      </button>

                      <span className="src-name">{src.name}</span>

                      <button type="button" className="tiny-btn" onClick={() => moveSource(idx, -1)}><ArrowUp size={10} /></button>

                      <button type="button" className="tiny-btn" onClick={() => moveSource(idx, 1)}><ArrowDown size={10} /></button>

                      <button type="button" className="tiny-btn" onClick={() =>

                        updatePreviewScene((sc) => ({ ...sc, sources: sc.sources.filter((x) => x.id !== src.id) }))

                      }><Trash2 size={10} /></button>

                    </div>

                    {src.kind === 'text' && (

                      <input type="text" className="field-in" value={src.titleText || ''} placeholder="Titulo en escena"

                        onChange={(e) => updatePreviewScene((sc) => ({ ...sc, sources: sc.sources.map((x) => x.id === src.id ? { ...x, titleText: e.target.value } : x) }))} />

                    )}

                    <div className="range-row">

                      <span>OPAC</span>

                      <input type="range" min={0} max={1} step={0.05} value={src.opacity}

                        onChange={(e) => updatePreviewScene((sc) => ({ ...sc, sources: sc.sources.map((x) => x.id === src.id ? { ...x, opacity: parseFloat(e.target.value) } : x) }))} />

                      <span className="tabular">{Math.round(src.opacity * 100)}%</span>

                    </div>

                  </div>

                ))}

              </div>

            </div>



            <div className="rack-mod">

              <div className="mod-hd">

                <span className="mod-tt"><Zap size={10} style={{ display: 'inline', marginRight: 3 }} />PRO OVERLAYS</span>

                <span className="oled oled-t">{toolTab}</span>

              </div>

              <div className="mini-tabs">

                {(['DSK', 'TICKER', 'TIMER', 'SUBS'] as const).map((tb) => (

                  <button key={tb} type="button" className={`mini-tab ${toolTab === tb ? 'is-on' : ''}`} onClick={() => setToolTab(tb)}>{tb}</button>

                ))}

              </div>



              {toolTab === 'DSK' && (

                <>

                  <div style={{ display: 'flex', gap: 4 }}>

                    <button type="button" className={`c-btn ${dsk.enabled ? 'is-on' : ''}`} style={{ flex: 1 }} onClick={() => setDsk((d) => ({ ...d, enabled: !d.enabled }))}>

                      {dsk.enabled ? 'LOWER THIRD ON' : 'MOSTRAR LOWER THIRD'}

                    </button>

                  </div>

                  <input type="text" className="field-in" value={dsk.title} placeholder="Titulo..." onChange={(e) => setDsk((d) => ({ ...d, title: e.target.value }))} />

                  <input type="text" className="field-in" value={dsk.subtitle} placeholder="Subtitulo..." onChange={(e) => setDsk((d) => ({ ...d, subtitle: e.target.value }))} />

                  <div className="trans-types">

                    {(['banner', 'minimal', 'caption'] as LowerThirdStyle[]).map((st) => (

                      <button key={st} type="button" className={`trans-btn ${dsk.style === st ? 'is-on' : ''}`} onClick={() => setDsk((d) => ({ ...d, style: st }))}>{st.toUpperCase()}</button>

                    ))}

                  </div>

                  {syncCue && (

                    <button type="button" className="c-btn is-ac" onClick={() => setDsk((d) => ({ ...d, enabled: true, title: syncCue.title, subtitle: syncCue.detail || 'En vivo' }))}>

                      <Radio size={11} /> CUE: {syncCue.title}

                    </button>

                  )}

                </>

              )}



              {toolTab === 'TICKER' && (

                <>

                  <button type="button" className={`c-btn ${ticker.enabled ? 'is-on' : ''}`} onClick={() => setTicker((t) => ({ ...t, enabled: !t.enabled }))}>

                    {ticker.enabled ? 'TICKER EN VIVO (ON)' : 'ACTIVAR TICKER DESLIZANTE'}

                  </button>

                  <input type="text" className="field-in" value={ticker.text} placeholder="Texto de avisos / noticias..."

                    onChange={(e) => setTicker((t) => ({ ...t, text: e.target.value }))} />

                  <div className="range-row">

                    <span>VELOCIDAD</span>

                    <input type="range" min={45} max={190} step={5} value={ticker.speed}

                      onChange={(e) => setTicker((t) => ({ ...t, speed: parseInt(e.target.value, 10) }))} />

                    <span className="tabular">{ticker.speed}px/s</span>

                  </div>

                </>

              )}



              {toolTab === 'TIMER' && (

                <>

                  <div className="oled oled-t tabular" style={{ fontSize: 18, textAlign: 'center', padding: 6 }}>

                    <Clock size={13} style={{ display: 'inline', marginRight: 6 }} />{formatMMSS(countdown.secondsLeft)}

                  </div>

                  <input type="text" className="field-in" value={countdown.label} placeholder="Etiqueta (ej. INICIAMOS EN)"

                    onChange={(e) => setCountdown((c) => ({ ...c, label: e.target.value }))} />

                  <div className="trans-types">

                    {[180, 300, 600].map((s) => (

                      <button key={s} type="button" className="trans-btn tabular" onClick={() => setCountdown((c) => ({ ...c, secondsLeft: s }))}>{s / 60}m</button>

                    ))}

                  </div>

                  <div className="trans-ops">

                    <button type="button" className={`c-btn ${countdown.enabled ? 'is-on' : ''}`} onClick={() => setCountdown((c) => ({ ...c, enabled: !c.enabled }))}>

                      {countdown.enabled ? 'OCULTAR' : 'MOSTRAR'}

                    </button>

                    <button type="button" className={`c-btn ${countdown.running ? 'is-g' : ''}`} onClick={() => setCountdown((c) => ({ ...c, running: !c.running, enabled: true }))}>

                      {countdown.running ? 'PAUSAR' : 'INICIAR'}

                    </button>

                  </div>

                </>

              )}



              {toolTab === 'SUBS' && (

                <>

                  <button type="button" className={`c-btn ${captionsEnabled ? 'is-g' : ''}`} onClick={() => setCaptionsEnabled((v) => !v)}>

                    <MessageSquare size={11} /> {captionsEnabled ? 'SUBTITULOS IA: ON' : 'ACTIVAR SUBTITULOS EN VIVO'}

                  </button>

                  <input type="text" className="field-in" value={captionText} placeholder="Texto subtitulo en vivo (o habla por microfono)..."

                    onChange={(e) => setCaptionText(e.target.value)} />

                  <div className="oled oled-t" style={{ lineHeight: 1.35 }}>

                    Se muestra automaticamente en zona segura tanto en 16:9 como en 9:16.

                  </div>

                </>

              )}



              <div className="oled oled-t" style={{ marginTop: 'auto', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>

                {statusMsg}

              </div>

            </div>



            <div className="rack-mod">

              <div className="mod-hd">

                <span className="mod-tt"><Sliders size={11} style={{ display: 'inline', marginRight: 4 }} />AUDIO + AUTO-DUCK</span>

                <div className="tb-g">

                  <button type="button" className={`c-btn ${autoDuck ? (duckLit ? 'is-on' : 'is-ac') : ''}`} style={{ height: 21 }} onClick={() => setAutoDuck((v) => !v)}

                    title="Baja automaticamente Musica/Media cuando hablas por Mic 1">

                    DUCK {autoDuck ? (duckLit ? 'ACTIVO' : 'ON') : 'OFF'}

                  </button>

                  <button type="button" className="c-btn" style={{ height: 21 }} onClick={() => setView('AUDIO')}>EQ</button>

                </div>

              </div>

              <div className="mixer-row">

                {channels.map((ch) => (

                  <div key={ch.id} className="a-strip" style={{ opacity: (hasSolo ? !ch.solo || ch.muted : ch.muted) ? 0.65 : 1 }}>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

                      <span className="oled oled-t">{ch.tag}</span>

                      {ch.kind !== 'media' ? (

                        <button type="button" className={`tiny-btn ${ch.armed ? 'is-g' : ''}`} onClick={() => toggleInputChannel(ch)}>

                          {ch.armed ? <Mic size={10} /> : <MicOff size={10} />}

                        </button>

                      ) : (

                        <button type="button" className="tiny-btn" onClick={() => streamAudio.triggerTestTone(ch)}>1k</button>

                      )}

                    </div>

                    <div className="a-name">{ch.name}</div>

                    <div className="a-ms">

                      <button type="button" className={`ms-b ${ch.muted ? 'is-m' : ''}`} onClick={() => patchChannel(ch.id, { muted: !ch.muted })}>

                        {ch.muted ? <VolumeX size={10} /> : <Volume2 size={10} />}

                      </button>

                      <button type="button" className={`ms-b ${ch.solo ? 'is-s' : ''}`} onClick={() => patchChannel(ch.id, { solo: !ch.solo })}>S</button>

                      <button type="button" className={`ms-b ${ch.monitor ? 'is-g' : ''}`} onClick={() => patchChannel(ch.id, { monitor: !ch.monitor })}>MON</button>

                    </div>

                    <div className="a-fader">

                      <ConsoleFader label={ch.name} value={ch.volume} defaultValue={0.8} onChange={(v) => patchChannel(ch.id, { volume: v })} />

                      <LedMeter getAnalyser={() => streamAudio.getChannelAnalyser(ch.id)} />

                    </div>

                    <div className="oled oled-t tabular" style={{ textAlign: 'center' }}>{faderPosToDbString(ch.volume)}</div>

                  </div>

                ))}

                <div className="a-strip is-master">

                  <div className="mod-tt" style={{ textAlign: 'center', color: 'var(--ac)' }}>MASTER</div>

                  <div className="a-fader">

                    <ConsoleFader label="Master" value={masterVol} defaultValue={0.84} onChange={setMasterVol} />

                    <div style={{ display: 'flex', gap: 2 }}><LedMeter getAnalyser={getML} /><LedMeter getAnalyser={getMR} /></div>

                  </div>

                  <div className="oled oled-t tabular" style={{ textAlign: 'center' }}>{faderPosToDbString(masterVol)}</div>

                </div>

              </div>

            </div>

          </section>

        )}



        {view === 'SOCIAL' && (

          <div className="social-layout">

            <div className="social-grid">

              {destinations.map((dst) => (

                <div key={dst.id} className={`soc-card ${dst.enabled ? (liveStatus === 'LIVE' && dst.streamKey.trim() ? 'is-live' : 'is-on') : ''}`}>

                  <div className="mon-hd">

                    <span style={{ fontWeight: 700, fontSize: 12.5 }}>{dst.name}</span>

                    <div className="tb-g">

                      <button type="button" className={`c-btn ${dst.enabled ? 'is-on' : ''}`} style={{ height: 22 }}

                        onClick={() => patchDest(dst.id, { enabled: !dst.enabled })}>

                        {dst.enabled ? 'ACTIVO' : 'OFF'}

                      </button>

                      {dst.platform === 'custom' && (

                        <button type="button" className="tiny-btn" onClick={() => setDestinations((p) => p.filter((x) => x.id !== dst.id))}>

                          <Trash2 size={10} />

                        </button>

                      )}

                    </div>

                  </div>



                  <div className="trans-ops">

                    <button type="button" className={`c-btn ${dst.orientation === 'horizontal' ? 'is-ac' : ''}`}

                      onClick={() => patchDest(dst.id, { orientation: 'horizontal' })}>

                      <Tv size={11} /> 16:9 HORIZONTAL

                    </button>

                    <button type="button" className={`c-btn ${dst.orientation === 'vertical' ? 'is-ac' : ''}`}

                      onClick={() => patchDest(dst.id, { orientation: 'vertical' })}>

                      <Smartphone size={11} /> 9:16 VERTICAL

                    </button>

                  </div>



                  <input type="text" className="field-in" value={dst.rtmpUrl} placeholder="URL RTMP / RTMPS"

                    onChange={(e) => patchDest(dst.id, { rtmpUrl: e.target.value })} />

                  <input type="password" className="field-in" value={dst.streamKey} placeholder="Pega aqui tu Stream Key..."

                    onChange={(e) => patchDest(dst.id, { streamKey: e.target.value })} />

                </div>

              ))}

              <button type="button" className="soc-card" style={{ alignItems: 'center', justifyContent: 'center', cursor: 'pointer', minHeight: 140 }} onClick={addCustomDest}>

                <Plus size={20} />

                <span className="mod-tt">AGREGAR SERVIDOR RTMP</span>

              </button>

            </div>



            <aside className="rack-mod">

              <div className="mod-hd"><span className="mod-tt">PUENTE MULTISTREAM (FFMPEG)</span></div>

              <input type="text" className="field-in" value={relayUrl} onChange={(e) => setRelayUrl(e.target.value)} />

              <div className="oled oled-t" style={{ lineHeight: 1.45 }}>

                Para emitir a todas las redes a la vez (YouTube, Facebook, TikTok, Instagram, Twitch, Kick, X), abre otra terminal en <b>apps\stream</b> y ejecuta:

                <div style={{ marginTop: 6, color: '#fff' }}>npm run relay</div>

              </div>

              <div className="oled oled-t tabular">

                Listos 16:9: {enabledH.filter((d) => d.streamKey.trim()).length} | Listos 9:16: {enabledV.filter((d) => d.streamKey.trim()).length}

              </div>

              <button type="button" className={`c-btn ${liveStatus === 'LIVE' ? 'is-live' : 'is-ac'}`} style={{ height: 34 }} onClick={toggleMultistream}>

                <Wifi size={12} /> {liveStatus === 'LIVE' ? 'DETENER MULTISTREAM' : 'INICIAR MULTISTREAM DUAL'}

              </button>



              <div className="mod-hd" style={{ marginTop: 10 }}>

                <span className="mod-tt">MARCADORES / CAPITULOS</span>

                <button type="button" className="tiny-btn" onClick={exportMarkers} title="Exportar .txt para YouTube"><Download size={11} /></button>

              </div>

              <div className="scroll-list">

                {markers.length === 0 ? (

                  <div className="oled oled-t">Pulsa MARK en la barra superior para guardar momentos clave.</div>

                ) : markers.map((m) => (

                  <div key={m.id} className="sc-row">

                    <span className="oled oled-t tabular">{formatTimecode(m.timeSec)}</span>

                    <input type="text" className="field-in" value={m.label}

                      onChange={(e) => setMarkers((p) => p.map((x) => x.id === m.id ? { ...x, label: e.target.value } : x))} />

                  </div>

                ))}

              </div>

            </aside>

          </div>

        )}



        {view === 'MULTIVIEW' && (

          <div className="mv-grid">

            {scenes.map((sc) => {

              const isPvw = sc.id === previewScene.id;

              const isPgm = sc.id === programScene.id;

              return (

                <div key={sc.id} className={`mv-card ${isPgm ? 'is-pgm' : isPvw ? 'is-pvw' : ''}`} onClick={() => setPreviewId(sc.id)} onDoubleClick={() => setProgramId(sc.id)}>

                  <div className="mon-hd">

                    <span className="sc-name">{sc.name}</span>

                    <div className="tb-g">

                      {isPvw && <span className="tally-pill pvw">PVW</span>}

                      {isPgm && <span className="tally-pill pgm">PGM</span>}

                    </div>

                  </div>

                  <div className="mv-preview">

                    <span className="oled oled-t">{sc.tag}</span>

                    <span style={{ fontSize: 11, color: 'var(--mu)' }}>

                      {sc.sources.filter((s) => s.visible).length} fuentes | 9:16 Zoom {sc.verticalZoom.toFixed(1)}x

                    </span>

                  </div>

                  <div className="trans-ops">

                    <button type="button" className="c-btn is-g" onClick={(e) => { e.stopPropagation(); setPreviewId(sc.id); }}>PREVIEW</button>

                    <button type="button" className="c-btn is-r" onClick={(e) => { e.stopPropagation(); setProgramId(sc.id); }}>TAKE LIVE</button>

                  </div>

                </div>

              );

            })}

          </div>

        )}



        {view === 'AUDIO' && (

          <div className="audio-full">

            {channels.map((ch) => (

              <div key={ch.id} className="a-strip-lg">

                <div className="mon-hd">

                  <span className="oled oled-t">{ch.tag}</span>

                  <button type="button" className="tiny-btn" title="Reset EQ" onClick={() => patchChannel(ch.id, { gainDb: 0, highDb: 0, midDb: 0, lowDb: 0 })}>

                    <RotateCcw size={10} />

                  </button>

                </div>

                <input type="text" className="field-in" value={ch.name} onChange={(e) => patchChannel(ch.id, { name: e.target.value })} />

                {ch.kind !== 'media' ? (

                  <button type="button" className={`c-btn ${ch.armed ? 'is-g' : ''}`} onClick={() => toggleInputChannel(ch)}>

                    {ch.armed ? <Mic size={12} /> : <MicOff size={12} />} {ch.armed ? 'ACTIVO' : 'ARMAR'}

                  </button>

                ) : (

                  <button type="button" className="c-btn" onClick={() => streamAudio.triggerTestTone(ch)}>TONO 1 kHz</button>

                )}

                <div className="eq-grid">

                  <RotaryKnob label="GAIN" size={30} min={-12} max={12} defaultValue={0} bipolar value={ch.gainDb} onChange={(v) => patchChannel(ch.id, { gainDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />

                  <RotaryKnob label="HI" size={30} min={-12} max={12} defaultValue={0} bipolar value={ch.highDb} onChange={(v) => patchChannel(ch.id, { highDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />

                  <RotaryKnob label="MID" size={30} min={-12} max={12} defaultValue={0} bipolar value={ch.midDb} onChange={(v) => patchChannel(ch.id, { midDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />

                  <RotaryKnob label="LOW" size={30} min={-12} max={12} defaultValue={0} bipolar value={ch.lowDb} onChange={(v) => patchChannel(ch.id, { lowDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />

                </div>

                <div className="a-ms">

                  <button type="button" className={`ms-b ${ch.muted ? 'is-m' : ''}`} onClick={() => patchChannel(ch.id, { muted: !ch.muted })}>MUTE</button>

                  <button type="button" className={`ms-b ${ch.solo ? 'is-s' : ''}`} onClick={() => patchChannel(ch.id, { solo: !ch.solo })}>SOLO</button>

                  <button type="button" className={`ms-b ${ch.monitor ? 'is-g' : ''}`} onClick={() => patchChannel(ch.id, { monitor: !ch.monitor })}>MON</button>

                </div>

                <div className="a-fader" style={{ minHeight: 150 }}>

                  <ConsoleFader label={ch.name} value={ch.volume} defaultValue={0.8} onChange={(v) => patchChannel(ch.id, { volume: v })} />

                  <LedMeter getAnalyser={() => streamAudio.getChannelAnalyser(ch.id)} />

                </div>

                <div className="oled oled-t tabular" style={{ textAlign: 'center' }}>{faderPosToDbString(ch.volume)}</div>

              </div>

            ))}

            <div className="a-strip-lg" style={{ borderLeft: '2px solid var(--ac)' }}>

              <div className="mod-tt" style={{ textAlign: 'center', color: 'var(--ac)' }}>MASTER BROADCAST</div>

              <div className="oled oled-t" style={{ textAlign: 'center' }}>LIMITER -6 dB ON</div>

              <button type="button" className={`c-btn ${autoDuck ? (duckLit ? 'is-on' : 'is-ac') : ''}`} onClick={() => setAutoDuck((v) => !v)}>

                AUTO-DUCK {autoDuck ? 'ON' : 'OFF'}

              </button>

              <div className="a-fader" style={{ minHeight: 200 }}>

                <ConsoleFader label="Master" value={masterVol} defaultValue={0.84} onChange={setMasterVol} />

                <div style={{ display: 'flex', gap: 3 }}><LedMeter getAnalyser={getML} /><LedMeter getAnalyser={getMR} /></div>

              </div>

              <div className="oled oled-t tabular" style={{ textAlign: 'center' }}>{faderPosToDbString(masterVol)}</div>

            </div>

          </div>

        )}

      </main>

    </div>

  );

}



export default App;
