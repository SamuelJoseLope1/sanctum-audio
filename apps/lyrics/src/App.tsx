import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit3,
  Eraser,
  ExternalLink,
  Eye,
  Film,
  Folder,
  FolderPlus,
  GripVertical,
  Layers,
  LayoutTemplate,
  ListOrdered,
  Lock,
  Megaphone,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  Moon,
  Music,
  Pause,
  Play,
  Plus,
  Power,
  QrCode,
  Radio,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
  Wifi,
  X,
  Zap
} from 'lucide-react';
import { detectSectionKind, formatSlidesByLines, SectionKind } from './slideFormatter';
import {
  ImportedSlide,
  ImportedSong,
  loadSavedSongs,
  parseSongFiles,
  saveSongs,
  stripChords
} from './songImporter';
import { generateQrSvg } from './qrGenerator';
import {
  createProjectorReactiveScript,
  drawReactiveFrame,
  REACTIVE_PRESETS,
  ReactivePresetId
} from './audioReactiveBg';
import {
  exportProjectPayload,
  importProjectJson,
  loadProjectsState,
  ProjectItem,
  ProjectsState,
  pUid,
  saveProjectsState,
  ServiceProject
} from './projectsStore';

type Slide = ImportedSlide;
type Song = ImportedSong;

interface MediaBg {
  id: string;
  name: string;
  kind: 'reactive' | 'motion' | 'gradient' | 'image' | 'video';
  value: string;
  preset?: ReactivePresetId;
  custom?: boolean;
}

interface DetectedDisplay {
  id: string;
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  isPrimary: boolean;
}

type OutputMode = 'projector' | 'stage' | 'lower-third' | 'lobby';

interface OutputConfig {
  id: string;
  name: string;
  mode: OutputMode;
  displayId: string;
  isOpen: boolean;
}

type LookTemplate = 'center' | 'lower-third' | 'box' | 'contrast';
type TransitionType = 'fade' | 'zoom' | 'none';
type RemoteRole = 'operator' | 'stage' | 'congregation';
type VocalFollowMode = 'off' | 'assist' | 'auto';
type DeckMode = 'song' | 'bible' | 'announcement';
type DrawerTab = 'shows' | 'media' | 'bible' | 'functions' | 'templates';
type RightTab = 'style' | 'outputs' | 'stage';

const BUILTIN_BGS: MediaBg[] = [
  ...REACTIVE_PRESETS.map((p) => ({
    id: p.id,
    name: p.name,
    kind: 'reactive' as const,
    value: 'linear-gradient(135deg, #0b1026 0%, #312e81 50%, #0ea5e9 100%)',
    preset: p.id
  })),
  { id: 'm1', name: 'Aurora Adoración', kind: 'motion', value: 'linear-gradient(-45deg, #0b1026, #1e1b4b, #0f3d5e, #1e1035)' },
  { id: 'm2', name: 'Fuego Suave', kind: 'motion', value: 'linear-gradient(-45deg, #240b0b, #6b211a, #3b1708, #1a0b12)' },
  { id: 'm3', name: 'Bosque Esmeralda', kind: 'motion', value: 'linear-gradient(-45deg, #041714, #0d4a42, #072c38, #051214)' },
  { id: 'm4', name: 'Gloria Púrpura', kind: 'motion', value: 'linear-gradient(-45deg, #160926, #4c1d6b, #28104a, #0e071a)' },
  { id: 'g1', name: 'Azul Profundo', kind: 'gradient', value: 'linear-gradient(135deg, #090d1a 0%, #162347 50%, #0a1024 100%)' },
  { id: 'g2', name: 'Negro Puro', kind: 'gradient', value: '#000000' }
];

const INITIAL_SONGS: Song[] = [
  {
    id: 's1',
    title: 'Gracia Sublime Es',
    artist: 'Phil Wickham',
    key: 'G',
    slides: [
      {
        id: 's1-1',
        label: 'Verso 1',
        text: 'Quién rompe el poder del pecado\nSu amor es fuerte y poderoso\nEl Rey de gloria, el Rey de majestad',
        chordsText: '[G]Quién rompe el poder del pecado\nSu a[C]mor es fuerte y poderoso\nEl [Em]Rey de gloria, el [D]Rey de majestad'
      },
      {
        id: 's1-2',
        label: 'Verso 2',
        text: 'Conmueve el mundo con su estruendo\nY nos asombra con maravillas\nEl Rey de gloria, el Rey de majestad',
        chordsText: '[G]Conmueve el mundo con su estruendo\nY nos a[C]sombra con maravillas\nEl [Em]Rey de gloria, el [D]Rey de majestad'
      },
      {
        id: 's1-3',
        label: 'Coro',
        text: 'Gracia sublime es\nPerfecto es tu amor\nTomaste mi lugar\nCargaste tú mi cruz',
        chordsText: '[G]Gracia sublime es\nPer[C]fecto es tu amor\nTo[Em]maste mi lugar\nCar[D]gaste tú mi cruz'
      },
      {
        id: 's1-4',
        label: 'Coro 2',
        text: 'Tu vida diste ahí\nY ahora libre soy\nJesús te adoro\nPor lo que hiciste en mí',
        chordsText: 'Tu [G]vida diste ahí\nY a[C]hora libre soy\nJe[Em]sús te adoro\nPor lo que hi[D]ciste en mí'
      },
      {
        id: 's1-5',
        label: 'Puente',
        text: 'Digno es el Cordero de Dios\nDigno es el Rey que la muerte venció',
        chordsText: '[G]Digno es el Cordero de Dios\n[C]Digno es el Rey que la muerte venció'
      }
    ]
  },
  {
    id: 's2',
    title: 'Cuán Grande Es Dios',
    artist: 'Chris Tomlin',
    key: 'C',
    slides: [
      {
        id: 's2-1',
        label: 'Verso 1',
        text: 'El esplendor de un Rey\nVestido en majestad\nLa tierra alegre está\nLa tierra alegre está',
        chordsText: '[C]El esplendor de un Rey\nVes[Am]tido en majestad\nLa [F]tierra alegre está\nLa tierra alegre está'
      },
      {
        id: 's2-2',
        label: 'Coro',
        text: 'Cuán grande es Dios\nCántale, cuán grande es Dios\nY todos lo verán\nCuán grande es Dios',
        chordsText: '[C]Cuán grande es Dios\nCántale, [Am]cuán grande es Dios\nY [F]todos lo ve[G]rán\nCuán grande es [C]Dios'
      },
      {
        id: 's2-3',
        label: 'Puente',
        text: 'Nombre sobre todo es\nTú eres digno de alabar\nY mi ser dirá\nCuán grande es Dios',
        chordsText: '[C]Nombre sobre todo es\n[Am]Tú eres digno de alabar\nY mi [F]ser dirá\nCuán [G]grande es [C]Dios'
      }
    ]
  },
  {
    id: 's3',
    title: 'Way Maker (Milagroso)',
    artist: 'Sinach',
    key: 'E',
    slides: [
      {
        id: 's3-1',
        label: 'Verso 1',
        text: 'Aquí estás, te vemos mover\nTe adoraré, te adoraré\nAquí estás, obrando en mí\nTe adoraré, te adoraré',
        chordsText: '[A]Aquí estás, te vemos mover\n[E]Te adoraré, te adoraré\n[B]Aquí estás, obrando en mí\n[C#m]Te adoraré, te adoraré'
      },
      {
        id: 's3-2',
        label: 'Coro',
        text: 'Milagroso, abres camino\nCumples promesas, luz en tinieblas\nMi Dios, así eres tú',
        chordsText: '[A]Milagroso, abres camino\n[E]Cumples promesas, [B]luz en tinieblas\nMi [C#m]Dios, así eres tú'
      }
    ]
  }
];

const INITIAL_BIBLE: Slide[] = [
  { id: 'b1', label: 'Juan 3:16', refText: 'Juan 3:16 (RVR1960)', text: 'Porque de tal manera amó Dios al mundo,\nque ha dado a su Hijo unigénito,\npara que todo aquel que en él cree,\nno se pierda, mas tenga vida eterna.' },
  { id: 'b2', label: 'Salmos 23:1-2', refText: 'Salmos 23:1-2 (RVR1960)', text: 'Jehová es mi pastor; nada me faltará.\nEn lugares de delicados pastos me hará descansar;\nJunto a aguas de reposo me pastoreará.' },
  { id: 'b3', label: 'Filipenses 4:13', refText: 'Filipenses 4:13 (RVR1960)', text: 'Todo lo puedo en Cristo que me fortalece.' },
  { id: 'b4', label: 'Isaías 41:10', refText: 'Isaías 41:10 (RVR1960)', text: 'No temas, porque yo estoy contigo;\nno desmayes, porque yo soy tu Dios que te esfuerzo.' },
  { id: 'b5', label: 'Jeremías 29:11', refText: 'Jeremías 29:11 (RVR1960)', text: 'Porque yo sé los pensamientos que tengo acerca de vosotros, dice Jehová,\npensamientos de paz, y no de mal, para daros el fin que esperáis.' }
];

function groupHeaderColor(label: string): string {
  const k = detectSectionKind(label);
  if (k === 'coro') return 'bg-rose-600 text-white';
  if (k === 'puente') return 'bg-amber-600 text-white';
  if (k === 'precoro') return 'bg-emerald-600 text-white';
  if (k === 'final') return 'bg-purple-600 text-white';
  return 'bg-sky-600 text-white';
}

function labelBadge(label: string): string {
  const k = detectSectionKind(label);
  if (k === 'coro') return 'bg-rose-500/20 text-rose-300 border-rose-400/40';
  if (k === 'puente') return 'bg-amber-500/20 text-amber-300 border-amber-400/40';
  if (k === 'precoro') return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
  if (k === 'final') return 'bg-purple-500/20 text-purple-300 border-purple-400/40';
  return 'bg-sky-500/20 text-sky-300 border-sky-400/40';
}

function formatTime(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60);
  const s = Math.max(0, sec) % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function normalizeWords(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

export default function App() {
  const [lightTheme, setLightTheme] = useState<boolean>(false);

  // Navegacion estilo FreeShow
  const [projectViewMode, setProjectViewMode] = useState<'items' | 'list'>('items');
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('shows');
  const [drawerSize, setDrawerSize] = useState<'collapsed' | 'normal' | 'tall'>('normal');
  const [drawerSearch, setDrawerSearch] = useState<string>('');
  const [showCategory, setShowCategory] = useState<'all' | 'chords' | 'imported'>('all');
  const [mediaCategory, setMediaCategory] = useState<'all' | 'reactive' | 'motion' | 'custom'>('all');
  const [rightTab, setRightTab] = useState<RightTab>('style');

  const [songs, setSongs] = useState<Song[]>(() => loadSavedSongs(INITIAL_SONGS));
  const [bibleSlides, setBibleSlides] = useState<Slide[]>(INITIAL_BIBLE);
  const [activeSongId, setActiveSongId] = useState<string>(() => loadSavedSongs(INITIAL_SONGS)[0]?.id || INITIAL_SONGS[0].id);
  const [deckMode, setDeckMode] = useState<DeckMode>('song');
  const [activeAnnouncementSlides, setActiveAnnouncementSlides] = useState<Slide[]>([]);
  const [activeDeckTitle, setActiveDeckTitle] = useState<string>('');
  const [activeSlideIdx, setActiveSlideIdx] = useState<number>(0);

  // Sistema de Proyectos estilo FreeShow
  const [projectsState, setProjectsState] = useState<ProjectsState>(() =>
    loadProjectsState(loadSavedSongs(INITIAL_SONGS))
  );
  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [activeProjectItemId, setActiveProjectItemId] = useState<string | null>(null);
  const [continuousFlow, setContinuousFlow] = useState<boolean>(true);
  const [dragItemId, setDragItemId] = useState<string | null>(null);
  const [dragOverProject, setDragOverProject] = useState<boolean>(false);

  // Formularios rapidos en Proyectos
  const [showNewProjectForm, setShowNewProjectForm] = useState<boolean>(false);
  const [newProjectName, setNewProjectName] = useState<string>('');
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [showNewFolderInput, setShowNewFolderInput] = useState<boolean>(false);
  const [quickAddType, setQuickAddType] = useState<'none' | 'section' | 'announcement'>('none');
  const [qaTitle, setQaTitle] = useState<string>('');
  const [qaTime, setQaTime] = useState<string>('');
  const [qaColor, setQaColor] = useState<string>('#f43f5e');
  const [qaBody, setQaBody] = useState<string>('');

  // Versiculo rapido
  const [newVerseRef, setNewVerseRef] = useState<string>('');
  const [newVerseText, setNewVerseText] = useState<string>('');

  // Capas independientes + Lock Output
  const [outputLocked, setOutputLocked] = useState<boolean>(false);
  const [isBlack, setIsBlack] = useState<boolean>(false);
  const [clearBg, setClearBg] = useState<boolean>(false);
  const [clearText, setClearText] = useState<boolean>(false);
  const [isLogo, setIsLogo] = useState<boolean>(false);

  // Pantallas fisicas detectadas y salidas ilimitadas
  const [displays, setDisplays] = useState<DetectedDisplay[]>([
    {
      id: 'disp-0',
      label: `Pantalla 1 (Principal ${window.screen.width}x${window.screen.height})`,
      left: 0,
      top: 0,
      width: window.screen.width,
      height: window.screen.height,
      isPrimary: true
    }
  ]);
  const [outputs, setOutputs] = useState<OutputConfig[]>([
    { id: 'out-1', name: 'Proyector Principal', mode: 'projector', displayId: 'window', isOpen: false },
    { id: 'out-2', name: 'Stage Display (Músicos)', mode: 'stage', displayId: 'window', isOpen: false },
    { id: 'out-3', name: 'Stream Lower-Third (OBS)', mode: 'lower-third', displayId: 'window', isOpen: false }
  ]);
  const outputWindowsRef = useRef<Record<string, Window | null>>({});

  // Fondos + Audio-Reactivo + Camara + Auto-Scrim
  const [mediaBgs, setMediaBgs] = useState<MediaBg[]>(BUILTIN_BGS);
  const [activeBgId, setActiveBgId] = useState<string>(BUILTIN_BGS[0].id);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [autoScrim, setAutoScrim] = useState<boolean>(true);
  const previewCamRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Motor Audio-Reactivo
  const [audioReactiveOn, setAudioReactiveOn] = useState<boolean>(false);
  const [audioSensitivity, setAudioSensitivity] = useState<number>(1.3);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const audioEnergyRef = useRef<{ energy: number; bass: number }>({ energy: 0.22, bass: 0.2 });
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Beat-Sync / Tap Tempo
  const [bpm, setBpm] = useState<number>(0);
  const [beatQuantize, setBeatQuantize] = useState<boolean>(false);
  const [beatPulse, setBeatPulse] = useState<boolean>(false);
  const [queuedSlideIdx, setQueuedSlideIdx] = useState<number | null>(null);
  const tapTimesRef = useRef<number[]>([]);
  const queuedSlideRef = useRef<number | null>(null);
  useEffect(() => { queuedSlideRef.current = queuedSlideIdx; }, [queuedSlideIdx]);

  // Piloto Automatico Vocal
  const [vocalFollowMode, setVocalFollowMode] = useState<VocalFollowMode>('off');
  const [vocalHeard, setVocalHeard] = useState<string>('');
  const [suggestedSlideIdx, setSuggestedSlideIdx] = useState<number | null>(null);
  const speechRecRef = useRef<any>(null);

  // Looks + Transiciones + Autoplay
  const [lookTemplate, setLookTemplate] = useState<LookTemplate>('center');
  const [transitionType, setTransitionType] = useState<TransitionType>('fade');
  const [fontSize, setFontSize] = useState<number>(46);
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>('center');
  const [uppercase, setUppercase] = useState<boolean>(false);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [autoPlaySec, setAutoPlaySec] = useState<number>(6);

  // Timers, Alertas y Mensaje privado al Stage
  const [timerSeconds, setTimerSeconds] = useState<number>(300);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [showTimerOnScreen, setShowTimerOnScreen] = useState<boolean>(false);
  const [alertText, setAlertText] = useState<string>('Bienvenidos a nuestra reunión');
  const [showAlert, setShowAlert] = useState<boolean>(false);
  const [stageMessage, setStageMessage] = useState<string>('');

  // Editor de Cancion
  const [editingSong, setEditingSong] = useState<boolean>(false);
  const [editSongId, setEditSongId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState<string>('');
  const [editArtist, setEditArtist] = useState<string>('');
  const [editKey, setEditKey] = useState<string>('C');
  const [editBody, setEditBody] = useState<string>('');

  // Sync + Remote Modal con QR Offline
  const [syncText, setSyncText] = useState<string>('Bridge listo');
  const [showRemoteModal, setShowRemoteModal] = useState<boolean>(false);
  const [remoteUrls, setRemoteUrls] = useState<string[]>(['http://127.0.0.1:9876']);
  const [selectedUrlIdx, setSelectedUrlIdx] = useState<number>(0);
  const [remoteRole, setRemoteRole] = useState<RemoteRole>('operator');
  const [remoteClients, setRemoteClients] = useState<number>(0);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string>('');

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? '' : prev)), 3600);
  }, []);

  useEffect(() => { saveSongs(songs); }, [songs]);
  useEffect(() => { saveProjectsState(projectsState); }, [projectsState]);

  const activeProject: ServiceProject = useMemo(() => {
    return (
      projectsState.projects.find((p) => p.id === projectsState.activeProjectId) ||
      projectsState.projects[0]
    );
  }, [projectsState]);

  const visibleProjects = useMemo(() => {
    if (selectedFolderId === 'all') return projectsState.projects;
    return projectsState.projects.filter((p) => p.folderId === selectedFolderId);
  }, [projectsState.projects, selectedFolderId]);

  const [linesBySong, setLinesBySong] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('sanctum_lines_per_song_v1');
      if (raw) return JSON.parse(raw);
    } catch {}
    return {};
  });

  useEffect(() => {
    try { localStorage.setItem('sanctum_lines_per_song_v1', JSON.stringify(linesBySong)); } catch {}
  }, [linesBySong]);

  const rawActiveSong = songs.find((s) => s.id === activeSongId) || songs[0];
  const linesPerSlide = rawActiveSong ? (linesBySong[rawActiveSong.id] ?? 0) : 0;
  const setLinesPerSlide = (n: number) => {
    if (!rawActiveSong) return;
    setLinesBySong((prev) => ({ ...prev, [rawActiveSong.id]: n }));
  };

  const activeSong = useMemo(() => {
    if (!rawActiveSong) return rawActiveSong;
    return { ...rawActiveSong, slides: formatSlidesByLines(rawActiveSong.slides, linesPerSlide) };
  }, [rawActiveSong, linesPerSlide]);

  const currentSlidesList = useMemo(() => {
    if (deckMode === 'bible') return bibleSlides;
    if (deckMode === 'announcement') return activeAnnouncementSlides;
    return activeSong?.slides || [];
  }, [deckMode, bibleSlides, activeAnnouncementSlides, activeSong]);

  useEffect(() => {
    if (activeSlideIdx >= currentSlidesList.length && currentSlidesList.length > 0) {
      setActiveSlideIdx(0);
    }
  }, [currentSlidesList.length, activeSlideIdx]);

  const currentSlide = currentSlidesList[activeSlideIdx] || null;
  const nextSlide = currentSlidesList[activeSlideIdx + 1] || null;
  const activeBg = mediaBgs.find((b) => b.id === activeBgId) || mediaBgs[0];

  // Filtros del Cajon Inferior (Drawer)
  const qLower = drawerSearch.trim().toLowerCase();

  const filteredSongs = useMemo(() => {
    return songs.filter((s) => {
      if (showCategory === 'chords' && !s.slides.some((sl) => Boolean(sl.chordsText))) return false;
      if (showCategory === 'imported' && !s.id.includes('song-')) return false;
      if (!qLower) return true;
      return (
        s.title.toLowerCase().includes(qLower) ||
        s.artist.toLowerCase().includes(qLower) ||
        s.slides.some((sl) => sl.text.toLowerCase().includes(qLower))
      );
    });
  }, [songs, showCategory, qLower]);

  const filteredMedia = useMemo(() => {
    return mediaBgs.filter((bg) => {
      if (mediaCategory === 'reactive' && bg.kind !== 'reactive') return false;
      if (mediaCategory === 'motion' && bg.kind !== 'motion' && bg.kind !== 'gradient') return false;
      if (mediaCategory === 'custom' && !bg.custom) return false;
      if (!qLower) return true;
      return bg.name.toLowerCase().includes(qLower);
    });
  }, [mediaBgs, mediaCategory, qLower]);

  const filteredBible = useMemo(() => {
    return bibleSlides.filter((b) => {
      if (!qLower) return true;
      return (
        (b.refText || b.label).toLowerCase().includes(qLower) ||
        b.text.toLowerCase().includes(qLower)
      );
    });
  }, [bibleSlides, qLower]);

  // Funciones del Sistema de Proyectos
  const updateActiveProjectItems = useCallback((updater: (items: ProjectItem[]) => ProjectItem[]) => {
    setProjectsState((prev) => ({
      ...prev,
      projects: prev.projects.map((p) =>
        p.id === prev.activeProjectId ? { ...p, items: updater(p.items) } : p
      )
    }));
  }, []);

  const addItemToActiveProject = useCallback(
    (item: Omit<ProjectItem, 'id'>) => {
      const full: ProjectItem = { ...item, id: pUid('pi') };
      updateActiveProjectItems((items) => [...items, full]);
      showToast(`Añadido a "${activeProject?.name}": ${item.title}`);
    },
    [updateActiveProjectItems, activeProject?.name, showToast]
  );

  const activateProjectItem = useCallback(
    (item: ProjectItem) => {
      if (outputLocked) return;
      setActiveProjectItemId(item.id);
      if (item.type === 'song') {
        const found = songs.find((s) => s.id === item.refId) || songs.find((s) => s.title.toLowerCase() === item.title.toLowerCase());
        if (found) {
          setDeckMode('song');
          setActiveSongId(found.id);
          setActiveSlideIdx(0);
          setIsBlack(false);
          setClearText(false);
          setIsLogo(false);
        }
      } else if (item.type === 'bible') {
        const bIdx = bibleSlides.findIndex((b) => b.id === item.refId || b.refText === item.title || b.label === item.title);
        if (bIdx >= 0) {
          setDeckMode('bible');
          setActiveSlideIdx(bIdx);
        } else {
          setDeckMode('announcement');
          setActiveDeckTitle(item.title);
          setActiveAnnouncementSlides([{ id: item.id, label: item.title, refText: item.title, text: item.text || item.title }]);
          setActiveSlideIdx(0);
        }
        setIsBlack(false);
        setClearText(false);
        setIsLogo(false);
      } else if (item.type === 'announcement') {
        const blocks = String(item.text || item.title)
          .split(/\r?\n\s*\r?\n/)
          .map((b) => b.trim())
          .filter(Boolean);
        setDeckMode('announcement');
        setActiveDeckTitle(item.title);
        setActiveAnnouncementSlides(
          (blocks.length ? blocks : [item.title]).map((txt, idx) => ({
            id: `${item.id}-sl-${idx}`,
            label: blocks.length > 1 ? `${item.title} (${idx + 1})` : item.title,
            text: txt
          }))
        );
        setActiveSlideIdx(0);
        setIsBlack(false);
        setClearText(false);
        setIsLogo(false);
      } else if (item.type === 'media') {
        const bg = mediaBgs.find((m) => m.id === item.refId);
        if (bg) {
          setActiveBgId(bg.id);
          setClearBg(false);
          setIsBlack(false);
        }
      }
    },
    [outputLocked, songs, bibleSlides, mediaBgs]
  );

  const stepProjectItem = useCallback(
    (delta: 1 | -1) => {
      if (!activeProject || activeProject.items.length === 0) return;
      const playable = activeProject.items.filter((i) => i.type !== 'section');
      if (playable.length === 0) return;
      const currIdx = playable.findIndex((i) => i.id === activeProjectItemId);
      const nextIdx = currIdx < 0 ? 0 : Math.max(0, Math.min(playable.length - 1, currIdx + delta));
      activateProjectItem(playable[nextIdx]);
    },
    [activeProject, activeProjectItemId, activateProjectItem]
  );

  function moveProjectItem(itemId: string, dir: -1 | 1) {
    updateActiveProjectItems((items) => {
      const idx = items.findIndex((i) => i.id === itemId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= items.length) return items;
      const copy = [...items];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  }

  function reorderProjectItems(fromId: string, toId: string) {
    if (fromId === toId) return;
    updateActiveProjectItems((items) => {
      const fromIdx = items.findIndex((i) => i.id === fromId);
      const toIdx = items.findIndex((i) => i.id === toId);
      if (fromIdx < 0 || toIdx < 0) return items;
      const copy = [...items];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy;
    });
  }

  // Drag & Drop desde el Cajon Inferior hacia el Proyecto Activo
  function handleDrawerDragStart(e: React.DragEvent, payload: Omit<ProjectItem, 'id'>) {
    e.dataTransfer.setData('application/x-sanctum-item', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  }

  function handleProjectDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragOverProject(false);
    const raw = e.dataTransfer.getData('application/x-sanctum-item');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Omit<ProjectItem, 'id'>;
        if (parsed?.title && parsed?.type) {
          addItemToActiveProject(parsed);
        }
      } catch {}
    }
  }

  function createProject() {
    const name = newProjectName.trim() || `Culto ${new Date().toLocaleDateString()}`;
    const folderId = selectedFolderId !== 'all' ? selectedFolderId : projectsState.folders[0]?.id || 'fld-domingos';
    const prj: ServiceProject = {
      id: pUid('prj'),
      folderId,
      name,
      date: new Date().toISOString().slice(0, 10),
      createdAt: Date.now(),
      items: []
    };
    setProjectsState((prev) => ({
      ...prev,
      projects: [prj, ...prev.projects],
      activeProjectId: prj.id
    }));
    setActiveProjectItemId(null);
    setNewProjectName('');
    setShowNewProjectForm(false);
    setProjectViewMode('items');
    showToast(`Proyecto creado: ${name}`);
  }

  function duplicateProject(prj: ServiceProject) {
    const copy: ServiceProject = {
      ...prj,
      id: pUid('prj'),
      name: `${prj.name} (Copia)`,
      createdAt: Date.now(),
      items: prj.items.map((it) => ({ ...it, id: pUid('pi') }))
    };
    setProjectsState((prev) => ({
      ...prev,
      projects: [copy, ...prev.projects],
      activeProjectId: copy.id
    }));
    showToast(`Duplicado: ${copy.name}`);
  }

  function deleteProjectById(id: string) {
    if (projectsState.projects.length <= 1) return;
    const remaining = projectsState.projects.filter((p) => p.id !== id);
    setProjectsState((prev) => ({
      ...prev,
      projects: remaining,
      activeProjectId: prev.activeProjectId === id ? remaining[0].id : prev.activeProjectId
    }));
    setActiveProjectItemId(null);
  }

  function createFolder() {
    const name = newFolderName.trim();
    if (!name) return;
    const f = { id: pUid('fld'), name };
    setProjectsState((prev) => ({ ...prev, folders: [...prev.folders, f] }));
    setSelectedFolderId(f.id);
    setNewFolderName('');
    setShowNewFolderInput(false);
  }

  function handleExportProject() {
    if (!activeProject) return;
    const json = exportProjectPayload(activeProject, songs);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.name.replace(/[^a-zA-Z0-9-_ ]/g, '').trim() || 'proyecto'}.project`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImportProject(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    e.target.value = '';
    const folderId = selectedFolderId !== 'all' ? selectedFolderId : projectsState.folders[0]?.id || 'fld-domingos';
    const res = importProjectJson(content, file.name, folderId, songs);
    if (!res) {
      showToast('No se pudo leer el archivo .project');
      return;
    }
    if (res.newSongs.length > 0) {
      setSongs((prev) => [...res.newSongs, ...prev]);
    }
    setProjectsState((prev) => ({
      ...prev,
      projects: [res.project, ...prev.projects],
      activeProjectId: res.project.id
    }));
    setProjectViewMode('items');
    showToast(`Proyecto importado: ${res.project.name} (${res.project.items.length} ítems)`);
  }

  function submitQuickAddItem() {
    if (!qaTitle.trim()) return;
    if (quickAddType === 'section') {
      addItemToActiveProject({
        type: 'section',
        title: qaTitle.trim(),
        time: qaTime.trim() || undefined,
        color: qaColor,
        notes: qaBody.trim() || undefined
      });
    } else if (quickAddType === 'announcement') {
      addItemToActiveProject({
        type: 'announcement',
        title: qaTitle.trim(),
        subtitle: 'Anuncio / Diapositiva',
        text: qaBody.trim() || qaTitle.trim()
      });
    }
    setQaTitle('');
    setQaTime('');
    setQaBody('');
    setQuickAddType('none');
  }

  // Mapa Espontaneo
  const sectionJumps = useMemo(() => {
    const map: Partial<Record<SectionKind, { index: number; label: string; shortcut: string }>> = {};
    const shortcuts: Record<SectionKind, string> = {
      verso: 'V', precoro: 'R', coro: 'C', puente: 'P', final: 'F', otro: ''
    };
    currentSlidesList.forEach((sl, idx) => {
      const k = detectSectionKind(sl.label);
      if (k !== 'otro' && !map[k]) map[k] = { index: idx, label: sl.label, shortcut: shortcuts[k] };
    });
    return map;
  }, [currentSlidesList]);

  const goToSlide = useCallback(
    (idx: number, immediate = false) => {
      if (outputLocked) return;
      const clamped = Math.max(0, Math.min(Math.max(0, currentSlidesList.length - 1), idx));
      if (!immediate && beatQuantize && bpm >= 40) {
        setQueuedSlideIdx(clamped);
        return;
      }
      setQueuedSlideIdx(null);
      setIsBlack(false);
      setClearText(false);
      setIsLogo(false);
      setActiveSlideIdx(clamped);
    },
    [outputLocked, currentSlidesList.length, beatQuantize, bpm]
  );

  const stepSlide = useCallback(
    (delta: 1 | -1, immediate = false) => {
      if (outputLocked) return;
      const target = activeSlideIdx + delta;
      if (target >= 0 && target < currentSlidesList.length) {
        goToSlide(target, immediate);
        return;
      }
      if (continuousFlow && activeProjectItemId && activeProject) {
        const playable = activeProject.items.filter((i) => i.type !== 'section');
        const idx = playable.findIndex((i) => i.id === activeProjectItemId);
        if (idx >= 0) {
          const nextItemIdx = idx + delta;
          if (nextItemIdx >= 0 && nextItemIdx < playable.length) {
            activateProjectItem(playable[nextItemIdx]);
          }
        }
      }
    },
    [outputLocked, activeSlideIdx, currentSlidesList.length, goToSlide, continuousFlow, activeProjectItemId, activeProject, activateProjectItem]
  );

  // Tap Tempo + Beat-Sync
  function handleTapTempo() {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2600);
    taps.push(now);
    tapTimesRef.current = taps.slice(-6);
    if (taps.length >= 2) {
      let sum = 0;
      for (let i = 1; i < taps.length; i++) sum += taps[i] - taps[i - 1];
      setBpm(Math.round(Math.max(45, Math.min(200, 60000 / (sum / (taps.length - 1))))));
    }
  }

  useEffect(() => {
    if (bpm < 40) return;
    const ms = Math.round(60000 / bpm);
    const id = setInterval(() => {
      setBeatPulse(true);
      setTimeout(() => setBeatPulse(false), Math.min(140, ms / 2));
      if (queuedSlideRef.current !== null) {
        const nextIdx = queuedSlideRef.current;
        setQueuedSlideIdx(null);
        setIsBlack(false);
        setClearText(false);
        setIsLogo(false);
        setActiveSlideIdx(nextIdx);
      }
    }, ms);
    return () => clearInterval(id);
  }, [bpm]);

  // Motor Audio-Reactivo
  async function toggleAudioReactive() {
    if (audioReactiveOn) {
      audioStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioStreamRef.current = null;
      audioCtxRef.current?.close().catch(() => {});
      audioCtxRef.current = null;
      setAudioReactiveOn(false);
      setAudioLevel(0);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      audioStreamRef.current = stream;
      audioCtxRef.current = ctx;
      setAudioReactiveOn(true);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const poll = () => {
        if (!audioStreamRef.current) return;
        analyser.getByteFrequencyData(data);
        let total = 0;
        let bassSum = 0;
        for (let i = 0; i < data.length; i++) {
          total += data[i];
          if (i < 12) bassSum += data[i];
        }
        const rawEnergy = (total / (data.length * 255)) * audioSensitivity * 2.2;
        const rawBass = (bassSum / (12 * 255)) * audioSensitivity * 2.0;
        audioEnergyRef.current = {
          energy: Math.min(1.6, 0.14 + rawEnergy),
          bass: Math.min(1.6, 0.14 + rawBass)
        };
        setAudioLevel(Math.min(100, Math.round(rawEnergy * 90)));
        requestAnimationFrame(poll);
      };
      requestAnimationFrame(poll);
    } catch {
      alert('No se pudo abrir el micrófono/línea de audio. Verifica los permisos en Windows.');
    }
  }

  useEffect(() => {
    let raf = 0;
    let t = 0;
    const renderLoop = () => {
      raf = requestAnimationFrame(renderLoop);
      t += 0.016;
      const e = audioReactiveOn ? audioEnergyRef.current.energy : 0.25 + Math.sin(t * 0.9) * 0.08;
      const b = audioReactiveOn ? audioEnergyRef.current.bass : 0.22 + Math.cos(t * 0.7) * 0.08;

      if (activeBg.kind === 'reactive' && activeBg.preset && !isBlack && !clearBg) {
        const cv = previewCanvasRef.current;
        if (cv) {
          const ctx = cv.getContext('2d');
          if (ctx) drawReactiveFrame(ctx, cv.width, cv.height, activeBg.preset, t, e, b);
        }
      }

      outputs.forEach((out) => {
        const win = outputWindowsRef.current[out.id] as any;
        if (win && !win.closed && win.__sanctumReactive) {
          win.__sanctumReactive.active = !isBlack && !clearBg && activeBg.kind === 'reactive';
          win.__sanctumReactive.preset = activeBg.preset || 'rx-nebula';
          win.__sanctumReactive.energy = e;
          win.__sanctumReactive.bass = b;
        }
      });
    };
    raf = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(raf);
  }, [activeBg, isBlack, clearBg, audioReactiveOn, outputs]);

  // Piloto Vocal
  useEffect(() => {
    if (vocalFollowMode === 'off') {
      try { speechRecRef.current?.stop(); } catch {}
      speechRecRef.current = null;
      setSuggestedSlideIdx(null);
      setVocalHeard('');
      return;
    }
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVocalHeard('Motor de voz no disponible');
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'es-ES';
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (ev: any) => {
      const last = ev.results[ev.results.length - 1];
      const transcript = String(last?.[0]?.transcript || '').trim();
      if (!transcript) return;
      setVocalHeard(transcript.slice(-64));
      const spoken = normalizeWords(transcript).slice(-6);
      if (spoken.length < 2) return;
      let bestIdx = -1;
      let bestScore = 0;
      currentSlidesList.forEach((sl, idx) => {
        const words = normalizeWords(sl.text);
        if (!words.length) return;
        const score = spoken.filter((w) => words.includes(w)).length / Math.max(2, spoken.length);
        if (score > bestScore) { bestScore = score; bestIdx = idx; }
      });
      if (bestIdx >= 0 && bestScore >= 0.5 && bestIdx !== activeSlideIdx) {
        setSuggestedSlideIdx(bestIdx);
        if (vocalFollowMode === 'auto' && !outputLocked) goToSlide(bestIdx);
      }
    };
    rec.onerror = () => {};
    rec.onend = () => { if (vocalFollowMode !== 'off') { try { rec.start(); } catch {} } };
    try { rec.start(); } catch {}
    speechRecRef.current = rec;
    return () => { try { rec.stop(); } catch {} };
  }, [vocalFollowMode, currentSlidesList, activeSlideIdx, outputLocked, goToSlide]);

  // Detectar pantallas
  const detectDisplays = useCallback(async () => {
    const ipc = (window as any)?.electron?.ipcRenderer;
    if (ipc?.invoke) {
      try {
        const list = await ipc.invoke('sanctum-get-displays');
        if (Array.isArray(list) && list.length > 0) { setDisplays(list); return; }
      } catch {}
    }
    setDisplays([{
      id: 'disp-0',
      label: `Pantalla 1 (Principal ${window.screen.width}x${window.screen.height})`,
      left: 0, top: 0, width: window.screen.width, height: window.screen.height, isPrimary: true
    }]);
  }, []);

  useEffect(() => { detectDisplays(); }, [detectDisplays]);

  // Remote IPC
  const refreshRemoteInfo = useCallback(() => {
    const ipc = (window as any)?.electron?.ipcRenderer;
    if (!ipc?.invoke) return;
    ipc.invoke('sanctum-remote-info').then((info: any) => {
      if (info?.urls?.length) setRemoteUrls(info.urls);
      if (typeof info?.clients === 'number') setRemoteClients(info.clients);
    }).catch(() => {});
  }, []);

  const remoteCmdRef = useRef<(cmd: { action: string; value?: any }) => void>(() => {});
  remoteCmdRef.current = (cmd) => {
    if (!cmd?.action) return;
    if (cmd.action === 'next') stepSlide(1, true);
    else if (cmd.action === 'prev') stepSlide(-1, true);
    else if (cmd.action === 'goto') goToSlide(Number(cmd.value) || 0, true);
    else if (cmd.action === 'selectSong') {
      const s = songs.find((x) => x.id === String(cmd.value));
      if (s) {
        setDeckMode('song');
        setActiveSongId(s.id);
        setActiveSlideIdx(0);
        setActiveProjectItemId(null);
        setIsBlack(false); setClearText(false); setIsLogo(false);
      }
    } else if (cmd.action === 'selectProject') {
      const exists = projectsState.projects.some((p) => p.id === String(cmd.value));
      if (exists) {
        setProjectsState((prev) => ({ ...prev, activeProjectId: String(cmd.value) }));
        setActiveProjectItemId(null);
      }
    } else if (cmd.action === 'selectProjectItem') {
      const item = activeProject?.items.find((it) => it.id === String(cmd.value));
      if (item) activateProjectItem(item);
    } else if (cmd.action === 'nextItem') {
      stepProjectItem(1);
    } else if (cmd.action === 'prevItem') {
      stepProjectItem(-1);
    } else if (cmd.action === 'addSongToProject') {
      const s = songs.find((x) => x.id === String(cmd.value));
      if (s) {
        addItemToActiveProject({
          type: 'song',
          title: s.title,
          subtitle: `${s.artist} · Tono ${s.key}`,
          refId: s.id
        });
      }
    } else if (cmd.action === 'clearText') setClearText((v) => !v);
    else if (cmd.action === 'clearBg') setClearBg((v) => !v);
    else if (cmd.action === 'black') setIsBlack((v) => !v);
    else if (cmd.action === 'logo') setIsLogo((v) => !v);
    else if (cmd.action === 'stageMessage') setStageMessage(String(cmd.value || ''));
  };

  useEffect(() => {
    refreshRemoteInfo();
    const ipc = (window as any)?.electron?.ipcRenderer;
    if (!ipc) return;
    const onClients = (_ev: any, count: number) => setRemoteClients(count);
    const onCmd = (_ev: any, cmd: { action: string; value?: any }) => remoteCmdRef.current(cmd);
    ipc.on?.('sanctum-remote-clients', onClients);
    ipc.on?.('sanctum-remote-cmd', onCmd);
    return () => {
      ipc.removeListener?.('sanctum-remote-clients', onClients);
      ipc.removeListener?.('sanctum-remote-cmd', onCmd);
    };
  }, [refreshRemoteInfo]);

  // Enviar estado completo (incluyendo Proyectos) a todos los celulares Remote
  useEffect(() => {
    const ipc = (window as any)?.electron?.ipcRenderer;
    if (!ipc?.send) return;
    const rawText = isBlack || clearText ? '' : isLogo ? 'BIENVENIDOS' : currentSlide?.text || '';
    const rawChords = isBlack || clearText || isLogo ? '' : currentSlide?.chordsText || currentSlide?.text || '';
    const folderNameById = new Map(projectsState.folders.map((f) => [f.id, f.name]));
    const deckTitle =
      deckMode === 'bible'
        ? currentSlide?.refText || 'Biblia'
        : deckMode === 'announcement'
        ? activeDeckTitle || 'Anuncio'
        : activeSong?.title || '';

    ipc.send('sanctum-remote-state', {
      songTitle: deckTitle,
      songKey: deckMode === 'song' ? activeSong?.key || 'C' : 'C',
      slideLabel: currentSlide?.label || '',
      liveText: uppercase ? rawText.toUpperCase() : rawText,
      liveChordsText: rawChords,
      nextText: nextSlide ? nextSlide.text : 'Fin',
      nextChordsText: nextSlide ? nextSlide.chordsText || nextSlide.text : 'Fin',
      timerText: showTimerOnScreen || timerRunning ? formatTime(timerSeconds) : '',
      stageMessage,
      bpm,
      isBlack,
      clearText,
      clearBg,
      isLogo,
      activeSongId,
      activeSlideIdx,
      activeProjectId: activeProject?.id || '',
      activeProjectItemId: activeProjectItemId || '',
      projects: projectsState.projects.map((p) => ({
        id: p.id,
        name: p.name,
        folderName: folderNameById.get(p.folderId) || '',
        count: p.items.length
      })),
      projectItems: (activeProject?.items || []).map((it) => ({
        id: it.id,
        type: it.type,
        title: it.title,
        subtitle: it.subtitle || '',
        time: it.time || '',
        color: it.color || '#f43f5e',
        notes: it.notes || ''
      })),
      songs: songs.map((s) => ({ id: s.id, title: s.title, artist: s.artist, key: s.key })),
      slides: currentSlidesList.map((sl) => ({
        label: sl.label,
        text: sl.text,
        kind: detectSectionKind(sl.label || '')
      }))
    });
  }, [
    activeSong, currentSlide, nextSlide, isBlack, clearText, clearBg, isLogo,
    activeSongId, activeSlideIdx, songs, currentSlidesList, deckMode, activeDeckTitle,
    uppercase, timerSeconds, timerRunning, showTimerOnScreen, stageMessage, bpm,
    projectsState, activeProject, activeProjectItemId
  ]);

  // Autoplay y Temporizador
  useEffect(() => {
    if (!autoPlay || currentSlidesList.length <= 1) return;
    const id = setInterval(() => {
      if (!outputLocked) setActiveSlideIdx((i) => (i + 1) % currentSlidesList.length);
    }, Math.max(2, autoPlaySec) * 1000);
    return () => clearInterval(id);
  }, [autoPlay, autoPlaySec, currentSlidesList.length, outputLocked]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSeconds((s) => {
        if (s <= 1) { setTimerRunning(false); return 0; }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Sincronizacion con Sanctum Director
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('sanctum-sync');
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'SONG_SYNC' && ev.data.songTitle) {
          setSyncText(`Director: ${ev.data.songTitle} (${ev.data.key || 'C'})`);
          const found = songs.find((s) =>
            s.title.toLowerCase().includes(String(ev.data.songTitle).toLowerCase())
          );
          if (found && !outputLocked) {
            setDeckMode('song');
            setActiveSongId(found.id);
            setActiveSlideIdx(0);
          }
        }
      };
    } catch {}
    return () => { try { ch?.close(); } catch {} };
  }, [songs, outputLocked]);

  function identifyDisplay(disp: DetectedDisplay, index: number) {
    const win = window.open('', `SanctumIdentify_${disp.id}`, `left=${disp.left + 80},top=${disp.top + 80},width=460,height=280`);
    if (!win) return;
    win.document.title = `Identificar Pantalla ${index + 1}`;
    win.document.body.style.cssText = 'margin:0;background:#0f172a;color:#fff;font-family:system-ui,sans-serif;';
    win.document.body.innerHTML = `<div style="height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;border:6px solid #f43f5e;box-sizing:border-box;"><div style="font-size:84px;font-weight:900;color:#fb7185;line-height:1;">${index + 1}</div><div style="font-size:16px;font-weight:700;margin-top:8px;">${disp.label}</div></div>`;
    setTimeout(() => { try { win.close(); } catch {} }, 3000);
  }

  function toggleOutputWindow(out: OutputConfig) {
    const existing = outputWindowsRef.current[out.id];
    if (existing && !existing.closed) {
      existing.close();
      outputWindowsRef.current[out.id] = null;
      setOutputs((prev) => prev.map((o) => (o.id === out.id ? { ...o, isOpen: false } : o)));
      return;
    }

    const targetDisp = displays.find((d) => d.id === out.displayId);
    const features = targetDisp
      ? `left=${targetDisp.left},top=${targetDisp.top},width=${targetDisp.width},height=${targetDisp.height}`
      : out.mode === 'lower-third'
      ? 'width=1280,height=320'
      : 'width=1280,height=720';

    const win = window.open('', `SanctumOut_${out.id}`, features);
    if (!win) return;
    outputWindowsRef.current[out.id] = win;
    win.document.title = `Sanctum Lyrics - ${out.name}`;

    if (out.mode === 'stage') {
      win.document.body.style.cssText = 'margin:0;background:#05070c;color:#fff;font-family:system-ui,-apple-system,sans-serif;cursor:pointer;';
      win.document.body.innerHTML = `
        <div style="height:100vh;display:flex;flex-direction:column;justify-content:space-between;padding:28px;box-sizing:border-box;">
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:12px;">
            <div style="display:flex;align-items:center;gap:12px;">
              <span id="stage-beat" style="width:14px;height:14px;border-radius:50%;background:#334155;display:inline-block;"></span>
              <div id="stage-meta" style="font-size:20px;color:#38bdf8;font-weight:800;">${out.name}</div>
            </div>
            <div style="display:flex;gap:24px;font-family:monospace;font-size:28px;font-weight:800;">
              <span id="stage-timer" style="color:#fbbf24;">${formatTime(timerSeconds)}</span>
              <span id="stage-clock" style="color:#94a3b8;">--:--</span>
            </div>
          </div>
          <div id="stage-director" style="display:none;background:#d97706;color:#fff;padding:12px 20px;border-radius:12px;font-size:24px;font-weight:900;text-align:center;margin-top:14px;"></div>
          <div style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:24px;padding:16px 0;">
            <div>
              <div style="font-size:13px;color:#34d399;text-transform:uppercase;letter-spacing:2px;margin-bottom:8px;">EN VIVO (Doble clic = Pantalla Completa)</div>
              <div id="stage-current" style="font-size:44px;font-weight:800;line-height:1.3;white-space:pre-line;"></div>
            </div>
            <div style="border-top:1px solid #1e293b;padding-top:16px;">
              <div style="font-size:13px;color:#94a3b8;text-transform:uppercase;letter-spacing:2px;margin-bottom:6px;">SIGUIENTE</div>
              <div id="stage-next" style="font-size:26px;color:#94a3b8;line-height:1.3;white-space:pre-line;"></div>
            </div>
          </div>
        </div>
      `;
      win.document.ondblclick = () => {
        if (win.document.fullscreenElement) win.document.exitFullscreen().catch(() => {});
        else win.document.documentElement.requestFullscreen().catch(() => {});
      };
    } else if (out.mode === 'lower-third') {
      win.document.body.style.cssText = 'margin:0;background:#00ff00;font-family:system-ui,-apple-system,sans-serif;';
      win.document.body.innerHTML = `
        <div style="width:100vw;height:100vh;display:flex;align-items:flex-end;justify-content:center;padding:24px;box-sizing:border-box;">
          <div id="lt-box" style="background:rgba(10,14,24,0.88);border-left:5px solid #f43f5e;padding:14px 28px;border-radius:10px;max-width:85vw;transition:opacity 0.25s ease;">
            <div id="lt-text" style="color:#ffffff;font-size:32px;font-weight:800;text-align:center;white-space:pre-line;line-height:1.25;"></div>
          </div>
        </div>
      `;
    } else {
      win.document.head.innerHTML = `
        <style>
          @keyframes sanctumMove { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
          .sanctum-motion { animation: sanctumMove 16s ease infinite; }
        </style>
      `;
      win.document.body.style.cssText = 'margin:0;overflow:hidden;background:#000;cursor:none;';
      win.document.body.innerHTML = `
        <div id="proj-bg" class="sanctum-motion" style="position:relative;width:100vw;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:5vw;box-sizing:border-box;background:${activeBg.value};background-size:300% 300%;font-family:system-ui,-apple-system,sans-serif;">
          <canvas id="proj-reactive" style="display:none;position:absolute;inset:0;width:100%;height:100%;z-index:0;"></canvas>
          <video id="proj-video" autoplay loop muted playsinline style="display:none;position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;"></video>
          <div id="proj-scrim" style="position:absolute;inset:0;z-index:1;pointer-events:none;background:radial-gradient(ellipse at center, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.18) 65%, rgba(0,0,0,0.55) 100%);transition:opacity 0.3s ease;"></div>
          <div id="proj-timer" style="display:none;position:absolute;top:24px;right:32px;z-index:3;color:#fff;font-size:34px;font-weight:800;font-family:monospace;background:rgba(0,0,0,0.6);padding:6px 16px;border-radius:10px;">05:00</div>
          <div id="proj-box" style="position:relative;z-index:2;max-width:90vw;transition:all 0.25s ease;">
            <div id="proj-text" style="color:#ffffff;font-weight:800;line-height:1.25;white-space:pre-line;text-shadow:0 4px 26px rgba(0,0,0,0.95), 0 1px 4px rgba(0,0,0,0.9);font-size:${fontSize}px;text-align:${textAlign};transition:opacity 0.25s ease, transform 0.25s ease;"></div>
            <div id="proj-ref" style="display:none;margin-top:16px;color:#fcd34d;font-size:24px;font-weight:700;text-align:center;"></div>
          </div>
          <div id="proj-alert" style="display:none;position:absolute;bottom:0;left:0;right:0;z-index:4;background:rgba(15,23,42,0.92);color:#fff;padding:14px 28px;font-size:24px;font-weight:700;text-align:center;border-top:2px solid #f43f5e;"></div>
        </div>
      `;
      const scriptEl = win.document.createElement('script');
      scriptEl.textContent = createProjectorReactiveScript();
      win.document.body.appendChild(scriptEl);
      win.document.ondblclick = () => {
        if (win.document.fullscreenElement) win.document.exitFullscreen().catch(() => {});
        else win.document.documentElement.requestFullscreen().catch(() => {});
      };
    }

    win.onbeforeunload = () => {
      outputWindowsRef.current[out.id] = null;
      setOutputs((prev) => prev.map((o) => (o.id === out.id ? { ...o, isOpen: false } : o)));
    };
    setOutputs((prev) => prev.map((o) => (o.id === out.id ? { ...o, isOpen: true } : o)));
  }

  function addUnlimitedOutput() {
    const num = outputs.length + 1;
    setOutputs((prev) => [
      ...prev,
      { id: 'out-' + Date.now() + '-' + num, name: `Pantalla Extra ${num}`, mode: 'projector', displayId: 'window', isOpen: false }
    ]);
  }

  // Actualizar todas las salidas abiertas
  useEffect(() => {
    if (outputLocked) return;
    const rawText = isBlack || clearText ? '' : isLogo ? 'BIENVENIDOS' : currentSlide?.text || '';
    const liveText = uppercase ? rawText.toUpperCase() : rawText;
    const refText = isBlack || clearText || isLogo ? '' : currentSlide?.refText || '';

    try {
      const ch = new BroadcastChannel('sanctum-sync');
      ch.postMessage({
        type: 'LYRICS_SYNC',
        songTitle: deckMode === 'bible' ? refText : activeSong?.title || '',
        slideLabel: currentSlide?.label || '',
        text: liveText,
        isBlack,
        isClearText: clearText,
        isLogo
      });
      ch.close();
    } catch {}

    outputs.forEach((out) => {
      const win = outputWindowsRef.current[out.id];
      if (!win || win.closed) return;

      if (out.mode === 'stage') {
        const sCurr = win.document.getElementById('stage-current');
        const sNext = win.document.getElementById('stage-next');
        const sTimer = win.document.getElementById('stage-timer');
        const sClock = win.document.getElementById('stage-clock');
        const sMeta = win.document.getElementById('stage-meta');
        const sDir = win.document.getElementById('stage-director');
        const sBeat = win.document.getElementById('stage-beat');
        if (sMeta) sMeta.textContent = `${out.name} · ${activeSong?.title || ''} (${activeSong?.key || 'C'})`;
        if (sCurr) sCurr.textContent = currentSlide?.chordsText && !isBlack && !clearText ? currentSlide.chordsText : (liveText || '(Pantalla limpia)');
        if (sNext) sNext.textContent = nextSlide ? (nextSlide.chordsText || nextSlide.text) : 'Fin de la sección';
        if (sTimer) sTimer.textContent = formatTime(timerSeconds);
        if (sClock) sClock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        if (sDir) {
          sDir.textContent = `DIRECTOR: ${stageMessage}`;
          sDir.style.display = stageMessage ? 'block' : 'none';
        }
        if (sBeat) sBeat.style.background = beatPulse ? '#34d399' : '#334155';
      } else if (out.mode === 'lower-third') {
        const ltBox = win.document.getElementById('lt-box');
        const ltText = win.document.getElementById('lt-text');
        if (ltBox && ltText) {
          ltText.textContent = liveText;
          ltBox.style.opacity = liveText ? '1' : '0';
        }
      } else {
        const bgEl = win.document.getElementById('proj-bg');
        const vidEl = win.document.getElementById('proj-video') as HTMLVideoElement | null;
        const scrimEl = win.document.getElementById('proj-scrim');
        const boxEl = win.document.getElementById('proj-box');
        const txtEl = win.document.getElementById('proj-text');
        const refEl = win.document.getElementById('proj-ref');
        const timerEl = win.document.getElementById('proj-timer');
        const alertEl = win.document.getElementById('proj-alert');

        if (bgEl) {
          if (isBlack || clearBg) {
            bgEl.style.background = '#000000';
            bgEl.className = '';
          } else if (activeBg.kind === 'image') {
            bgEl.style.background = `url(${activeBg.value}) center/cover no-repeat`;
            bgEl.className = '';
          } else if (activeBg.kind === 'motion') {
            bgEl.style.background = activeBg.value;
            bgEl.style.backgroundSize = '300% 300%';
            bgEl.className = 'sanctum-motion';
          } else {
            bgEl.style.background = activeBg.value;
            bgEl.className = '';
          }
          bgEl.style.justifyContent = lookTemplate === 'lower-third' ? 'flex-end' : 'center';
        }

        if (scrimEl) scrimEl.style.opacity = autoScrim && !isBlack && liveText ? '1' : '0';

        if (vidEl) {
          if (!isBlack && !clearBg && activeBg.kind === 'video') {
            if (vidEl.src !== activeBg.value) vidEl.src = activeBg.value;
            vidEl.style.display = 'block';
            vidEl.play().catch(() => {});
          } else if (!isBlack && !clearBg && cameraActive && camStreamRef.current) {
            if (vidEl.srcObject !== camStreamRef.current) vidEl.srcObject = camStreamRef.current;
            vidEl.style.display = 'block';
            vidEl.play().catch(() => {});
          } else {
            vidEl.style.display = 'none';
            vidEl.pause();
          }
        }

        if (boxEl) {
          boxEl.style.background =
            lookTemplate === 'box' || lookTemplate === 'lower-third'
              ? 'rgba(10, 14, 24, 0.76)'
              : lookTemplate === 'contrast'
              ? '#000000'
              : 'transparent';
          boxEl.style.padding = lookTemplate === 'center' ? '0' : '22px 36px';
          boxEl.style.borderRadius = lookTemplate === 'center' ? '0' : '16px';
          boxEl.style.marginBottom = lookTemplate === 'lower-third' ? '5vh' : '0';
        }

        if (txtEl) {
          const textForMode = out.mode === 'lobby' ? (isLogo ? 'BIENVENIDOS' : '') : liveText;
          if (transitionType === 'fade') txtEl.style.opacity = '0.2';
          if (transitionType === 'zoom') txtEl.style.transform = 'scale(0.95)';
          txtEl.textContent = textForMode;
          txtEl.style.fontSize = `${fontSize}px`;
          txtEl.style.textAlign = textAlign;
          setTimeout(() => { txtEl.style.opacity = '1'; txtEl.style.transform = 'scale(1)'; }, 40);
        }
        if (refEl) {
          refEl.textContent = out.mode === 'lobby' ? '' : refText;
          refEl.style.display = refText && out.mode !== 'lobby' ? 'block' : 'none';
        }
        if (timerEl) {
          timerEl.textContent = formatTime(timerSeconds);
          timerEl.style.display = showTimerOnScreen && !isBlack ? 'block' : 'none';
        }
        if (alertEl) {
          alertEl.textContent = alertText;
          alertEl.style.display = showAlert && !isBlack ? 'block' : 'none';
        }
      }
    });
  }, [
    outputs, outputLocked, activeSong, currentSlide, nextSlide, deckMode, isBlack,
    clearBg, clearText, isLogo, activeBg, lookTemplate, transitionType, fontSize,
    textAlign, uppercase, timerSeconds, showTimerOnScreen, alertText, showAlert,
    autoScrim, cameraActive, stageMessage, beatPulse
  ]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('sanctum-lyrics-live', {
        detail: {
          songTitle: (activeSong as any)?.title || '',
          slideLabel: (currentSlide as any)?.label || '',
          text: isBlack || clearText || isLogo ? '' : ((currentSlide as any)?.text || ''),
          nextText: (nextSlide as any)?.text || '',
          isBlack,
          clearText,
          screensOpen: outputs.filter((o) => o.isOpen).length,
          totalScreens: outputs.length
        }
      })
    );
  }, [activeSong, currentSlide, nextSlide, isBlack, clearText, isLogo, outputs]);

  // Atajos de teclado
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (editingSong || showRemoteModal) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        stepSlide(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepSlide(-1);
      } else if (e.key === 'PageDown') {
        e.preventDefault();
        stepProjectItem(1);
      } else if (e.key === 'PageUp') {
        e.preventDefault();
        stepProjectItem(-1);
      } else if (k === 'b') {
        setIsBlack((v) => !v);
      } else if (k === 'x') {
        setClearText((v) => !v);
      } else if (k === 't') {
        handleTapTempo();
      } else if (k === 'v' && sectionJumps.verso) {
        goToSlide(sectionJumps.verso.index);
      } else if (k === 'r' && sectionJumps.precoro) {
        goToSlide(sectionJumps.precoro.index);
      } else if (k === 'c' && sectionJumps.coro) {
        goToSlide(sectionJumps.coro.index);
      } else if (k === 'p' && sectionJumps.puente) {
        goToSlide(sectionJumps.puente.index);
      } else if (k === 'f' && sectionJumps.final) {
        goToSlide(sectionJumps.final.index);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingSong, showRemoteModal, stepSlide, stepProjectItem, goToSlide, sectionJumps]);

  async function toggleCameraBg() {
    if (cameraActive) {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
      setCameraActive(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      camStreamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (previewCamRef.current) {
          previewCamRef.current.srcObject = stream;
          previewCamRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      alert('No se pudo acceder a la cámara. Verifica permisos en Windows.');
    }
  }

  function runMacro(type: 'preservice' | 'worship' | 'sermon' | 'clearAll') {
    if (type === 'preservice') {
      setIsBlack(false); setClearBg(false); setClearText(false); setIsLogo(true);
      setActiveBgId('rx-nebula'); setShowTimerOnScreen(true); setTimerRunning(true); setShowAlert(true);
    } else if (type === 'worship') {
      setDeckMode('song'); setIsBlack(false); setClearBg(false); setClearText(false); setIsLogo(false);
      setShowTimerOnScreen(false); setShowAlert(false); setLookTemplate('center'); setActiveBgId('rx-aurora');
    } else if (type === 'sermon') {
      setDeckMode('bible'); setIsBlack(false); setClearBg(false); setClearText(false); setIsLogo(false);
      setShowTimerOnScreen(false); setLookTemplate('box'); setActiveBgId('g1');
    } else {
      setIsBlack(true); setClearText(true); setShowTimerOnScreen(false); setShowAlert(false); setAutoPlay(false);
    }
  }

  async function handleImportSongs(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || !files.length) return;
    const imported = await parseSongFiles(files);
    e.target.value = '';
    if (imported.length === 0) {
      showToast('No se encontraron letras válidas en los archivos.');
      return;
    }
    setSongs((prev) => [...imported, ...prev]);
    setDeckMode('song');
    setActiveSongId(imported[0].id);
    setActiveSlideIdx(0);
    const totalSlides = imported.reduce((acc, s) => acc + s.slides.length, 0);
    showToast(`Importadas ${imported.length} canción(es) (${totalSlides} diapositivas).`);
  }

  function handleExportLibrary() {
    const blob = new Blob([JSON.stringify(songs, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sanctum-lyrics-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleUploadMedia(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || !files.length) return;
    const added: MediaBg[] = Array.from(files).map((file) => ({
      id: 'usr-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 22),
      kind: file.type.startsWith('video/') ? 'video' : 'image',
      value: URL.createObjectURL(file),
      custom: true
    }));
    setMediaBgs((prev) => [...added, ...prev]);
    setActiveBgId(added[0].id);
    e.target.value = '';
  }

  function openSongEditor(song?: Song) {
    if (song) {
      setEditSongId(song.id);
      setEditTitle(song.title);
      setEditArtist(song.artist);
      setEditKey(song.key || 'C');
      setEditBody(song.slides.map((sl) => `[${sl.label || 'Verso'}]\n${sl.chordsText || sl.text}`).join('\n\n'));
    } else {
      setEditSongId(null);
      setEditTitle('');
      setEditArtist('');
      setEditKey('G');
      setEditBody('[Verso 1]\n[G]Escribe aquí la primera estrofa\n\n[Coro]\n[C]Escribe aquí el coro');
    }
    setEditingSong(true);
  }

  function saveEditedSong() {
    const title = editTitle.trim() || 'Nueva Canción';
    const blocks = editBody.split(/\r?\n\s*\r?\n/).map((b) => b.trim()).filter(Boolean);
    const slides: Slide[] = blocks.map((b, idx) => {
      const lines = b.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      let label = `Parte ${idx + 1}`;
      let bodyLines = lines;
      if (lines[0]?.startsWith('[') && lines[0]?.endsWith(']') && lines.length > 1) {
        label = lines[0].slice(1, -1).trim();
        bodyLines = lines.slice(1);
      }
      const raw = bodyLines.join('\n');
      return { id: `ed-${Date.now()}-${idx}`, label, text: stripChords(raw), chordsText: raw.includes('[') ? raw : undefined };
    }).filter((s) => Boolean(s.text));

    if (!slides.length) return;
    const saved: Song = {
      id: editSongId || `song-${Date.now()}`,
      title, artist: editArtist.trim() || 'Sanctum', key: editKey.trim() || 'C', slides
    };
    setSongs((prev) => (editSongId ? prev.map((s) => (s.id === editSongId ? saved : s)) : [saved, ...prev]));
    setDeckMode('song');
    setActiveSongId(saved.id);
    setActiveSlideIdx(0);
    setEditingSong(false);
  }

  function deleteSong(id: string) {
    if (songs.length <= 1) return;
    const remaining = songs.filter((s) => s.id !== id);
    setSongs(remaining);
    if (activeSongId === id) { setActiveSongId(remaining[0].id); setActiveSlideIdx(0); }
  }

  function addQuickVerse() {
    if (!newVerseRef.trim() || !newVerseText.trim()) return;
    const v: Slide = { id: `bv-${Date.now()}`, label: newVerseRef.trim(), refText: newVerseRef.trim(), text: newVerseText.trim() };
    setBibleSlides((prev) => [v, ...prev]);
    setDeckMode('bible');
    setActiveSlideIdx(0);
    setNewVerseRef('');
    setNewVerseText('');
  }

  const activeBaseUrl = remoteUrls[selectedUrlIdx] || remoteUrls[0] || 'http://127.0.0.1:9876';
  const activeRemoteUrl = remoteRole === 'operator' ? activeBaseUrl : `${activeBaseUrl}/?role=${remoteRole}`;
  const qrSvgMarkup = useMemo(() => generateQrSvg(activeRemoteUrl, 212), [activeRemoteUrl]);

  const livePreviewRaw = isBlack || clearText ? '' : isLogo ? 'BIENVENIDOS' : currentSlide?.text || '';
  const livePreviewText = uppercase ? livePreviewRaw.toUpperCase() : livePreviewRaw;

  // Paleta FreeShow Dark / Light
  const shellCls = lightTheme ? 'bg-slate-100 text-slate-900' : 'bg-[#171923] text-slate-100';
  const panelCls = lightTheme ? 'bg-white border-slate-200' : 'bg-[#1e212d] border-white/10';
  const subCls = lightTheme ? 'bg-slate-50 border-slate-200' : 'bg-[#262a38] border-white/10';
  const headerBarCls = lightTheme ? 'bg-slate-200/80 border-slate-300' : 'bg-[#13151e] border-white/10';

  const headerTitle =
    deckMode === 'bible'
      ? currentSlide?.refText || 'Escrituras'
      : deckMode === 'announcement'
      ? activeDeckTitle || 'Anuncio'
      : activeSong?.title || 'Sin canción';

  const drawerHeightCls =
    drawerSize === 'collapsed' ? 'h-10' : drawerSize === 'tall' ? 'h-[43vh]' : 'h-[31vh] min-h-[215px]';

  return (
    <div className={`h-screen w-screen flex flex-col overflow-hidden select-none ${shellCls}`}>
      {/* TOP BAR ESTILO FREESHOW */}
      <header className={`px-3 py-1.5 border-b flex items-center justify-between gap-2 shrink-0 ${headerBarCls}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-indigo-600 flex items-center justify-center shadow">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-black text-sm tracking-tight">Sanctum Lyrics</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">Studio</span>
            <span className="text-[11px] opacity-55 hidden xl:inline-flex items-center gap-1 ml-1">
              <Radio className="w-3 h-3 text-emerald-400" /> {syncText}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            onClick={toggleAudioReactive}
            className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 border transition ${
              audioReactiveOn ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300' : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{audioReactiveOn ? `Audio ${audioLevel}%` : 'Audio-Reactivo'}</span>
          </button>

          <div className="flex items-center rounded-md border border-white/10 bg-white/5 overflow-hidden">
            <button onClick={handleTapTempo} className="px-2 py-1 text-[11px] font-bold flex items-center gap-1.5 hover:bg-white/10">
              <span className={`w-2 h-2 rounded-full ${beatPulse ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-slate-500'}`} />
              {bpm > 0 ? `${bpm} BPM` : 'Tap BPM'}
            </button>
            {bpm > 0 && (
              <button
                onClick={() => setBeatQuantize((v) => !v)}
                className={`px-2 py-1 text-[10px] font-bold border-l border-white/10 ${beatQuantize ? 'bg-rose-600 text-white' : 'hover:bg-white/10 opacity-75'}`}
              >
                Sync
              </button>
            )}
          </div>

          <button
            onClick={() => setVocalFollowMode((m) => (m === 'off' ? 'assist' : m === 'assist' ? 'auto' : 'off'))}
            className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 border ${
              vocalFollowMode === 'auto'
                ? 'bg-amber-500/25 border-amber-400 text-amber-300'
                : vocalFollowMode === 'assist'
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-white/5 border-white/10 hover:bg-white/10'
            }`}
          >
            {vocalFollowMode === 'off' ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{vocalFollowMode === 'off' ? 'Voz: Off' : vocalFollowMode === 'assist' ? 'Voz: Asist' : 'Voz: Auto'}</span>
          </button>

          <button
            onClick={() => { refreshRemoteInfo(); setShowRemoteModal(true); }}
            className="px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white shadow"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Remote QR</span>
            {remoteClients > 0 && (
              <span className="px-1.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black">{remoteClients}</span>
            )}
          </button>

          <img src="./logo.svg" alt="Sanctum Lyrics" className="w-6 h-6 rounded-md shadow-sm" />
          <button
            onClick={() => toggleOutputWindow(outputs[0])}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${
              outputs[0]?.isOpen ? 'bg-emerald-600 text-white' : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{outputs[0]?.isOpen ? 'Proyector ON' : 'Proyector'}</span>
          </button>

          <button
            onClick={() => setOutputLocked((v) => !v)}
            className={`p-1 rounded-md border ${outputLocked ? 'bg-amber-500 text-black border-amber-400' : 'bg-white/5 border-white/10'}`}
            title={outputLocked ? 'Salida congelada' : 'Bloquear salida'}
          >
            {outputLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button onClick={() => setLightTheme((v) => !v)} className="p-1 rounded-md bg-white/5 border border-white/10 hover:bg-white/10">
            {lightTheme ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {toastMsg && (
        <div className="px-4 py-1 bg-emerald-600 text-white text-xs font-bold flex items-center justify-between shrink-0">
          <span>{toastMsg}</span>
          <button onClick={() => setToastMsg('')}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* AREA SUPERIOR: 3 COLUMNAS ESTILO FREESHOW */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* 1) IZQUIERDA: PANEL DE PROYECTOS (SIEMPRE VISIBLE) */}
        <aside
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/x-sanctum-item')) {
              e.preventDefault();
              setDragOverProject(true);
            }
          }}
          onDragLeave={() => setDragOverProject(false)}
          onDrop={handleProjectDrop}
          className={`w-72 border-r flex flex-col shrink-0 transition ${panelCls} ${
            dragOverProject ? 'ring-2 ring-inset ring-emerald-400 bg-emerald-500/10' : ''
          }`}
        >
          {/* Cabecera estilo FreeShow: Volver a Proyectos o Proyecto Activo */}
          <div className={`px-2.5 py-2 border-b flex items-center justify-between gap-1 ${headerBarCls}`}>
            {projectViewMode === 'items' ? (
              <>
                <button
                  onClick={() => setProjectViewMode('list')}
                  className="flex items-center gap-1.5 text-xs font-black hover:text-rose-400 transition truncate"
                  title="Ver carpetas y todos los proyectos"
                >
                  <ArrowLeft className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                  <span className="truncate">{activeProject?.name || 'Proyecto'}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setContinuousFlow((v) => !v)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${continuousFlow ? 'bg-emerald-600/30 text-emerald-300' : 'bg-white/10 opacity-60'}`}
                    title="Flujo continuo entre ítems al presionar Siguiente"
                  >
                    Flujo
                  </button>
                  <button onClick={handleExportProject} className="p-1 rounded hover:bg-white/10" title="Exportar .project">
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="text-xs font-black flex items-center gap-1.5 text-rose-400">
                  <ListOrdered className="w-3.5 h-3.5" /> Proyectos
                </span>
                <div className="flex items-center gap-1">
                  <label className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer flex items-center gap-1" title="Importar .project">
                    <Upload className="w-3 h-3" /> Imp.
                    <input type="file" accept=".project,.json" onChange={handleImportProject} className="hidden" />
                  </label>
                  <button
                    onClick={() => setShowNewProjectForm((v) => !v)}
                    className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold flex items-center gap-0.5"
                  >
                    <Plus className="w-3 h-3" /> Nuevo
                  </button>
                </div>
              </>
            )}
          </div>

          {/* VISTA A: LISTA DE ITEMS DEL PROYECTO ACTIVO */}
          {projectViewMode === 'items' && (
            <>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {dragOverProject && (
                  <div className="p-2 rounded-lg border-2 border-dashed border-emerald-400 bg-emerald-500/15 text-emerald-300 text-[11px] font-bold text-center">
                    Suelta aquí para añadir al proyecto
                  </div>
                )}

                {(activeProject?.items || []).length === 0 && !dragOverProject && (
                  <div className="text-center text-xs opacity-60 py-10 px-3">
                    Proyecto vacío.<br />
                    Busca abajo en <strong>Shows</strong>, <strong>Media</strong> o <strong>Biblia</strong> y presiona <strong>+ Proyecto</strong> o arrástralo aquí.
                  </div>
                )}

                {(activeProject?.items || []).map((item, idx) => {
                  const isActive = item.id === activeProjectItemId;
                  if (item.type === 'section') {
                    return (
                      <div
                        key={item.id}
                        draggable
                        onDragStart={() => setDragItemId(item.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => { if (dragItemId) reorderProjectItems(dragItemId, item.id); setDragItemId(null); }}
                        style={{ borderLeftColor: item.color || '#f43f5e' }}
                        className="px-2 py-1.5 rounded-md border-l-4 bg-white/5 flex items-center justify-between gap-1 group cursor-grab mt-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-black uppercase tracking-wider truncate">{item.title}</div>
                          {item.notes && <div className="text-[10px] opacity-65 truncate">{item.notes}</div>}
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {item.time && <span className="text-[10px] font-mono opacity-75 mr-1">{item.time}</span>}
                          <button onClick={() => moveProjectItem(item.id, -1)} className="p-0.5 opacity-0 group-hover:opacity-100 hover:bg-white/10 rounded"><ArrowUp className="w-3 h-3" /></button>
                          <button onClick={() => moveProjectItem(item.id, 1)} className="p-0.5 opacity-0 group-hover:opacity-100 hover:bg-white/10 rounded"><ArrowDown className="w-3 h-3" /></button>
                          <button onClick={() => updateActiveProjectItems((arr) => arr.filter((x) => x.id !== item.id))} className="p-0.5 opacity-0 group-hover:opacity-100 text-rose-400 rounded"><Trash2 className="w-3 h-3" /></button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => setDragItemId(item.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => { if (dragItemId) reorderProjectItems(dragItemId, item.id); setDragItemId(null); }}
                      onClick={() => activateProjectItem(item)}
                      className={`px-2 py-1.5 rounded-md border cursor-pointer transition flex items-center gap-1.5 group ${
                        isActive
                          ? 'bg-rose-600/25 border-rose-500 text-white'
                          : 'bg-white/[0.03] border-transparent hover:bg-white/[0.07] hover:border-white/10'
                      }`}
                    >
                      <GripVertical className="w-3 h-3 opacity-30 shrink-0 cursor-grab" />
                      <span className="text-[11px] shrink-0">
                        {item.type === 'song' ? '🎵' : item.type === 'bible' ? '📖' : item.type === 'media' ? '🎬' : '📢'}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate leading-tight">
                          <span className="opacity-45 font-mono text-[10px] mr-1">{idx + 1}.</span>
                          {item.title}
                        </div>
                        {item.subtitle && <div className="text-[10px] opacity-55 truncate">{item.subtitle}</div>}
                      </div>
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition shrink-0">
                        <button onClick={(e) => { e.stopPropagation(); moveProjectItem(item.id, -1); }} className="p-0.5 hover:bg-white/15 rounded"><ArrowUp className="w-3 h-3" /></button>
                        <button onClick={(e) => { e.stopPropagation(); moveProjectItem(item.id, 1); }} className="p-0.5 hover:bg-white/15 rounded"><ArrowDown className="w-3 h-3" /></button>
                        <button onClick={(e) => { e.stopPropagation(); updateActiveProjectItems((arr) => arr.filter((x) => x.id !== item.id)); }} className="p-0.5 text-rose-400 hover:bg-rose-500/20 rounded"><Trash2 className="w-3 h-3" /></button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Formulario rapido de Seccion / Anuncio */}
              {quickAddType !== 'none' && (
                <div className={`p-2 border-t space-y-1.5 ${subCls}`}>
                  <div className="text-[11px] font-bold text-rose-300">
                    {quickAddType === 'section' ? 'Nueva Sección' : 'Nuevo Anuncio'}
                  </div>
                  <input
                    value={qaTitle}
                    onChange={(e) => setQaTitle(e.target.value)}
                    placeholder={quickAddType === 'section' ? 'Ej: Alabanza' : 'Título del anuncio'}
                    className="w-full px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none"
                  />
                  {quickAddType === 'section' && (
                    <div className="flex gap-1 items-center">
                      <input value={qaTime} onChange={(e) => setQaTime(e.target.value)} placeholder="Hora (09:00)" className="flex-1 px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none" />
                      <input type="color" value={qaColor} onChange={(e) => setQaColor(e.target.value)} className="w-7 h-6 rounded bg-transparent cursor-pointer" />
                    </div>
                  )}
                  <textarea
                    value={qaBody}
                    onChange={(e) => setQaBody(e.target.value)}
                    placeholder={quickAddType === 'section' ? 'Nota breve...' : 'Texto a proyectar...'}
                    rows={2}
                    className="w-full px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none"
                  />
                  <div className="flex justify-end gap-1">
                    <button onClick={() => setQuickAddType('none')} className="px-2 py-1 rounded bg-white/10 text-[10px] font-bold">Cancelar</button>
                    <button onClick={submitQuickAddItem} className="px-2.5 py-1 rounded bg-rose-600 text-white text-[10px] font-bold">Añadir</button>
                  </div>
                </div>
              )}

              {/* Footer del Panel Proyecto estilo FreeShow */}
              <div className={`p-1.5 border-t grid grid-cols-2 gap-1 ${headerBarCls}`}>
                <button
                  onClick={() => setQuickAddType((v) => (v === 'section' ? 'none' : 'section'))}
                  className="py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-bold"
                >
                  + Sección
                </button>
                <button
                  onClick={() => setQuickAddType((v) => (v === 'announcement' ? 'none' : 'announcement'))}
                  className="py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-bold"
                >
                  + Anuncio
                </button>
              </div>
            </>
          )}

          {/* VISTA B: CARPETAS Y LISTA DE PROYECTOS */}
          {projectViewMode === 'list' && (
            <div className="flex-1 flex flex-col min-h-0 p-2 gap-2">
              {showNewProjectForm && (
                <div className="flex gap-1">
                  <input
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && createProject()}
                    placeholder="Nombre del culto..."
                    className="flex-1 px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none"
                  />
                  <button onClick={createProject} className="px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-bold">OK</button>
                </div>
              )}

              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                <button
                  onClick={() => setSelectedFolderId('all')}
                  className={`px-2 py-1 rounded text-[10px] font-bold shrink-0 ${selectedFolderId === 'all' ? 'bg-rose-600 text-white' : 'bg-white/5'}`}
                >
                  Todas
                </button>
                {projectsState.folders.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSelectedFolderId(f.id)}
                    className={`px-2 py-1 rounded text-[10px] font-bold shrink-0 flex items-center gap-1 ${selectedFolderId === f.id ? 'bg-rose-600 text-white' : 'bg-white/5'}`}
                  >
                    <Folder className="w-3 h-3" /> {f.name}
                  </button>
                ))}
                <button onClick={() => setShowNewFolderInput((v) => !v)} className="p-1 rounded bg-white/10 shrink-0" title="Nueva carpeta">
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              </div>

              {showNewFolderInput && (
                <div className="flex gap-1">
                  <input
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && createFolder()}
                    placeholder="Nueva carpeta..."
                    className="flex-1 px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none"
                  />
                  <button onClick={createFolder} className="px-2 py-1 rounded bg-indigo-600 text-white text-xs font-bold">OK</button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto space-y-1">
                {visibleProjects.map((p) => (
                  <div
                    key={p.id}
                    onClick={() => {
                      setProjectsState((prev) => ({ ...prev, activeProjectId: p.id }));
                      setActiveProjectItemId(null);
                      setProjectViewMode('items');
                    }}
                    className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between gap-1 group ${
                      p.id === activeProject?.id ? 'bg-rose-600/20 border-rose-500' : `${subCls} hover:border-white/25`
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{p.name}</div>
                      <div className="text-[10px] opacity-60">{p.date} · {p.items.length} ítems</div>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 shrink-0">
                      <button onClick={(e) => { e.stopPropagation(); duplicateProject(p); }} className="p-1 hover:bg-white/10 rounded" title="Duplicar"><Copy className="w-3 h-3" /></button>
                      <button onClick={(e) => { e.stopPropagation(); deleteProjectById(p.id); }} className="p-1 text-rose-400 hover:bg-rose-500/20 rounded" title="Borrar"><Trash2 className="w-3 h-3" /></button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* 2) CENTRO: AREA DE DIAPOSITIVAS ESTILO FREESHOW */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Sub-header del Show actual */}
          <div className={`px-3 py-1.5 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${panelCls}`}>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-black text-sm truncate">{headerTitle}</span>
              {deckMode === 'song' && activeSong && (
                <>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 shrink-0">Tono {activeSong.key || 'C'}</span>
                  <button
                    onClick={() => openSongEditor(rawActiveSong)}
                    className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/15 text-[10px] font-bold flex items-center gap-1"
                  >
                    <Edit3 className="w-3 h-3" /> Editar
                  </button>
                </>
              )}
              {queuedSlideIdx !== null && (
                <span className="text-[11px] text-emerald-400 font-bold">· En cola pulso #{queuedSlideIdx + 1}</span>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {deckMode === 'song' && (
                <div className="flex items-center gap-1">
                  <span className="text-[10px] opacity-60">Líneas:</span>
                  {[0, 1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      onClick={() => setLinesPerSlide(n)}
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${linesPerSlide === n ? 'bg-rose-600 text-white border-rose-500' : 'bg-white/5 border-white/10 hover:bg-white/10'}`}
                    >
                      {n === 0 ? 'Orig' : n}
                    </button>
                  ))}
                </div>
              )}

              {vocalFollowMode !== 'off' && (
                <div className="flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300">
                  <Mic className="w-3 h-3 animate-pulse" />
                  <span className="truncate max-w-[140px]">{vocalHeard || 'Escuchando...'}</span>
                  {suggestedSlideIdx !== null && (
                    <button onClick={() => goToSlide(suggestedSlideIdx, true)} className="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 font-black">#{suggestedSlideIdx + 1}</button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Grid de Diapositivas estilo FreeShow (Tarjetas 16:9 con cabecera de color) */}
          <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 content-start">
            {currentSlidesList.map((sl, idx) => {
              const isActive = idx === activeSlideIdx;
              const isQueued = idx === queuedSlideIdx;
              const isSuggested = idx === suggestedSlideIdx;
              return (
                <button
                  key={sl.id}
                  onClick={() => goToSlide(idx)}
                  className={`text-left rounded-lg overflow-hidden border-2 transition flex flex-col aspect-[16/10] bg-[#0f1118] ${
                    isActive
                      ? 'border-rose-500 ring-2 ring-rose-500/40 scale-[1.01]'
                      : isQueued
                      ? 'border-emerald-400 animate-pulse'
                      : isSuggested
                      ? 'border-amber-400'
                      : 'border-white/10 hover:border-white/30'
                  }`}
                >
                  <div className={`px-2 py-0.5 text-[10px] font-black flex items-center justify-between shrink-0 ${groupHeaderColor(sl.label || '')}`}>
                    <span className="truncate">{sl.label || `Slide ${idx + 1}`}</span>
                    <span className="font-mono opacity-85 ml-1">{idx + 1}</span>
                  </div>
                  <div className="flex-1 p-2 flex items-center justify-center text-center overflow-hidden">
                    <div className="text-[11px] font-bold text-slate-100 whitespace-pre-line line-clamp-4 leading-snug">
                      {sl.text}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Barra inferior del Show: Navegacion + Saltos Espontaneos */}
          <div className={`px-3 py-1.5 border-t flex items-center justify-between gap-2 flex-wrap shrink-0 ${panelCls}`}>
            <div className="flex items-center gap-1.5">
              <button onClick={() => stepSlide(-1)} className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs font-bold flex items-center gap-1">
                <ChevronLeft className="w-3.5 h-3.5" /> Ant
              </button>
              <button onClick={() => stepSlide(1)} className="px-3.5 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1">
                Sig <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => stepProjectItem(1)} className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs font-bold" title="Siguiente ítem del proyecto (AvPág)">
                Sig. Ítem →
              </button>
            </div>

            {deckMode === 'song' && Object.keys(sectionJumps).length > 0 && (
              <div className="flex items-center gap-1 flex-wrap">
                {(['verso', 'precoro', 'coro', 'puente', 'final'] as SectionKind[]).map((k) => {
                  const j = sectionJumps[k];
                  if (!j) return null;
                  return (
                    <button key={k} onClick={() => goToSlide(j.index)} className={`px-2 py-0.5 rounded text-[10px] font-bold border ${labelBadge(j.label)}`}>
                      [{j.shortcut}] {j.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-1">
              <button onClick={() => setAutoPlay((v) => !v)} className={`px-2 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 ${autoPlay ? 'bg-emerald-600 text-white' : 'bg-white/10'}`}>
                <Repeat className="w-3 h-3" /> {autoPlaySec}s
              </button>
              <input type="number" min={2} max={60} value={autoPlaySec} onChange={(e) => setAutoPlaySec(Number(e.target.value) || 6)} className="w-11 px-1 py-0.5 text-[11px] rounded bg-black/30 border border-white/10 text-center" />
            </div>
          </div>
        </main>

        {/* 3) DERECHA: PREVIEW EN VIVO + BOTONES DE LIMPIEZA + MINI-CONTROL */}
        <aside className={`w-72 border-l flex flex-col shrink-0 overflow-hidden ${panelCls}`}>
          {/* Monitor 16:9 */}
          <div className="p-2.5 space-y-2 border-b border-white/10 shrink-0">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
              <span className="text-emerald-400">En Vivo · Salida</span>
              <span className="opacity-60">{currentSlide?.label || '—'}</span>
            </div>

            <div
              className="aspect-video w-full rounded-lg overflow-hidden relative border border-white/15 flex items-center justify-center p-3"
              style={{
                background:
                  isBlack || clearBg
                    ? '#000'
                    : activeBg.kind === 'image'
                    ? `url(${activeBg.value}) center/cover no-repeat`
                    : activeBg.value
              }}
            >
              {activeBg.kind === 'reactive' && !isBlack && !clearBg && (
                <canvas ref={previewCanvasRef} width={320} height={180} className="absolute inset-0 w-full h-full" />
              )}
              {cameraActive && !isBlack && !clearBg && (
                <video ref={previewCamRef} autoPlay muted playsInline className="absolute inset-0 w-full h-full object-cover" />
              )}
              {autoScrim && !isBlack && livePreviewText && (
                <div className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0.48) 0%, rgba(0,0,0,0.18) 70%, rgba(0,0,0,0.55) 100%)' }} />
              )}
              {showTimerOnScreen && !isBlack && (
                <div className="absolute top-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded bg-black/70 text-white font-mono text-[10px] font-bold">{formatTime(timerSeconds)}</div>
              )}
              <div
                className="relative z-10 max-w-full"
                style={{
                  background: lookTemplate === 'box' || lookTemplate === 'lower-third' ? 'rgba(10,14,24,0.78)' : lookTemplate === 'contrast' ? '#000' : 'transparent',
                  padding: lookTemplate === 'center' ? 0 : '6px 10px',
                  borderRadius: 6
                }}
              >
                <div className="text-white font-extrabold whitespace-pre-line leading-snug" style={{ fontSize: `${Math.max(10, Math.round(fontSize * 0.32))}px`, textAlign, textShadow: '0 2px 10px rgba(0,0,0,0.95)' }}>
                  {livePreviewText || (isBlack ? '' : '(Limpio)')}
                </div>
              </div>
              {showAlert && !isBlack && (
                <div className="absolute bottom-0 inset-x-0 z-10 bg-slate-950/90 border-t border-rose-500 text-white text-[9px] font-bold py-0.5 px-2 text-center truncate">{alertText}</div>
              )}
            </div>

            {/* Botones de Limpieza estilo FreeShow */}
            <div className="grid grid-cols-4 gap-1">
              <button onClick={() => setClearText((v) => !v)} className={`py-1.5 rounded text-[10px] font-bold flex flex-col items-center gap-0.5 ${clearText ? 'bg-amber-500 text-black' : 'bg-white/10 hover:bg-white/15'}`}><Eraser className="w-3 h-3" /> Texto</button>
              <button onClick={() => setClearBg((v) => !v)} className={`py-1.5 rounded text-[10px] font-bold flex flex-col items-center gap-0.5 ${clearBg ? 'bg-amber-500 text-black' : 'bg-white/10 hover:bg-white/15'}`}><MonitorOff className="w-3 h-3" /> Fondo</button>
              <button onClick={() => setIsBlack((v) => !v)} className={`py-1.5 rounded text-[10px] font-bold flex flex-col items-center gap-0.5 ${isBlack ? 'bg-rose-600 text-white' : 'bg-white/10 hover:bg-white/15'}`}><Power className="w-3 h-3" /> Negro</button>
              <button onClick={() => setIsLogo((v) => !v)} className={`py-1.5 rounded text-[10px] font-bold flex flex-col items-center gap-0.5 ${isLogo ? 'bg-indigo-600 text-white' : 'bg-white/10 hover:bg-white/15'}`}><Layers className="w-3 h-3" /> Logo</button>
            </div>
          </div>

          {/* Mini-pestañas derechas: Estilo / Salidas / Stage */}
          <div className="grid grid-cols-3 border-b border-white/10 text-[10px] font-bold shrink-0">
            {[
              { id: 'style', label: 'Estilo' },
              { id: 'outputs', label: `Salidas (${outputs.filter((o) => o.isOpen).length})` },
              { id: 'stage', label: 'Stage' }
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setRightTab(t.id as RightTab)}
                className={`py-1.5 border-b-2 transition ${rightTab === t.id ? 'border-rose-500 text-rose-400 bg-rose-500/10' : 'border-transparent opacity-60 hover:opacity-100'}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {rightTab === 'style' && (
              <>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="opacity-70 font-bold">Tamaño texto</span>
                  <span className="font-mono font-bold">{fontSize}px</span>
                </div>
                <input type="range" min={24} max={84} value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} className="w-full" />

                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <button onClick={() => setTextAlign('left')} className={`p-1.5 rounded ${textAlign === 'left' ? 'bg-rose-600 text-white' : 'bg-white/10'}`}><AlignLeft className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setTextAlign('center')} className={`p-1.5 rounded ${textAlign === 'center' ? 'bg-rose-600 text-white' : 'bg-white/10'}`}><AlignCenter className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setTextAlign('right')} className={`p-1.5 rounded ${textAlign === 'right' ? 'bg-rose-600 text-white' : 'bg-white/10'}`}><AlignRight className="w-3.5 h-3.5" /></button>
                    <button onClick={() => setUppercase((v) => !v)} className={`px-2 py-1 rounded text-[11px] font-bold ${uppercase ? 'bg-rose-600 text-white' : 'bg-white/10'}`}>AA</button>
                  </div>
                  <button onClick={() => setAutoScrim((v) => !v)} className={`px-2 py-1 rounded text-[10px] font-bold flex items-center gap-1 ${autoScrim ? 'bg-emerald-600 text-white' : 'bg-white/10'}`}>
                    <Eye className="w-3 h-3" /> Scrim
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="opacity-70 font-bold">Transición</span>
                  <select value={transitionType} onChange={(e) => setTransitionType(e.target.value as TransitionType)} className="px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px]">
                    <option value="fade">Fade</option>
                    <option value="zoom">Zoom</option>
                    <option value="none">Corte</option>
                  </select>
                </div>

                {audioReactiveOn && (
                  <div className="pt-1 space-y-1">
                    <div className="flex justify-between text-[10px] opacity-75">
                      <span>Sensibilidad Audio</span>
                      <span>{audioSensitivity.toFixed(1)}x</span>
                    </div>
                    <input type="range" min={0.5} max={2.5} step={0.1} value={audioSensitivity} onChange={(e) => setAudioSensitivity(Number(e.target.value))} className="w-full" />
                  </div>
                )}
              </>
            )}

            {rightTab === 'outputs' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold">Monitores ({displays.length})</span>
                  <div className="flex gap-1">
                    <button onClick={detectDisplays} className="p-1 rounded bg-white/10" title="Refrescar monitores"><RefreshCw className="w-3 h-3" /></button>
                    <button onClick={addUnlimitedOutput} className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">+ Salida</button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {displays.map((d, idx) => (
                    <button key={d.id} onClick={() => identifyDisplay(d, idx)} className="px-2 py-0.5 rounded bg-white/10 hover:bg-indigo-600 text-[10px] font-bold">
                      ID #{idx + 1}
                    </button>
                  ))}
                </div>
                {outputs.map((out) => (
                  <div key={out.id} className={`p-2 rounded-lg border space-y-1.5 ${subCls}`}>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold truncate">{out.name}</span>
                      <button onClick={() => toggleOutputWindow(out)} className={`px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1 ${out.isOpen ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white'}`}>
                        <ExternalLink className="w-2.5 h-2.5" /> {out.isOpen ? 'Cerrar' : 'Abrir'}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      <select value={out.mode} onChange={(e) => setOutputs((prev) => prev.map((o) => (o.id === out.id ? { ...o, mode: e.target.value as OutputMode } : o)))} className="px-1 py-0.5 rounded bg-black/30 border border-white/10 text-[10px]">
                        <option value="projector">Proyector</option>
                        <option value="stage">Stage</option>
                        <option value="lower-third">OBS Zócalo</option>
                        <option value="lobby">Lobby</option>
                      </select>
                      <select value={out.displayId} onChange={(e) => setOutputs((prev) => prev.map((o) => (o.id === out.id ? { ...o, displayId: e.target.value } : o)))} className="px-1 py-0.5 rounded bg-black/30 border border-white/10 text-[10px]">
                        <option value="window">Ventana</option>
                        {displays.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {rightTab === 'stage' && (
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                  <Send className="w-3.5 h-3.5" /> Mensaje a Músicos (Stage)
                </div>
                <input
                  value={stageMessage}
                  onChange={(e) => setStageMessage(e.target.value)}
                  placeholder="Ej: Repetimos coro suave..."
                  className="w-full px-2 py-1.5 text-xs rounded bg-black/30 border border-white/10 outline-none"
                />
                {stageMessage && (
                  <button onClick={() => setStageMessage('')} className="w-full py-1 rounded bg-white/10 text-[11px] font-bold">
                    Borrar mensaje
                  </button>
                )}
                <div className="pt-2 border-t border-white/10">
                  <div className="text-[10px] opacity-60 uppercase font-bold mb-1">Siguiente Diapositiva</div>
                  <div className={`p-2 rounded-lg border text-[11px] whitespace-pre-line opacity-80 ${subCls}`}>
                    {nextSlide ? nextSlide.text : 'Fin del ítem actual'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ================================================================= */}
      {/* CAJON INFERIOR ESTILO FREESHOW (BUSCAR Y AÑADIR AL PROYECTO)      */}
      {/* ================================================================= */}
      <section className={`border-t flex flex-col shrink-0 transition-all duration-150 ${panelCls} ${drawerHeightCls}`}>
        {/* Barra de Pestañas + Buscador + Tamaño del Cajon */}
        <div className={`px-2.5 h-10 border-b flex items-center justify-between gap-2 shrink-0 ${headerBarCls}`}>
          <div className="flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'shows', icon: Music, label: `Shows (${songs.length})` },
              { id: 'media', icon: Film, label: `Media (${mediaBgs.length})` },
              { id: 'bible', icon: BookOpen, label: 'Biblia' },
              { id: 'functions', icon: Zap, label: 'Funciones' },
              { id: 'templates', icon: LayoutTemplate, label: 'Plantillas' }
            ].map((tab) => {
              const Icon = tab.icon;
              const active = drawerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setDrawerTab(tab.id as DrawerTab);
                    if (drawerSize === 'collapsed') setDrawerSize('normal');
                  }}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 shrink-0 transition ${
                    active ? 'bg-rose-600 text-white shadow' : 'hover:bg-white/10 opacity-75 hover:opacity-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Buscador global del Cajon Inferior */}
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 opacity-55" />
              <input
                value={drawerSearch}
                onChange={(e) => {
                  setDrawerSearch(e.target.value);
                  if (drawerSize === 'collapsed') setDrawerSize('normal');
                }}
                placeholder={
                  drawerTab === 'shows'
                    ? 'Buscar canción o letra para añadir al proyecto...'
                    : drawerTab === 'media'
                    ? 'Buscar fondo o video...'
                    : 'Buscar cita o texto bíblico...'
                }
                className={`w-full pl-8 pr-7 py-1 text-xs rounded-md border outline-none ${subCls}`}
              />
              {drawerSearch && (
                <button onClick={() => setDrawerSearch('')} className="absolute right-2 top-1.5 opacity-60 hover:opacity-100">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Acciones contextuales + Tamaño del cajon */}
          <div className="flex items-center gap-1.5 shrink-0">
            {drawerTab === 'shows' && (
              <>
                <button onClick={() => openSongEditor()} className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" /> Nueva
                </button>
                <label className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> Importar
                  <input type="file" multiple accept=".show,.project,.json,.pro6,.pro5,.pro4,.xml,.cho,.chopro,.crd,.txt" onChange={handleImportSongs} className="hidden" />
                </label>
                <button onClick={handleExportLibrary} className="p-1.5 rounded bg-white/10 hover:bg-white/20" title="Exportar respaldo de letras">
                  <Download className="w-3.5 h-3.5" />
                </button>
              </>
            )}

            {drawerTab === 'media' && (
              <>
                <button onClick={toggleCameraBg} className={`px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1 ${cameraActive ? 'bg-rose-600 text-white' : 'bg-white/10 hover:bg-white/20'}`}>
                  <Camera className="w-3.5 h-3.5" /> Cámara
                </button>
                <label className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> + Media
                  <input type="file" multiple accept="image/*,video/*" onChange={handleUploadMedia} className="hidden" />
                </label>
              </>
            )}

            <div className="flex items-center border-l border-white/15 pl-1.5 ml-1 gap-0.5">
              <button
                onClick={() => setDrawerSize((s) => (s === 'collapsed' ? 'normal' : s === 'normal' ? 'tall' : 'normal'))}
                className="p-1 rounded hover:bg-white/10"
                title="Expandir / ajustar cajón"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
              <button
                onClick={() => setDrawerSize((s) => (s === 'tall' ? 'normal' : 'collapsed'))}
                className="p-1 rounded hover:bg-white/10"
                title="Recoger cajón"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* CONTENIDO DEL CAJON INFERIOR */}
        {drawerSize !== 'collapsed' && (
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* CAJON TAB 1: SHOWS / LETRAS */}
            {drawerTab === 'shows' && (
              <>
                <div className={`w-44 border-r p-2 space-y-1 shrink-0 overflow-y-auto ${headerBarCls}`}>
                  <div className="text-[10px] font-black uppercase tracking-wider opacity-50 px-2 py-0.5">Categorías</div>
                  {[
                    { id: 'all', label: `Todas (${songs.length})` },
                    { id: 'chords', label: 'Con Acordes' },
                    { id: 'imported', label: 'Importadas / FreeShow' }
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setShowCategory(cat.id as any)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-bold transition ${
                        showCategory === cat.id ? 'bg-rose-600/25 text-rose-300 border border-rose-500/40' : 'hover:bg-white/5 opacity-75'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                  <div className="pt-2 px-2 text-[10px] opacity-55 leading-relaxed">
                    Tip: Haz clic en <strong>+ Proyecto</strong> o arrastra una canción hacia la izquierda.
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 content-start">
                  {filteredSongs.map((song) => {
                    const active = deckMode === 'song' && song.id === activeSongId;
                    const payload: Omit<ProjectItem, 'id'> = {
                      type: 'song',
                      title: song.title,
                      subtitle: `${song.artist} · Tono ${song.key}`,
                      refId: song.id
                    };
                    return (
                      <div
                        key={song.id}
                        draggable
                        onDragStart={(e) => handleDrawerDragStart(e, payload)}
                        onClick={() => { setDeckMode('song'); setActiveSongId(song.id); setActiveSlideIdx(0); setActiveProjectItemId(null); }}
                        className={`p-2.5 rounded-lg border cursor-pointer transition flex items-center justify-between gap-2 group ${
                          active ? 'bg-rose-600/20 border-rose-500' : `${subCls} hover:border-white/25`
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs truncate flex items-center gap-1.5">
                            <Music className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            <span className="truncate">{song.title}</span>
                          </div>
                          <div className="text-[10px] opacity-65 truncate mt-0.5">
                            {song.artist} · Tono {song.key || 'C'} · {song.slides.length} partes
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={(ev) => { ev.stopPropagation(); addItemToActiveProject(payload); }}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black"
                            title={`Añadir a "${activeProject?.name}"`}
                          >
                            + Proyecto
                          </button>
                          <button onClick={(ev) => { ev.stopPropagation(); openSongEditor(song); }} className="p-1 rounded hover:bg-white/10 opacity-60 hover:opacity-100"><Edit3 className="w-3 h-3" /></button>
                          <button onClick={(ev) => { ev.stopPropagation(); deleteSong(song.id); }} className="p-1 rounded hover:bg-rose-500/20 text-rose-400 opacity-60 hover:opacity-100"><Trash2 className="w-3 h-3" /></button>
                        </div>
                      </div>
                    );
                  })}
                  {filteredSongs.length === 0 && (
                    <div className="col-span-full text-center text-xs opacity-60 py-8">
                      No se encontraron canciones para "{drawerSearch}".
                    </div>
                  )}
                </div>
              </>
            )}

            {/* CAJON TAB 2: MEDIA / FONDOS */}
            {drawerTab === 'media' && (
              <>
                <div className={`w-44 border-r p-2 space-y-1 shrink-0 overflow-y-auto ${headerBarCls}`}>
                  <div className="text-[10px] font-black uppercase tracking-wider opacity-50 px-2 py-0.5">Fondos</div>
                  {[
                    { id: 'all', label: `Todos (${mediaBgs.length})` },
                    { id: 'reactive', label: '⚡ Audio-Reactivos' },
                    { id: 'motion', label: 'Movimiento / Color' },
                    { id: 'custom', label: 'Mis Archivos' }
                  ].map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setMediaCategory(cat.id as any)}
                      className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-bold transition ${
                        mediaCategory === cat.id ? 'bg-rose-600/25 text-rose-300 border border-rose-500/40' : 'hover:bg-white/5 opacity-75'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 content-start">
                  {filteredMedia.map((bg) => {
                    const payload: Omit<ProjectItem, 'id'> = {
                      type: 'media',
                      title: bg.name,
                      subtitle: bg.kind === 'reactive' ? 'Fondo Audio-Reactivo' : 'Fondo en vivo',
                      refId: bg.id
                    };
                    return (
                      <div
                        key={bg.id}
                        draggable
                        onDragStart={(e) => handleDrawerDragStart(e, payload)}
                        onClick={() => { setActiveBgId(bg.id); setClearBg(false); }}
                        className={`rounded-lg overflow-hidden border-2 cursor-pointer transition group flex flex-col ${
                          activeBgId === bg.id ? 'border-cyan-400 ring-2 ring-cyan-400/30' : 'border-white/10 hover:border-white/30'
                        }`}
                      >
                        <div
                          className="h-16 w-full relative flex items-center justify-center"
                          style={{
                            background: bg.kind === 'image' ? `url(${bg.value}) center/cover no-repeat` : bg.value
                          }}
                        >
                          {bg.kind === 'reactive' && <span className="px-1.5 py-0.5 rounded bg-black/60 text-cyan-300 text-[9px] font-black">⚡ AUDIO</span>}
                          {bg.kind === 'video' && <span className="px-1.5 py-0.5 rounded bg-black/60 text-white text-[9px] font-black">VIDEO</span>}
                          <button
                            onClick={(ev) => { ev.stopPropagation(); addItemToActiveProject(payload); }}
                            className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[9px] font-black opacity-90 group-hover:opacity-100"
                          >
                            + Proy
                          </button>
                        </div>
                        <div className="px-2 py-1 bg-black/40 text-[10px] font-bold truncate">{bg.name}</div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* CAJON TAB 3: BIBLIA */}
            {drawerTab === 'bible' && (
              <>
                <div className={`w-64 border-r p-2.5 space-y-1.5 shrink-0 overflow-y-auto ${headerBarCls}`}>
                  <div className="text-[11px] font-bold text-amber-300">Añadir Versículo Rápido</div>
                  <input value={newVerseRef} onChange={(e) => setNewVerseRef(e.target.value)} placeholder="Cita (ej: Salmos 91:1-2)" className="w-full px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none" />
                  <textarea value={newVerseText} onChange={(e) => setNewVerseText(e.target.value)} placeholder="Texto del versículo..." rows={3} className="w-full px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none" />
                  <button onClick={addQuickVerse} className="w-full py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold">
                    Guardar y Proyectar
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2.5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 content-start">
                  {filteredBible.map((v, idx) => {
                    const payload: Omit<ProjectItem, 'id'> = {
                      type: 'bible',
                      title: v.refText || v.label,
                      subtitle: 'Escritura',
                      refId: v.id,
                      text: v.text
                    };
                    return (
                      <div
                        key={v.id}
                        draggable
                        onDragStart={(e) => handleDrawerDragStart(e, payload)}
                        onClick={() => { setDeckMode('bible'); goToSlide(idx, true); }}
                        className={`p-2.5 rounded-lg border cursor-pointer transition ${
                          deckMode === 'bible' && idx === activeSlideIdx ? 'bg-amber-500/20 border-amber-400' : `${subCls} hover:border-white/25`
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="font-bold text-xs text-amber-300 truncate">{v.refText || v.label}</span>
                          <button
                            onClick={(ev) => { ev.stopPropagation(); addItemToActiveProject(payload); }}
                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black shrink-0"
                          >
                            + Proyecto
                          </button>
                        </div>
                        <div className="text-[11px] opacity-80 line-clamp-3 leading-snug">{v.text}</div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {/* CAJON TAB 4: FUNCIONES (TIMERS, ALERTAS, MACROS) */}
            {drawerTab === 'functions' && (
              <div className="flex-1 overflow-y-auto p-3 grid grid-cols-1 md:grid-cols-3 gap-3">
                {/* Temporizador */}
                <div className={`p-3 rounded-xl border flex flex-col justify-between gap-2 ${subCls}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-amber-400" /> Temporizador</span>
                    <span className="text-xl font-black font-mono text-amber-300">{formatTime(timerSeconds)}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button onClick={() => setTimerRunning((v) => !v)} className="py-1.5 rounded bg-rose-600 text-white text-xs font-bold flex items-center justify-center gap-1">
                      {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {timerRunning ? 'Pausa' : 'Iniciar'}
                    </button>
                    <button onClick={() => { setTimerRunning(false); setTimerSeconds(300); }} className="py-1.5 rounded bg-white/10 text-xs font-bold flex items-center justify-center gap-1"><RotateCcw className="w-3 h-3" /> 5m</button>
                    <button onClick={() => setTimerSeconds((s) => s + 60)} className="py-1.5 rounded bg-white/10 text-xs font-bold">+1m</button>
                  </div>
                  <button onClick={() => setShowTimerOnScreen((v) => !v)} className={`w-full py-1.5 rounded text-xs font-bold ${showTimerOnScreen ? 'bg-emerald-600 text-white' : 'bg-white/10'}`}>
                    {showTimerOnScreen ? 'Mostrando en Proyector' : 'Mostrar en Proyector'}
                  </button>
                </div>

                {/* Alerta + Mensaje Stage */}
                <div className={`p-3 rounded-xl border space-y-2 ${subCls}`}>
                  <div className="text-xs font-bold flex items-center gap-1.5"><Megaphone className="w-3.5 h-3.5 text-cyan-400" /> Alerta en Pantalla</div>
                  <div className="flex gap-1.5">
                    <input value={alertText} onChange={(e) => setAlertText(e.target.value)} className="flex-1 px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none" />
                    <button onClick={() => setShowAlert((v) => !v)} className={`px-3 py-1 rounded text-xs font-bold ${showAlert ? 'bg-rose-600 text-white' : 'bg-indigo-600 text-white'}`}>
                      {showAlert ? 'Ocultar' : 'Lanzar'}
                    </button>
                  </div>
                  <div className="text-xs font-bold flex items-center gap-1.5 pt-1"><Send className="w-3.5 h-3.5 text-amber-400" /> Mensaje a Músicos (Stage)</div>
                  <div className="flex gap-1.5">
                    <input value={stageMessage} onChange={(e) => setStageMessage(e.target.value)} placeholder="Ej: Repetimos coro..." className="flex-1 px-2 py-1 text-xs rounded bg-black/30 border border-white/10 outline-none" />
                    {stageMessage && <button onClick={() => setStageMessage('')} className="px-2 py-1 rounded bg-white/10 text-xs font-bold">X</button>}
                  </div>
                </div>

                {/* Macros de 1 clic */}
                <div className={`p-3 rounded-xl border space-y-2 ${subCls}`}>
                  <div className="text-xs font-bold flex items-center gap-1.5"><Zap className="w-3.5 h-3.5 text-rose-400" /> Macros / Escenas Rápidas</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button onClick={() => runMacro('preservice')} className="p-2 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-left text-xs font-black">Pre-Servicio</button>
                    <button onClick={() => runMacro('worship')} className="p-2 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-left text-xs font-black">Adoración</button>
                    <button onClick={() => runMacro('sermon')} className="p-2 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 text-white text-left text-xs font-black">Prédica / Biblia</button>
                    <button onClick={() => runMacro('clearAll')} className="p-2 rounded-lg bg-gradient-to-r from-rose-600 to-red-700 text-white text-left text-xs font-black">Pánico (Negro)</button>
                  </div>
                </div>
              </div>
            )}

            {/* CAJON TAB 5: PLANTILLAS / LOOKS */}
            {drawerTab === 'templates' && (
              <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 md:grid-cols-4 gap-3 content-start">
                {[
                  { id: 'center', name: 'Centro Clásico', desc: 'Letra grande centrada con sombra limpia' },
                  { id: 'lower-third', name: 'Zócalo Inferior', desc: 'Ideal para transmisión / cámara en vivo' },
                  { id: 'box', name: 'Caja Translúcida', desc: 'Perfecta para Biblia y anuncios largos' },
                  { id: 'contrast', name: 'Alto Contraste', desc: 'Fondo negro sólido detrás del texto' }
                ].map((tpl) => (
                  <button
                    key={tpl.id}
                    onClick={() => setLookTemplate(tpl.id as LookTemplate)}
                    className={`p-3 rounded-xl border-2 text-left transition ${
                      lookTemplate === tpl.id ? 'border-rose-500 bg-rose-600/15' : `${subCls} border-white/10 hover:border-white/30`
                    }`}
                  >
                    <div className="font-black text-xs mb-1">{tpl.name}</div>
                    <div className="text-[11px] opacity-70">{tpl.desc}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* MODAL REMOTE QR */}
      {showRemoteModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl ${panelCls}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wifi className="w-5 h-5 text-emerald-400" />
                <div>
                  <div className="font-black text-base">Sanctum Remote Hub (Proyectos + Show)</div>
                  <div className="text-[11px] opacity-65">Conectados en vivo: <strong className="text-emerald-400">{remoteClients}</strong></div>
                </div>
              </div>
              <button onClick={() => setShowRemoteModal(false)} className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'operator', label: 'Operador', sub: 'Proyectos + Show' },
                { id: 'stage', label: 'Músicos', sub: 'Acordes + Capo' },
                { id: 'congregation', label: 'Congregación', sub: 'Solo lectura' }
              ].map((r) => (
                <button key={r.id} onClick={() => setRemoteRole(r.id as RemoteRole)} className={`p-2 rounded-xl border text-center transition ${remoteRole === r.id ? 'bg-rose-600 text-white border-rose-400' : `${subCls} opacity-80`}`}>
                  <div className="text-xs font-black">{r.label}</div>
                  <div className="text-[10px] opacity-75">{r.sub}</div>
                </button>
              ))}
            </div>

            <div className="flex flex-col items-center gap-2 py-2">
              <div className="p-3 bg-white rounded-2xl shadow-lg" dangerouslySetInnerHTML={{ __html: qrSvgMarkup }} />
              <div className="text-[11px] opacity-70 text-center">Escanea en el mismo Wi-Fi (100% offline).</div>
            </div>

            {remoteUrls.length > 1 && (
              <select value={selectedUrlIdx} onChange={(e) => setSelectedUrlIdx(Number(e.target.value))} className={`w-full px-2.5 py-1.5 text-xs rounded-lg border ${subCls}`}>
                {remoteUrls.map((u, i) => <option key={u} value={i}>{u}</option>)}
              </select>
            )}

            <div className="flex items-center gap-2">
              <input readOnly value={activeRemoteUrl} className={`flex-1 px-3 py-2 text-xs font-mono rounded-lg border ${subCls}`} />
              <button
                onClick={() => {
                  navigator.clipboard.writeText(activeRemoteUrl).catch(() => {});
                  setCopiedUrl(true);
                  setTimeout(() => setCopiedUrl(false), 2000);
                }}
                className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1"
              >
                <Copy className="w-3.5 h-3.5" /> {copiedUrl ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL EDITOR DE CANCION */}
      {editingSong && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-2xl rounded-2xl border p-5 space-y-3 shadow-2xl ${panelCls}`}>
            <div className="flex items-center justify-between">
              <div className="font-black text-base">{editSongId ? 'Editar Canción' : 'Nueva Canción'}</div>
              <button onClick={() => setEditingSong(false)} className="p-1.5 rounded-lg bg-white/10"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-5 gap-2">
              <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Título de la canción" className={`col-span-2 px-3 py-2 text-xs rounded-lg border ${subCls}`} />
              <input value={editArtist} onChange={(e) => setEditArtist(e.target.value)} placeholder="Autor / Banda" className={`col-span-2 px-3 py-2 text-xs rounded-lg border ${subCls}`} />
              <input value={editKey} onChange={(e) => setEditKey(e.target.value)} placeholder="Tono (G)" className={`px-3 py-2 text-xs font-mono rounded-lg border ${subCls}`} />
            </div>
            <textarea value={editBody} onChange={(e) => setEditBody(e.target.value)} rows={12} className={`w-full p-3 text-xs font-mono rounded-xl border outline-none ${subCls}`} />
            <div className="flex justify-end gap-2">
              <button onClick={() => setEditingSong(false)} className="px-4 py-2 rounded-lg bg-white/10 text-xs font-bold">Cancelar</button>
              <button onClick={saveEditedSong} className="px-5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold">Guardar Canción</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}