const fs = require('fs');

const path = require('path');

const { execSync } = require('child_process');



const root = __dirname;

const appsDir = path.join(root, 'apps');

const directorDir = path.join(appsDir, 'director');

const keysDir = path.join(appsDir, 'keys');

const lyricsDir = path.join(appsDir, 'lyrics');

const streamDir = path.join(appsDir, 'stream');



function step(title, fn) {

  console.log('\n==============================');

  console.log(title);

  console.log('==============================');

  fn();

}



function runCmd(cmd, cwd = root) {

  execSync(cmd, {

    cwd,

    stdio: 'inherit',

    env: { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false' }

  });

}



function writeSafe(filePath, content) {

  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  fs.writeFileSync(filePath, content, 'utf8');

}



function walkFiles(dir, exts = ['.ts', '.tsx', '.js', '.jsx']) {

  const results = [];

  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {

    const full = path.join(dir, entry.name);

    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'release') continue;

    if (entry.isDirectory()) results.push(...walkFiles(full, exts));

    else if (exts.includes(path.extname(entry.name))) results.push(full);

  }

  return results;

}



const routerModuleCode = `export interface AudioSinkDevice {

  deviceId: string;

  label: string;

}



export async function listAudioOutputDevices(): Promise<AudioSinkDevice[]> {

  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {

    return [{ deviceId: 'default', label: 'Salida predeterminada del sistema' }];

  }

  try {

    const devices = await navigator.mediaDevices.enumerateDevices();

    const outputs = devices

      .filter((d) => d.kind === 'audiooutput')

      .map((d, i) => ({

        deviceId: d.deviceId || 'default',

        label: d.label && d.label.trim().length > 0 ? d.label : 'Salida de audio #' + (i + 1)

      }));

    if (outputs.length === 0) {

      return [{ deviceId: 'default', label: 'Salida predeterminada del sistema' }];

    }

    return outputs;

  } catch {

    return [{ deviceId: 'default', label: 'Salida predeterminada del sistema' }];

  }

}



export async function applyOutputDeviceToMedia(

  mediaEl: HTMLMediaElement | null | undefined,

  deviceId: string

): Promise<boolean> {

  if (!mediaEl) return false;

  const targetId = deviceId || 'default';

  const anyEl = mediaEl as any;

  if (typeof anyEl.setSinkId === 'function') {

    try {

      await anyEl.setSinkId(targetId);

      return true;

    } catch {

      return false;

    }

  }

  return false;

}



export async function applyOutputDeviceToContext(

  ctx: AudioContext | null | undefined,

  deviceId: string

): Promise<boolean> {

  if (!ctx) return false;

  const targetId = deviceId || 'default';

  const anyCtx = ctx as any;

  if (typeof anyCtx.setSinkId === 'function') {

    try {

      await anyCtx.setSinkId(targetId);

      return true;

    } catch {

      return false;

    }

  }

  return false;

}



export async function applyOutputDeviceGlobal(

  deviceId: string,

  extraContexts: (AudioContext | null | undefined)[] = []

): Promise<void> {

  const targetId = deviceId || 'default';

  const mediaEls = Array.from(document.querySelectorAll('audio, video')) as HTMLMediaElement[];

  for (const el of mediaEls) {

    await applyOutputDeviceToMedia(el, targetId);

  }

  const winCtx = (window as any).__sanctumAudioCtx as AudioContext | undefined;

  const allCtx = [winCtx, ...extraContexts];

  for (const c of allCtx) {

    await applyOutputDeviceToContext(c, targetId);

  }

}

`;



const pickerComponentCode = `import React, { useEffect, useState } from 'react';

import { Speaker, RefreshCw } from 'lucide-react';

import { AudioSinkDevice, listAudioOutputDevices } from './audioOutputRouter';



interface AudioOutputSelectorProps {

  storageKey: string;

  value: string;

  onChange: (deviceId: string) => void;

  label?: string;

}



export const AudioOutputSelector: React.FC<AudioOutputSelectorProps> = ({

  storageKey,

  value,

  onChange,

  label = 'Salida de Audio'

}) => {

  const [devices, setDevices] = useState<AudioSinkDevice[]>([

    { deviceId: 'default', label: 'Salida predeterminada del sistema' }

  ]);

  const [loading, setLoading] = useState(false);



  async function refreshDevices() {

    setLoading(true);

    const list = await listAudioOutputDevices();

    setDevices(list);

    setLoading(false);

  }



  useEffect(() => {

    refreshDevices();

    const onDeviceChange = () => {

      refreshDevices();

    };

    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {

      navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);

    }

    return () => {

      if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) {

        navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);

      }

    };

  }, []);



  return (

    <div className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs">

      <Speaker className="w-3.5 h-3.5 text-emerald-400 shrink-0" />

      <span className="text-zinc-400 shrink-0 hidden sm:inline">{label}:</span>

      <select

        value={value}

        onChange={(e) => {

          const nextId = e.target.value;

          try {

            localStorage.setItem(storageKey, nextId);

          } catch {}

          onChange(nextId);

        }}

        className="bg-transparent text-zinc-100 text-xs focus:outline-none max-w-[220px] truncate"

      >

        {devices.map((d) => (

          <option key={d.deviceId} value={d.deviceId} className="bg-zinc-900 text-white">

            {d.label}

          </option>

        ))}

      </select>

      <button

        type="button"

        onClick={refreshDevices}

        title="Actualizar salidas de audio"

        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"

      >

        <RefreshCw className={'w-3 h-3 ' + (loading ? 'animate-spin' : '')} />

      </button>

    </div>

  );

};

`;



function scaffoldElectronApp(appPath, pkg, title) {

  writeSafe(path.join(appPath, 'package.json'), JSON.stringify(pkg, null, 2));



  writeSafe(

    path.join(appPath, 'tsconfig.json'),

    JSON.stringify(

      {

        compilerOptions: {

          target: 'ES2022',

          useDefineForClassFields: true,

          lib: ['ES2022', 'DOM', 'DOM.Iterable'],

          module: 'ESNext',

          skipLibCheck: true,

          moduleResolution: 'bundler',

          allowImportingTsExtensions: true,

          isolatedModules: true,

          moduleDetection: 'force',

          noEmit: true,

          jsx: 'react-jsx',

          strict: false

        },

        include: ['src']

      },

      null,

      2

    )

  );



  writeSafe(

    path.join(appPath, 'vite.config.ts'),

    `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  base: './'\n});\n`

  );



  writeSafe(

    path.join(appPath, 'tailwind.config.js'),

    `export default {\n  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],\n  theme: { extend: {} },\n  plugins: []\n};\n`

  );



  writeSafe(

    path.join(appPath, 'postcss.config.js'),

    `export default {\n  plugins: {\n    tailwindcss: {},\n    autoprefixer: {}\n  }\n};\n`

  );



  writeSafe(

    path.join(appPath, 'index.html'),

    `<!doctype html>\n<html lang="es">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${title}</title>\n  </head>\n  <body class="bg-zinc-950 text-white">\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n`

  );



  writeSafe(

    path.join(appPath, 'src', 'index.css'),

    `@tailwind base;\n@tailwind components;\n@tailwind utilities;\n`

  );



  writeSafe(

    path.join(appPath, 'src', 'main.tsx'),

    `import React from 'react';\nimport ReactDOM from 'react-dom/client';\nimport App from './App';\nimport './index.css';\n\nReactDOM.createRoot(document.getElementById('root')!).render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>\n);\n`

  );



  writeSafe(path.join(appPath, 'src', 'audioOutputRouter.ts'), routerModuleCode);

  writeSafe(path.join(appPath, 'src', 'AudioOutputSelector.tsx'), pickerComponentCode);

}



step('1. Carga rápida de secuencias y sincronización en apps/director', () => {

  const helperCode = `import { applyOutputDeviceToMedia } from './audioOutputRouter';



export interface FastStemTrack {

  id: string;

  name: string;

  url: string;

  audio: HTMLAudioElement;

}



export class FastSequencePlayer {

  private tracks: FastStemTrack[] = [];

  private outputDeviceId = 'default';



  async setOutputDevice(deviceId: string): Promise<void> {

    this.outputDeviceId = deviceId || 'default';

    await Promise.all(

      this.tracks.map((t) => applyOutputDeviceToMedia(t.audio, this.outputDeviceId))

    );

  }



  loadFilesInstantly(files: FileList | File[]): FastStemTrack[] {

    this.stopAndClear();

    const list = Array.from(files || []);

    this.tracks = list.map((file, idx) => {

      const url = URL.createObjectURL(file);

      const audio = new Audio();

      audio.preload = 'auto';

      audio.src = url;

      applyOutputDeviceToMedia(audio, this.outputDeviceId);

      return {

        id: 'stem-' + idx + '-' + Date.now(),

        name: file.name,

        url,

        audio

      };

    });

    return this.tracks;

  }



  async playAll(): Promise<void> {

    await Promise.all(

      this.tracks.map(async (t) => {

        try {

          await applyOutputDeviceToMedia(t.audio, this.outputDeviceId);

          await t.audio.play();

        } catch {}

      })

    );

  }



  pauseAll(): void {

    this.tracks.forEach((t) => {

      try {

        t.audio.pause();

      } catch {}

    });

  }



  stopAndClear(): void {

    this.tracks.forEach((t) => {

      try {

        t.audio.pause();

        t.audio.currentTime = 0;

        URL.revokeObjectURL(t.url);

      } catch {}

    });

    this.tracks = [];

  }

}



export function broadcastSongSync(songTitle: string, key = 'C', bpm = 120): void {

  try {

    const ch = new BroadcastChannel('sanctum-sync');

    ch.postMessage({ type: 'SONG_SYNC', songTitle, key, bpm });

    ch.close();

  } catch {}

}

`;



  if (fs.existsSync(path.join(directorDir, 'src'))) {

    writeSafe(path.join(directorDir, 'src', 'audioOutputRouter.ts'), routerModuleCode);

    writeSafe(path.join(directorDir, 'src', 'AudioOutputSelector.tsx'), pickerComponentCode);

    writeSafe(path.join(directorDir, 'src', 'fastSequenceLoader.ts'), helperCode);



    const candidates = walkFiles(path.join(directorDir, 'src'));

    for (const file of candidates) {

      if (

        file.endsWith('fastSequenceLoader.ts') ||

        file.endsWith('audioOutputRouter.ts') ||

        file.endsWith('AudioOutputSelector.tsx')

      ) {

        continue;

      }

      const content = fs.readFileSync(file, 'utf8');

      const hasUploadOrAudio =

        /input.*type=["']file["']|onChange|loadSong|stems|tracks|AudioContext|decodeAudioData/i.test(content);



      if (hasUploadOrAudio && !content.includes('sanctum-sync')) {

        writeSafe(file + '.bak', content);

        let updated = content;

        if (updated.includes('loadSong(')) {

          updated = updated.replace(

            /(loadSong\s*\([^)]*\)\s*\{)/,

            `$1\n    try { const ch = new BroadcastChannel('sanctum-sync'); ch.postMessage({ type: 'SONG_SYNC', songTitle: 'Secuencia Activa', key: 'C', bpm: 120 }); ch.close(); } catch {}`

          );

        }

        writeSafe(file, updated);

        console.log('Optimizado/sincronizado:', path.relative(root, file));

      }

    }

  } else {

    console.log('Aviso: no se encontró apps/director/src todavía.');

  }

});



step('2. Creando/actualizando apps/keys (Sanctum Keys)', () => {

  scaffoldElectronApp(

    keysDir,

    {

      name: '@sanctum/keys',

      version: '1.1.0',

      private: true,

      main: 'electron/main.cjs',

      scripts: {

        dev: 'vite --port 5175',

        build: 'vite build',

        'package:win': 'electron-builder --win nsis'

      },

      dependencies: {

        'lucide-react': '^0.454.0',

        react: '^18.3.1',

        'react-dom': '^18.3.1',

        spessasynth_lib: '^0.9.3'

      },

      devDependencies: {

        '@types/react': '^18.3.1',

        '@types/react-dom': '^18.3.1',

        '@vitejs/plugin-react': '^4.3.1',

        autoprefixer: '^10.4.20',

        electron: '^33.2.1',

        'electron-builder': '^26.18.0',

        postcss: '^8.4.47',

        tailwindcss: '^3.4.14',

        typescript: '^5.6.3',

        vite: '^5.4.21'

      },

      build: {

        appId: 'com.sanctum.keys',

        productName: 'Sanctum Keys',

        files: ['dist/**/*', 'electron/**/*', 'package.json'],

        asar: false,

        win: { target: ['nsis'], signAndEditExecutable: false }

      }

    },

    'Sanctum Keys'

  );



  writeSafe(

    path.join(keysDir, 'electron', 'main.cjs'),

    `const { app, BrowserWindow } = require('electron');\nconst path = require('path');\n\nfunction createWindow() {\n  const win = new BrowserWindow({ width: 1340, height: 860, title: 'Sanctum Keys', webPreferences: { nodeIntegration: false, contextIsolation: true } });\n  win.loadFile(path.join(__dirname, '../dist/index.html'));\n}\n\napp.whenReady().then(createWindow);\napp.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });\n`

  );



  writeSafe(

    path.join(keysDir, 'src', 'App.tsx'),

    `import React, { useEffect, useRef, useState } from 'react';

import { Sliders, Plus, Trash2, Volume2, VolumeX, Sparkles, Keyboard, Radio, Save, AlertOctagon, Layers } from 'lucide-react';

import { AudioOutputSelector } from './AudioOutputSelector';

import { applyOutputDeviceToContext } from './audioOutputRouter';



interface SynthLayer {

  id: string;

  name: string;

  sf2Name: string | null;

  volume: number;

  muted: boolean;

  solo: boolean;

  lowDb: number;

  midDb: number;

  highDb: number;

  reverbMix: number;

  transposeSemitones: number;

  minNote: number;

  maxNote: number;

}



interface KeysPatch {

  id: string;

  name: string;

  layers: SynthLayer[];

}



const MAX_LAYERS = 24;



function createLayer(i: number): SynthLayer {

  const presets = [

    { name: 'Worship Grand Piano', vol: 0.85, rev: 0.25, min: 0, max: 127 },

    { name: 'Warm Pad', vol: 0.55, rev: 0.6, min: 0, max: 127 },

    { name: 'Rhodes Split', vol: 0.65, rev: 0.3, min: 48, max: 127 },

    { name: 'Bass Split', vol: 0.75, rev: 0.05, min: 0, max: 60 }

  ];

  const p = presets[i % presets.length];

  return {

    id: 'layer-' + Date.now() + '-' + i + '-' + Math.random().toString(36).slice(2, 5),

    name: p.name + (i >= presets.length ? ' #' + (i + 1) : ''),

    sf2Name: null,

    volume: p.vol,

    muted: false,

    solo: false,

    lowDb: 0,

    midDb: 0,

    highDb: 0,

    reverbMix: p.rev,

    transposeSemitones: 0,

    minNote: p.min,

    maxNote: p.max

  };

}



export default function App() {

  const [layers, setLayers] = useState<SynthLayer[]>(() => [createLayer(0), createLayer(1), createLayer(2)]);

  const [selectedId, setSelectedId] = useState<string>('');

  const [patches, setPatches] = useState<KeysPatch[]>(() => {

    try { return JSON.parse(localStorage.getItem('sanctum_keys_patches') || '[]'); } catch { return []; }

  });

  const [patchName, setPatchName] = useState<string>('');

  const [sustain, setSustain] = useState<boolean>(false);

  const [midiInfo, setMidiInfo] = useState<string>('MIDI USB listo');

  const [syncText, setSyncText] = useState<string>('Escuchando a Sanctum Director...');

  const [audioOutputId, setAudioOutputId] = useState<string>(() => {

    try { return localStorage.getItem('sanctum_keys_output') || 'default'; } catch { return 'default'; }

  });



  const ctxRef = useRef<AudioContext | null>(null);

  const activeOscRef = useRef<{ stop: () => void }[]>([]);



  useEffect(() => {

    if (!selectedId && layers[0]) setSelectedId(layers[0].id);

  }, [layers, selectedId]);



  useEffect(() => {

    try { localStorage.setItem('sanctum_keys_patches', JSON.stringify(patches)); } catch {}

  }, [patches]);



  useEffect(() => {

    if (ctxRef.current) {

      applyOutputDeviceToContext(ctxRef.current, audioOutputId);

    }

  }, [audioOutputId]);



  useEffect(() => {

    let ch: BroadcastChannel | null = null;

    try {

      ch = new BroadcastChannel('sanctum-sync');

      ch.onmessage = (ev) => {

        if (ev.data?.type === 'SONG_SYNC') {

          setSyncText('Director: ' + (ev.data.songTitle || 'Canción') + ' · ' + (ev.data.key || 'C') + ' · ' + (ev.data.bpm || 120) + ' BPM');

        }

      };

    } catch {}

    return () => { try { ch?.close(); } catch {} };

  }, []);



  async function ensureCtx(): Promise<AudioContext> {

    if (!ctxRef.current) {

      const AC = window.AudioContext || (window as any).webkitAudioContext;

      ctxRef.current = new AC();

      (window as any).__sanctumAudioCtx = ctxRef.current;

    }

    if (ctxRef.current.state === 'suspended') await ctxRef.current.resume();

    await applyOutputDeviceToContext(ctxRef.current, audioOutputId);

    return ctxRef.current;

  }



  function panic() {

    activeOscRef.current.forEach((o) => { try { o.stop(); } catch {} });

    activeOscRef.current = [];

  }



  async function playNote(note: number) {

    const ctx = await ensureCtx();

    const hasSolo = layers.some((l) => l.solo);

    layers.forEach((layer, idx) => {

      if (layer.muted || (hasSolo && !layer.solo)) return;

      if (note < layer.minNote || note > layer.maxNote) return;

      const n = Math.max(0, Math.min(127, note + layer.transposeSemitones));

      const freq = 440 * Math.pow(2, (n - 69) / 12);

      const osc = ctx.createOscillator();

      const gain = ctx.createGain();

      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';

      osc.frequency.value = freq;

      gain.gain.value = Math.min(0.2, layer.volume * 0.14);

      osc.connect(gain);

      gain.connect(ctx.destination);

      osc.start();

      activeOscRef.current.push({

        stop: () => {

          try { gain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.02); osc.stop(ctx.currentTime + 0.05); } catch {}

        }

      });

    });

  }



  useEffect(() => {

    if (!(navigator as any).requestMIDIAccess) return;

    (navigator as any).requestMIDIAccess().then((m: any) => {

      const names: string[] = [];

      m.inputs.forEach((inp: any) => {

        names.push(inp.name || 'MIDI');

        inp.onmidimessage = (msg: any) => {

          const [st, d1, d2] = msg.data || [];

          const cmd = st & 0xf0;

          if (cmd === 0x90 && d2 > 0) playNote(d1);

          else if (cmd === 0xb0 && d1 === 64) setSustain(d2 >= 64);

        };

      });

      if (names.length) setMidiInfo('Conectado: ' + names.join(', '));

    }).catch(() => {});

  }, [layers]);



  const selected = layers.find((l) => l.id === selectedId) || layers[0];



  return (

    <div className="min-h-screen bg-zinc-950 text-white p-5 space-y-4 text-xs">

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">

        <div className="flex items-center gap-3">

          <Keyboard className="w-5 h-5 text-indigo-400" />

          <div>

            <h1 className="font-bold text-sm">Sanctum Keys · Hasta {MAX_LAYERS} Capas</h1>

            <p className="text-[11px] text-zinc-400">{midiInfo} · Sustain: {sustain ? 'ON' : 'OFF'}</p>

            <p className="text-[11px] text-emerald-400 flex items-center gap-1"><Radio className="w-3 h-3" /> {syncText}</p>

          </div>

        </div>

        <div className="flex flex-wrap items-center gap-2">

          <AudioOutputSelector storageKey="sanctum_keys_output" value={audioOutputId} onChange={setAudioOutputId} />

          <button type="button" onClick={panic} className="px-3 py-2 rounded-lg bg-red-950 text-red-200 font-bold flex items-center gap-1">

            <AlertOctagon className="w-4 h-4" /> Panic

          </button>

          <button

            type="button"

            disabled={layers.length >= MAX_LAYERS}

            onClick={() => {

              const nl = createLayer(layers.length);

              setLayers((p) => [...p, nl]);

              setSelectedId(nl.id);

            }}

            className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 font-bold flex items-center gap-1"

          >

            <Plus className="w-4 h-4" /> Capa ({layers.length}/{MAX_LAYERS})

          </button>

        </div>

      </div>



      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">

        <div className="flex flex-wrap items-center gap-1.5">

          <Layers className="w-4 h-4 text-indigo-400" />

          {patches.map((pt) => (

            <button

              key={pt.id}

              type="button"

              onClick={() => { panic(); setLayers(pt.layers); }}

              className="px-2.5 py-1 rounded bg-zinc-950 border border-zinc-800 hover:border-indigo-500"

            >

              {pt.name}

            </button>

          ))}

        </div>

        <div className="flex gap-1.5">

          <input value={patchName} onChange={(e) => setPatchName(e.target.value)} placeholder="Nombre de patch..." className="bg-zinc-950 border border-zinc-800 rounded px-2 py-1" />

          <button

            type="button"

            onClick={() => {

              if (!patchName.trim()) return;

              setPatches((p) => [{ id: 'pt-' + Date.now(), name: patchName.trim(), layers }, ...p]);

              setPatchName('');

            }}

            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 font-bold flex items-center gap-1"

          >

            <Save className="w-3.5 h-3.5" /> Guardar Patch

          </button>

        </div>

      </div>



      <div className="grid grid-cols-12 gap-4">

        <div className="col-span-7 bg-zinc-900 border border-zinc-800 rounded-xl p-3 space-y-2 max-h-[390px] overflow-y-auto">

          {layers.map((l, idx) => (

            <div

              key={l.id}

              onClick={() => setSelectedId(l.id)}

              className={'p-2.5 rounded-lg border flex items-center justify-between gap-2 cursor-pointer ' + (selected?.id === l.id ? 'border-indigo-500 bg-zinc-800/80' : 'border-zinc-800 bg-zinc-950')}

            >

              <div className="min-w-0">

                <div className="font-bold">#{idx + 1} {l.name}</div>

                <div className="text-[11px] text-zinc-400">{l.sf2Name ? 'SF2: ' + l.sf2Name : 'Motor interno (.sf2/.sf3 listo)'} · Zona {l.minNote}-{l.maxNote}</div>

              </div>

              <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>

                <label className="px-2 py-1 rounded bg-zinc-800 cursor-pointer">

                  .SF2

                  <input

                    type="file"

                    accept=".sf2,.sf3"

                    className="hidden"

                    onChange={(e) => {

                      const f = e.target.files?.[0];

                      if (f) setLayers((p) => p.map((x) => (x.id === l.id ? { ...x, sf2Name: f.name } : x)));

                    }}

                  />

                </label>

                <input type="range" min={0} max={1} step={0.01} value={l.volume} onChange={(e) => setLayers((p) => p.map((x) => (x.id === l.id ? { ...x, volume: parseFloat(e.target.value) } : x)))} className="w-16 accent-indigo-500" />

                <button type="button" onClick={() => setLayers((p) => p.map((x) => (x.id === l.id ? { ...x, muted: !x.muted } : x)))} className={'p-1.5 rounded ' + (l.muted ? 'bg-red-600' : 'bg-zinc-800')}>

                  {l.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}

                </button>

                <button type="button" onClick={() => setLayers((p) => p.map((x) => (x.id === l.id ? { ...x, solo: !x.solo } : x)))} className={'px-2 py-1 rounded font-bold ' + (l.solo ? 'bg-amber-500 text-black' : 'bg-zinc-800')}>S</button>

                {layers.length > 1 && (

                  <button type="button" onClick={() => setLayers((p) => p.filter((x) => x.id !== l.id))} className="p-1.5 rounded bg-zinc-900 hover:bg-red-950">

                    <Trash2 className="w-3.5 h-3.5" />

                  </button>

                )}

              </div>

            </div>

          ))}

        </div>



        <div className="col-span-5 bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">

          {selected && (

            <>

              <div className="font-bold flex items-center gap-1.5"><Sliders className="w-4 h-4 text-indigo-400" /> {selected.name}</div>

              <div>

                <div className="flex justify-between"><span>Graves</span><span>{selected.lowDb} dB</span></div>

                <input type="range" min={-12} max={12} step={0.5} value={selected.lowDb} onChange={(e) => setLayers((p) => p.map((x) => (x.id === selected.id ? { ...x, lowDb: parseFloat(e.target.value) } : x)))} className="w-full accent-indigo-500" />

              </div>

              <div>

                <div className="flex justify-between"><span>Medios</span><span>{selected.midDb} dB</span></div>

                <input type="range" min={-12} max={12} step={0.5} value={selected.midDb} onChange={(e) => setLayers((p) => p.map((x) => (x.id === selected.id ? { ...x, midDb: parseFloat(e.target.value) } : x)))} className="w-full accent-indigo-500" />

              </div>

              <div>

                <div className="flex justify-between"><span>Agudos</span><span>{selected.highDb} dB</span></div>

                <input type="range" min={-12} max={12} step={0.5} value={selected.highDb} onChange={(e) => setLayers((p) => p.map((x) => (x.id === selected.id ? { ...x, highDb: parseFloat(e.target.value) } : x)))} className="w-full accent-indigo-500" />

              </div>

              <div>

                <div className="flex justify-between"><span>Transposición</span><span>{selected.transposeSemitones} st</span></div>

                <input type="range" min={-24} max={24} step={1} value={selected.transposeSemitones} onChange={(e) => setLayers((p) => p.map((x) => (x.id === selected.id ? { ...x, transposeSemitones: parseInt(e.target.value, 10) } : x)))} className="w-full accent-emerald-500" />

              </div>

              <div>

                <div className="flex justify-between text-purple-300"><span className="flex items-center gap-1"><Sparkles className="w-3.5 h-3.5" /> Reverb</span><span>{Math.round(selected.reverbMix * 100)}%</span></div>

                <input type="range" min={0} max={1} step={0.01} value={selected.reverbMix} onChange={(e) => setLayers((p) => p.map((x) => (x.id === selected.id ? { ...x, reverbMix: parseFloat(e.target.value) } : x)))} className="w-full accent-purple-500" />

              </div>

            </>

          )}

        </div>

      </div>



      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3">

        <div className="grid grid-cols-7 gap-1.5">

          {[60, 62, 64, 65, 67, 69, 71].map((n, i) => (

            <button key={n} type="button" onClick={() => playNote(n)} className="py-3 rounded-lg bg-zinc-200 text-zinc-900 font-bold hover:bg-white">

              {['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4'][i]}

            </button>

          ))}

        </div>

      </div>

    </div>

  );

}

`

  );

});



step('3. Creando/actualizando apps/lyrics (Sanctum Lyrics)', () => {

  scaffoldElectronApp(

    lyricsDir,

    {

      name: '@sanctum/lyrics',

      version: '1.1.0',

      private: true,

      main: 'electron/main.cjs',

      scripts: {

        dev: 'vite --port 5176',

        build: 'vite build',

        'package:win': 'electron-builder --win nsis'

      },

      dependencies: {

        'lucide-react': '^0.454.0',

        react: '^18.3.1',

        'react-dom': '^18.3.1'

      },

      devDependencies: {

        '@types/react': '^18.3.1',

        '@types/react-dom': '^18.3.1',

        '@vitejs/plugin-react': '^4.3.1',

        autoprefixer: '^10.4.20',

        electron: '^33.2.1',

        'electron-builder': '^26.18.0',

        postcss: '^8.4.47',

        tailwindcss: '^3.4.14',

        typescript: '^5.6.3',

        vite: '^5.4.21'

      },

      build: {

        appId: 'com.sanctum.lyrics',

        productName: 'Sanctum Lyrics',

        files: ['dist/**/*', 'electron/**/*', 'package.json'],

        asar: false,

        win: { target: ['nsis'], signAndEditExecutable: false }

      }

    },

    'Sanctum Lyrics'

  );



  writeSafe(

    path.join(lyricsDir, 'electron', 'main.cjs'),

    `const { app, BrowserWindow, ipcMain } = require('electron');

const http = require('http');

const os = require('os');

const path = require('path');



let mainWin = null;

const windowsByTarget = new Map();

let remoteState = { songTitle: 'Cantamos Aleluya', slideIndex: 0, totalSlides: 2, currentText: '', blackout: false, clearText: false };



function getLocalIp() {

  for (const nets of Object.values(os.networkInterfaces())) {

    for (const net of nets || []) {

      if (net.family === 'IPv4' && !net.internal) return net.address;

    }

  }

  return '127.0.0.1';

}



const remoteHtml = \`<!doctype html><html><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>Sanctum Remote</title><style>body{font-family:system-ui;background:#09090b;color:#fff;padding:16px}button{padding:14px;border-radius:10px;border:0;font-weight:700;background:#27272a;color:#fff;margin:4px}button.p{background:#4f46e5}</style></head><body><h3 id="song">-</h3><pre id="txt" style="white-space:pre-wrap;background:#18181b;padding:12px;border-radius:10px"></pre><div><button onclick="cmd('prev')">Anterior</button><button class="p" onclick="cmd('next')">Siguiente</button><button onclick="cmd('toggleBlackout')">Negro</button><button onclick="cmd('toggleClear')">Limpiar</button></div><script>async function cmd(a){await fetch('/api/cmd',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:a})});poll()}async function poll(){try{const r=await fetch('/api/state');const d=await r.json();document.getElementById('song').textContent=d.songTitle||'';document.getElementById('txt').textContent=d.blackout?'[NEGRO]':d.clearText?'[LIMPIO]':(d.currentText||'')}catch{}}setInterval(poll,700);poll()</script></body></html>\`;



function startServer() {

  const srv = http.createServer((req, res) => {

    if (req.method === 'GET' && req.url === '/api/state') {

      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });

      res.end(JSON.stringify(remoteState));

      return;

    }

    if (req.method === 'POST' && req.url === '/api/cmd') {

      let body = '';

      req.on('data', (c) => (body += c));

      req.on('end', () => {

        try {

          const { action } = JSON.parse(body || '{}');

          if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('remote-command', action);

        } catch {}

        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });

        res.end('{"ok":true}');

      });

      return;

    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });

    res.end(remoteHtml);

  });

  srv.listen(5180, '0.0.0.0', () => {

    if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('remote-url', 'http://' + getLocalIp() + ':5180');

  });

}



ipcMain.on('sync-remote-state', (_e, st) => { remoteState = { ...remoteState, ...st }; });

ipcMain.on('open-output-target', (_e, target) => {

  if (windowsByTarget.get(target) && !windowsByTarget.get(target).isDestroyed()) {

    windowsByTarget.get(target).focus();

    return;

  }

  const win = new BrowserWindow({ width: 1280, height: 720, title: 'Sanctum Lyrics - ' + target, autoHideMenuBar: true, webPreferences: { nodeIntegration: false, contextIsolation: true } });

  win.loadFile(path.join(__dirname, '../dist/index.html'), { hash: 'output-' + target });

  win.on('closed', () => windowsByTarget.delete(target));

  windowsByTarget.set(target, win);

});



app.whenReady().then(() => {

  mainWin = new BrowserWindow({ width: 1440, height: 880, title: 'Sanctum Lyrics', webPreferences: { nodeIntegration: false, contextIsolation: true } });

  mainWin.loadFile(path.join(__dirname, '../dist/index.html'));

  mainWin.webContents.on('did-finish-load', () => mainWin.webContents.send('remote-url', 'http://' + getLocalIp() + ':5180'));

  startServer();

});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

`

  );



  writeSafe(

    path.join(lyricsDir, 'src', 'App.tsx'),

    `import React, { useEffect, useState } from 'react';

import { ChevronLeft, ChevronRight, EyeOff, Eraser, Radio, Plus, FileText, Type, Image as ImageIcon, Smartphone, Tv, Layers, BookOpen, Edit3 } from 'lucide-react';

import { AudioOutputSelector } from './AudioOutputSelector';

import { applyOutputDeviceGlobal } from './audioOutputRouter';



interface Slide { id: string; label: string; text: string; }

interface Song { id: string; title: string; slides: Slide[]; }



const BIBLE = [

  { ref: 'Salmo 23:1', text: 'Jehová es mi pastor; nada me faltará.' },

  { ref: 'Juan 3:16', text: 'Porque de tal manera amó Dios al mundo...' },

  { ref: 'Filipenses 4:13', text: 'Todo lo puedo en Cristo que me fortalece.' }

];



export default function App() {

  const hash = window.location.hash || '';

  const target = hash.startsWith('#output-') ? hash.replace('#output-', '') : null;



  const [songs, setSongs] = useState<Song[]>(() => {

    try { return JSON.parse(localStorage.getItem('sanctum_lyrics_v4') || 'null') || [

      { id: '1', title: 'Cantamos Aleluya', slides: [

        { id: 's1', label: 'Verso 1', text: 'Eres digno de gloria y honor\\nLevantamos nuestras manos hoy' },

        { id: 's2', label: 'Coro', text: '¡Aleluya, aleluya!\\nRey de reyes y Señor' }

      ]}

    ]; } catch { return []; }

  });

  const [songId, setSongId] = useState<string>('1');

  const [idx, setIdx] = useState<number>(0);

  const [blackout, setBlackout] = useState<boolean>(false);

  const [clearText, setClearText] = useState<boolean>(false);

  const [showSlidesLayer, setShowSlidesLayer] = useState<boolean>(true);

  const [showNoticeLayer, setShowNoticeLayer] = useState<boolean>(false);

  const [noticeText, setNoticeText] = useState<string>('Bienvenidos al servicio');

  const [fontSize, setFontSize] = useState<number>(48);

  const [bgStyle, setBgStyle] = useState<string>('linear-gradient(135deg,#090d16,#172554,#09090b)');

  const [mediaUrl, setMediaUrl] = useState<string | null>(null);

  const [editDraft, setEditDraft] = useState<string>('');

  const [bibleSearch, setBibleSearch] = useState<string>('');

  const [newTitle, setNewTitle] = useState<string>('');

  const [newLyrics, setNewLyrics] = useState<string>('');

  const [remoteUrl, setRemoteUrl] = useState<string>('http://localhost:5180');

  const [syncMsg, setSyncMsg] = useState<string>('Canal sanctum-sync listo');

  const [audioOutputId, setAudioOutputId] = useState<string>(() => {

    try { return localStorage.getItem('sanctum_lyrics_output') || 'default'; } catch { return 'default'; }

  });



  const song = songs.find((s) => s.id === songId) || songs[0];

  const slides = song?.slides || [];

  const current = slides[idx] || slides[0];

  const next = slides[idx + 1] || null;



  useEffect(() => { setEditDraft(current?.text || ''); }, [current?.id, current?.text]);

  useEffect(() => { try { localStorage.setItem('sanctum_lyrics_v4', JSON.stringify(songs)); } catch {} }, [songs]);

  useEffect(() => { applyOutputDeviceGlobal(audioOutputId); }, [audioOutputId, mediaUrl]);



  useEffect(() => {

    const payload = {

      type: 'LYRICS_STATE',

      songTitle: song?.title || '',

      slideIndex: idx,

      totalSlides: slides.length,

      currentText: current?.text || '',

      nextText: next?.text || '',

      blackout,

      clearText,

      showSlidesLayer,

      showNoticeLayer,

      noticeText,

      fontSize,

      bgStyle,

      mediaUrl

    };

    try { const ch = new BroadcastChannel('sanctum-sync'); ch.postMessage(payload); ch.close(); } catch {}

    const ipc = (window as any).require ? (window as any).require('electron').ipcRenderer : null;

    if (ipc) ipc.send('sync-remote-state', payload);

  }, [song?.title, idx, slides.length, current?.text, next?.text, blackout, clearText, showSlidesLayer, showNoticeLayer, noticeText, fontSize, bgStyle, mediaUrl]);



  useEffect(() => {

    let ch: BroadcastChannel | null = null;

    try {

      ch = new BroadcastChannel('sanctum-sync');

      ch.onmessage = (ev) => {

        const d = ev.data || {};

        if (d.type === 'SONG_SYNC') {

          setSyncMsg('Director: ' + (d.songTitle || 'Canción'));

          const found = songs.findIndex((s) => s.title.toLowerCase() === String(d.songTitle || '').toLowerCase());

          if (found >= 0) { setSongId(songs[found].id); setIdx(0); }

        } else if (target && d.type === 'LYRICS_STATE') {

          setIdx(d.slideIndex ?? 0);

          setBlackout(!!d.blackout);

          setClearText(!!d.clearText);

          if (typeof d.showSlidesLayer === 'boolean') setShowSlidesLayer(d.showSlidesLayer);

          if (typeof d.showNoticeLayer === 'boolean') setShowNoticeLayer(d.showNoticeLayer);

          if (typeof d.noticeText === 'string') setNoticeText(d.noticeText);

          if (d.fontSize) setFontSize(d.fontSize);

          if (d.bgStyle) setBgStyle(d.bgStyle);

          if (d.mediaUrl !== undefined) setMediaUrl(d.mediaUrl);

        }

      };

    } catch {}

    return () => { try { ch?.close(); } catch {} };

  }, [songs, target]);



  useEffect(() => {

    const ipc = (window as any).require ? (window as any).require('electron').ipcRenderer : null;

    if (!ipc) return;

    ipc.on('remote-url', (_e: any, u: string) => setRemoteUrl(u));

    ipc.on('remote-command', (_e: any, act: string) => {

      if (act === 'next') { setBlackout(false); setClearText(false); setIdx((i) => Math.min(Math.max(0, slides.length - 1), i + 1)); }

      else if (act === 'prev') { setBlackout(false); setClearText(false); setIdx((i) => Math.max(0, i - 1)); }

      else if (act === 'toggleBlackout') setBlackout((b) => !b);

      else if (act === 'toggleClear') setClearText((c) => !c);

    });

  }, [slides.length]);



  if (target === 'stage') {

    return (

      <div className="w-screen h-screen bg-black text-white p-8 flex flex-col justify-between">

        <div className="text-sm text-amber-400 font-bold">STAGE DISPLAY · {song?.title}</div>

        <div className="text-center my-auto space-y-6">

          <div className="text-5xl font-bold whitespace-pre-line">{blackout || clearText || !showSlidesLayer ? '' : current?.text}</div>

          <div className="text-xl text-zinc-400 whitespace-pre-line border-t border-zinc-800 pt-4">Siguiente: {next?.text || 'Fin'}</div>

        </div>

      </div>

    );

  }



  if (target) {

    return (

      <div className="w-screen h-screen relative flex items-center justify-center text-center px-12 overflow-hidden" style={{ background: blackout ? '#000' : bgStyle }}>

        {!blackout && mediaUrl && <img src={mediaUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}

        {!blackout && !clearText && showSlidesLayer && (

          <div className="relative z-10 text-white font-bold whitespace-pre-line" style={{ fontSize: fontSize + 'px' }}>{current?.text}</div>

        )}

        {!blackout && showNoticeLayer && (

          <div className="absolute bottom-6 left-6 right-6 z-20 bg-indigo-950/90 border border-indigo-400/50 rounded-xl p-3 text-lg">{noticeText}</div>

        )}

      </div>

    );

  }



  return (

    <div className="min-h-screen bg-zinc-950 text-white grid grid-cols-12 text-xs">

      <div className="col-span-3 bg-zinc-900 border-r border-zinc-800 p-3 space-y-3 overflow-y-auto max-h-screen">

        <div className="font-bold text-sm flex items-center gap-1.5"><FileText className="w-4 h-4 text-indigo-400" /> Sanctum Lyrics</div>

        <div className="text-[11px] text-emerald-400 flex items-center gap-1"><Radio className="w-3 h-3" /> {syncMsg}</div>

        <AudioOutputSelector storageKey="sanctum_lyrics_output" value={audioOutputId} onChange={setAudioOutputId} />

        <div className="space-y-1">

          {songs.map((s) => (

            <button key={s.id} type="button" onClick={() => { setSongId(s.id); setIdx(0); }} className={'w-full text-left px-2.5 py-1.5 rounded font-semibold ' + (s.id === song?.id ? 'bg-indigo-600' : 'bg-zinc-950')}>

              {s.title}

            </button>

          ))}

        </div>



        <div className="pt-2 border-t border-zinc-800 space-y-1.5">

          <div className="font-bold flex items-center gap-1"><Edit3 className="w-3.5 h-3.5 text-amber-400" /> Edición en Vivo</div>

          <textarea rows={3} value={editDraft} onChange={(e) => setEditDraft(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5" />

          <button

            type="button"

            onClick={() => {

              if (!song) return;

              setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, slides: s.slides.map((sl, i) => (i === idx ? { ...sl, text: editDraft } : sl)) } : s)));

            }}

            className="w-full py-1.5 rounded bg-amber-600 text-black font-bold"

          >

            Aplicar Sin Cortes

          </button>

        </div>



        <div className="pt-2 border-t border-zinc-800 space-y-1.5">

          <div className="font-bold flex items-center gap-1"><BookOpen className="w-3.5 h-3.5 text-emerald-400" /> Biblia</div>

          <input value={bibleSearch} onChange={(e) => setBibleSearch(e.target.value)} placeholder="Buscar cita..." className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5" />

          {BIBLE.filter((b) => (b.ref + b.text).toLowerCase().includes(bibleSearch.toLowerCase())).map((b) => (

            <button

              key={b.ref}

              type="button"

              onClick={() => {

                if (!song) return;

                const nextSlides = [...slides, { id: 'b-' + Date.now(), label: b.ref, text: b.ref + '\\n' + b.text }];

                setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, slides: nextSlides } : s)));

                setIdx(nextSlides.length - 1);

              }}

              className="w-full text-left p-1.5 rounded bg-zinc-950 border border-zinc-800"

            >

              <div className="font-bold text-indigo-300">{b.ref}</div>

              <div className="truncate text-zinc-400">{b.text}</div>

            </button>

          ))}

        </div>



        <form

          onSubmit={(e) => {

            e.preventDefault();

            if (!newTitle.trim() || !newLyrics.trim()) return;

            const blocks = newLyrics.split(/\\n\\s*\\n/).map((x) => x.trim()).filter(Boolean);

            const created: Song = { id: 'sg-' + Date.now(), title: newTitle.trim(), slides: blocks.map((t, i) => ({ id: 'sl-' + i, label: 'Estrofa ' + (i + 1), text: t })) };

            setSongs((p) => [created, ...p]); setSongId(created.id); setIdx(0); setNewTitle(''); setNewLyrics('');

          }}

          className="pt-2 border-t border-zinc-800 space-y-1.5"

        >

          <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Nueva canción..." className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5" />

          <textarea rows={2} value={newLyrics} onChange={(e) => setNewLyrics(e.target.value)} placeholder={"Verso 1...\\n\\nCoro..."} className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5" />

          <button type="submit" className="w-full py-1.5 rounded bg-emerald-600 font-bold flex items-center justify-center gap-1"><Plus className="w-3.5 h-3.5" /> Guardar</button>

        </form>

      </div>



      <div className="col-span-6 p-4 flex flex-col justify-between space-y-3 max-h-screen overflow-y-auto">

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2">

          <div className="font-bold text-indigo-400">{song?.title} · {current?.label} ({idx + 1}/{slides.length})</div>

          <div className="flex gap-1">

            {(['auditorium', 'lobby', 'stream', 'stage'] as const).map((t) => (

              <button

                key={t}

                type="button"

                onClick={() => {

                  const ipc = (window as any).require ? (window as any).require('electron').ipcRenderer : null;

                  if (ipc) ipc.send('open-output-target', t);

                }}

                className="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 flex items-center gap-1"

              >

                <Tv className="w-3 h-3 text-emerald-400" /> {t}

              </button>

            ))}

          </div>

        </div>



        <div className="flex items-center justify-between">

          <div className="flex gap-1.5">

            <button type="button" onClick={() => setClearText((c) => !c)} className={'px-2.5 py-1.5 rounded font-bold flex items-center gap-1 ' + (clearText ? 'bg-sky-500 text-black' : 'bg-zinc-800')}><Eraser className="w-3.5 h-3.5" /> Limpiar</button>

            <button type="button" onClick={() => setBlackout((b) => !b)} className={'px-2.5 py-1.5 rounded font-bold flex items-center gap-1 ' + (blackout ? 'bg-amber-500 text-black' : 'bg-zinc-800')}><EyeOff className="w-3.5 h-3.5" /> Negro</button>

          </div>

          <div className="flex gap-1.5">

            <button type="button" onClick={() => setIdx((i) => Math.max(0, i - 1))} className="p-2 rounded bg-zinc-800"><ChevronLeft className="w-4 h-4" /></button>

            <button type="button" onClick={() => setIdx((i) => Math.min(Math.max(0, slides.length - 1), i + 1))} className="p-2 rounded bg-indigo-600"><ChevronRight className="w-4 h-4" /></button>

          </div>

        </div>



        <div className="min-h-[220px] flex-1 rounded-xl border border-zinc-800 relative flex items-center justify-center text-center px-6 overflow-hidden" style={{ background: blackout ? '#000' : bgStyle }}>

          {!blackout && mediaUrl && <img src={mediaUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}

          {!blackout && !clearText && showSlidesLayer && (

            <div className="relative z-10 font-bold whitespace-pre-line" style={{ fontSize: Math.max(20, Math.round(fontSize * 0.65)) + 'px' }}>{current?.text}</div>

          )}

          {!blackout && showNoticeLayer && (

            <div className="absolute bottom-3 left-3 right-3 z-20 bg-indigo-950/90 border border-indigo-400/50 rounded-lg p-2">{noticeText}</div>

          )}

        </div>



        <div className="bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-zinc-300 truncate">Siguiente: {next?.text.replace(/\\n/g, ' / ') || 'Fin'}</div>



        <div className="flex gap-1.5 overflow-x-auto">

          {slides.map((sl, i) => (

            <button key={sl.id} type="button" onClick={() => { setBlackout(false); setClearText(false); setIdx(i); }} className={'px-3 py-1.5 rounded font-semibold shrink-0 ' + (i === idx ? 'bg-indigo-600' : 'bg-zinc-900 text-zinc-400')}>

              {i + 1}. {sl.label}

            </button>

          ))}

        </div>

      </div>



      <div className="col-span-3 bg-zinc-900 border-l border-zinc-800 p-3 space-y-3 overflow-y-auto max-h-screen">

        <div className="font-bold flex items-center gap-1"><Layers className="w-3.5 h-3.5 text-indigo-400" /> Capas</div>

        <label className="flex justify-between bg-zinc-950 p-2 rounded border border-zinc-800"><span>Letras</span><input type="checkbox" checked={showSlidesLayer} onChange={(e) => setShowSlidesLayer(e.target.checked)} /></label>

        <label className="flex justify-between bg-zinc-950 p-2 rounded border border-zinc-800"><span>Avisos</span><input type="checkbox" checked={showNoticeLayer} onChange={(e) => setShowNoticeLayer(e.target.checked)} /></label>

        <input value={noticeText} onChange={(e) => setNoticeText(e.target.value)} className="w-full bg-zinc-950 border border-zinc-800 rounded p-1.5" />



        <div className="pt-2 border-t border-zinc-800 space-y-1.5">

          <div className="font-bold flex items-center gap-1"><Type className="w-3.5 h-3.5 text-indigo-400" /> Tamaño: {fontSize}px</div>

          <input type="range" min={24} max={96} value={fontSize} onChange={(e) => setFontSize(parseInt(e.target.value, 10))} className="w-full accent-indigo-500" />

        </div>



        <div className="pt-2 border-t border-zinc-800 space-y-1.5">

          <div className="font-bold flex items-center gap-1"><ImageIcon className="w-3.5 h-3.5 text-emerald-400" /> Fondos</div>

          <button type="button" onClick={() => { setMediaUrl(null); setBgStyle('linear-gradient(135deg,#090d16,#172554,#09090b)'); }} className="w-full py-1.5 rounded bg-zinc-950 border border-zinc-800">Azul Adoración</button>

          <button type="button" onClick={() => { setMediaUrl(null); setBgStyle('linear-gradient(135deg,#181008,#451a03,#09090b)'); }} className="w-full py-1.5 rounded bg-zinc-950 border border-zinc-800">Ámbar Alabanza</button>

          <label className="block w-full text-center py-1.5 rounded bg-zinc-800 cursor-pointer">

            Imagen de Fondo

            <input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setMediaUrl(URL.createObjectURL(f)); }} />

          </label>

        </div>



        <div className="pt-2 border-t border-zinc-800 space-y-1">

          <div className="font-bold flex items-center gap-1"><Smartphone className="w-3.5 h-3.5 text-amber-400" /> Control Remoto LAN</div>

          <div className="p-2 rounded bg-zinc-950 border border-zinc-800 font-mono text-emerald-400 break-all">{remoteUrl}</div>

        </div>

      </div>

    </div>

  );

}

`

  );

});



step('4. Creando/actualizando apps/stream (Sanctum Stream)', () => {

  scaffoldElectronApp(

    streamDir,

    {

      name: '@sanctum/stream',

      version: '1.1.0',

      private: true,

      main: 'electron/main.cjs',

      scripts: {

        dev: 'vite --port 5177',

        build: 'vite build',

        'package:win': 'electron-builder --win nsis'

      },

      dependencies: {

        'lucide-react': '^0.454.0',

        react: '^18.3.1',

        'react-dom': '^18.3.1'

      },

      devDependencies: {

        '@types/react': '^18.3.1',

        '@types/react-dom': '^18.3.1',

        '@vitejs/plugin-react': '^4.3.1',

        autoprefixer: '^10.4.20',

        electron: '^33.2.1',

        'electron-builder': '^26.18.0',

        postcss: '^8.4.47',

        tailwindcss: '^3.4.14',

        typescript: '^5.6.3',

        vite: '^5.4.21'

      },

      build: {

        appId: 'com.sanctum.stream',

        productName: 'Sanctum Stream',

        files: ['dist/**/*', 'electron/**/*', 'package.json'],

        asar: false,

        win: { target: ['nsis'], signAndEditExecutable: false }

      }

    },

    'Sanctum Stream'

  );



  writeSafe(

    path.join(streamDir, 'electron', 'main.cjs'),

    `const { app, BrowserWindow, ipcMain } = require('electron');

const http = require('http');

const os = require('os');

const path = require('path');



let mainWin = null;

let remoteCamStatus = { connected: false, label: 'Sin dispositivo remoto' };



function getLocalIp() {

  for (const nets of Object.values(os.networkInterfaces())) {

    for (const net of nets || []) {

      if (net.family === 'IPv4' && !net.internal) return net.address;

    }

  }

  return '127.0.0.1';

}



const camGuestHtml = \`<!doctype html>

<html>

<head>

  <meta charset="UTF-8" />

  <meta name="viewport" content="width=device-width,initial-scale=1.0" />

  <title>Sanctum Cam / Audio Remoto</title>

  <style>

    body { font-family: system-ui, sans-serif; background: #09090b; color: #fff; padding: 16px; margin: 0; }

    .card { max-width: 540px; margin: 0 auto; background: #18181b; border: 1px solid #27272a; border-radius: 14px; padding: 16px; }

    video { width: 100%; border-radius: 10px; background: #000; margin-top: 10px; }

    button { width: 100%; padding: 12px; margin-top: 10px; border: 0; border-radius: 10px; font-weight: 700; background: #4f46e5; color: #fff; font-size: 14px; }

    .muted { color: #a1a1aa; font-size: 12px; }

  </style>

</head>

<body>

  <div class="card">

    <h2>Sanctum Cam & Audio Remoto</h2>

    <p class="muted">Activa cámara y/o micrófono de este dispositivo para enlazarlo con Sanctum Stream en la red local.</p>

    <label class="muted"><input id="useAudio" type="checkbox" checked /> Incluir audio de este dispositivo</label>

    <button id="btnStart" type="button">Activar Cámara / Audio</button>

    <p id="status" class="muted">Listo para conectar.</p>

    <video id="preview" autoplay playsinline muted></video>

  </div>

  <script>

    const btn = document.getElementById('btnStart');

    const chkAudio = document.getElementById('useAudio');

    const st = document.getElementById('status');

    const vid = document.getElementById('preview');

    btn.addEventListener('click', async () => {

      try {

        const stream = await navigator.mediaDevices.getUserMedia({

          video: { facingMode: 'environment' },

          audio: chkAudio.checked

        });

        vid.srcObject = stream;

        await fetch('/api/remote-cam', {

          method: 'POST',

          headers: { 'Content-Type': 'application/json' },

          body: JSON.stringify({ connected: true, label: navigator.userAgent.slice(0, 48) })

        });

        st.textContent = 'Enlazado con Sanctum Stream en red local.';

      } catch (e) {

        st.textContent = 'No se pudo activar cámara/audio: ' + (e && e.message ? e.message : e);

      }

    });

  </script>

</body>

</html>\`;



function startLanCamServer() {

  const srv = http.createServer((req, res) => {

    if (req.method === 'GET' && req.url === '/api/remote-cam') {

      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });

      res.end(JSON.stringify(remoteCamStatus));

      return;

    }

    if (req.method === 'POST' && req.url === '/api/remote-cam') {

      let body = '';

      req.on('data', (c) => (body += c));

      req.on('end', () => {

        try {

          const parsed = JSON.parse(body || '{}');

          remoteCamStatus = {

            connected: !!parsed.connected,

            label: parsed.label || 'Dispositivo remoto'

          };

          if (mainWin && !mainWin.isDestroyed()) {

            mainWin.webContents.send('remote-cam-status', remoteCamStatus);

          }

        } catch {}

        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });

        res.end('{"ok":true}');

      });

      return;

    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });

    res.end(camGuestHtml);

  });



  srv.listen(5185, '0.0.0.0', () => {

    const url = 'http://' + getLocalIp() + ':5185';

    if (mainWin && !mainWin.isDestroyed()) {

      mainWin.webContents.send('remote-cam-url', url);

    }

  });

}



ipcMain.on('reset-remote-cam', () => {

  remoteCamStatus = { connected: false, label: 'Sin dispositivo remoto' };

  if (mainWin && !mainWin.isDestroyed()) {

    mainWin.webContents.send('remote-cam-status', remoteCamStatus);

  }

});



function createWindow() {

  mainWin = new BrowserWindow({

    width: 1380,

    height: 880,

    title: 'Sanctum Stream',

    webPreferences: { nodeIntegration: false, contextIsolation: true }

  });

  mainWin.loadFile(path.join(__dirname, '../dist/index.html'));

  mainWin.webContents.on('did-finish-load', () => {

    mainWin.webContents.send('remote-cam-url', 'http://' + getLocalIp() + ':5185');

    mainWin.webContents.send('remote-cam-status', remoteCamStatus);

  });

  startLanCamServer();

}



app.whenReady().then(createWindow);

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

`

  );



  writeSafe(

    path.join(streamDir, 'src', 'App.tsx'),

    `import React, { useEffect, useRef, useState } from 'react';

import { Video, Radio, Subtitles, Camera, Play, Square, Mic, Smartphone, RefreshCw } from 'lucide-react';

import { AudioOutputSelector } from './AudioOutputSelector';

import { applyOutputDeviceGlobal } from './audioOutputRouter';



interface MediaDeviceOption {

  deviceId: string;

  label: string;

}



export default function App() {

  const [live, setLive] = useState<boolean>(false);

  const [camOn, setCamOn] = useState<boolean>(false);

  const [includeMic, setIncludeMic] = useState<boolean>(true);

  const [showLyrics, setShowLyrics] = useState<boolean>(true);

  const [songTitle, setSongTitle] = useState<string>('');

  const [lyricText, setLyricText] = useState<string>('');

  const [directorInfo, setDirectorInfo] = useState<string>('Esperando Sanctum Director...');



  const [videoDevices, setVideoDevices] = useState<MediaDeviceOption[]>([]);

  const [audioInputs, setAudioInputs] = useState<MediaDeviceOption[]>([]);

  const [selectedCamId, setSelectedCamId] = useState<string>('default');

  const [selectedMicId, setSelectedMicId] = useState<string>('default');



  const [remoteCamUrl, setRemoteCamUrl] = useState<string>('http://localhost:5185');

  const [remoteStatus, setRemoteStatus] = useState<{ connected: boolean; label: string }>({

    connected: false,

    label: 'Sin dispositivo remoto'

  });



  const [audioOutputId, setAudioOutputId] = useState<string>(() => {

    try { return localStorage.getItem('sanctum_stream_output') || 'default'; } catch { return 'default'; }

  });



  const vidRef = useRef<HTMLVideoElement | null>(null);



  async function refreshInputs() {

    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;

    try {

      const list = await navigator.mediaDevices.enumerateDevices();

      const cams = list

        .filter((d) => d.kind === 'videoinput')

        .map((d, i) => ({ deviceId: d.deviceId || 'default', label: d.label || 'Cámara #' + (i + 1) }));

      const mics = list

        .filter((d) => d.kind === 'audioinput')

        .map((d, i) => ({ deviceId: d.deviceId || 'default', label: d.label || 'Micrófono / Entrada #' + (i + 1) }));

      setVideoDevices(cams);

      setAudioInputs(mics);

      if (cams[0] && selectedCamId === 'default') setSelectedCamId(cams[0].deviceId);

      if (mics[0] && selectedMicId === 'default') setSelectedMicId(mics[0].deviceId);

    } catch {}

  }



  useEffect(() => {

    refreshInputs();

  }, []);



  useEffect(() => {

    applyOutputDeviceGlobal(audioOutputId);

  }, [audioOutputId, camOn]);



  useEffect(() => {

    let ch: BroadcastChannel | null = null;

    try {

      ch = new BroadcastChannel('sanctum-sync');

      ch.onmessage = (ev) => {

        const d = ev.data || {};

        if (d.type === 'SONG_SYNC') {

          setDirectorInfo((d.songTitle || 'Canción') + ' · ' + (d.key || 'C') + ' · ' + (d.bpm || 120) + ' BPM');

        } else if (d.type === 'LYRICS_STATE') {

          setSongTitle(d.songTitle || '');

          setLyricText(d.blackout || d.clearText || !d.showSlidesLayer ? '' : (d.currentText || ''));

        }

      };

    } catch {}

    return () => { try { ch?.close(); } catch {} };

  }, []);



  useEffect(() => {

    const ipc = (window as any).require ? (window as any).require('electron').ipcRenderer : null;

    if (!ipc) return;

    ipc.on('remote-cam-url', (_e: any, u: string) => setRemoteCamUrl(u));

    ipc.on('remote-cam-status', (_e: any, st: { connected: boolean; label: string }) => setRemoteStatus(st));

  }, []);



  async function startCamera(camId = selectedCamId, micId = selectedMicId, withAudio = includeMic) {

    try {

      const prevStream = vidRef.current?.srcObject as MediaStream | null;

      prevStream?.getTracks().forEach((t) => t.stop());



      const constraints: MediaStreamConstraints = {

        video: camId && camId !== 'default' ? { deviceId: { exact: camId } } : true,

        audio: withAudio

          ? (micId && micId !== 'default' ? { deviceId: { exact: micId } } : true)

          : false

      };

      const s = await navigator.mediaDevices.getUserMedia(constraints);

      if (vidRef.current) {

        vidRef.current.srcObject = s;

        await vidRef.current.play();

        await applyOutputDeviceGlobal(audioOutputId);

      }

      setCamOn(true);

      refreshInputs();

    } catch {}

  }



  function stopCamera() {

    const s = vidRef.current?.srcObject as MediaStream | null;

    s?.getTracks().forEach((t) => t.stop());

    if (vidRef.current) vidRef.current.srcObject = null;

    setCamOn(false);

  }



  return (

    <div className="min-h-screen bg-zinc-950 text-white p-5 space-y-4 text-xs">

      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">

        <div>

          <h1 className="font-bold text-sm flex items-center gap-2"><Video className="w-4 h-4 text-rose-400" /> Sanctum Stream · Estudio en Vivo</h1>

          <p className="text-[11px] text-emerald-400 flex items-center gap-1 mt-1"><Radio className="w-3 h-3" /> {directorInfo}</p>

        </div>

        <div className="flex flex-wrap items-center gap-2">

          <AudioOutputSelector storageKey="sanctum_stream_output" value={audioOutputId} onChange={setAudioOutputId} />

          <button

            type="button"

            onClick={() => (camOn ? stopCamera() : startCamera())}

            className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 font-bold flex items-center gap-1"

          >

            <Camera className="w-4 h-4 text-indigo-400" /> {camOn ? 'Detener Fuente' : 'Activar Fuente'}

          </button>

          <button

            type="button"

            onClick={() => setLive((v) => !v)}

            className={'px-4 py-2 rounded-lg font-bold flex items-center gap-1 ' + (live ? 'bg-rose-600' : 'bg-emerald-600')}

          >

            {live ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />} {live ? 'EN VIVO' : 'Iniciar'}

          </button>

        </div>

      </div>



      <div className="grid grid-cols-12 gap-4">

        <div className="col-span-8 bg-black border border-zinc-800 rounded-xl overflow-hidden relative min-h-[400px] flex items-center justify-center">

          <video

            ref={vidRef}

            muted={!includeMic}

            playsInline

            className={'w-full h-full object-cover ' + (camOn ? 'block' : 'hidden')}

          />

          {!camOn && (

            <div className="text-center space-y-2 px-6">

              <div className="text-zinc-400 font-semibold">Monitor de Transmisión Listo</div>

              <div className="text-zinc-500">Elige cámara y micrófono/entrada, o enlaza otro dispositivo por red local.</div>

            </div>

          )}

          {showLyrics && lyricText && (

            <div className="absolute bottom-5 left-6 right-6 z-20 bg-black/75 border border-white/15 rounded-xl px-5 py-3 text-center">

              {songTitle && <div className="text-[10px] uppercase font-bold text-indigo-300">{songTitle}</div>}

              <div className="text-xl md:text-2xl font-bold whitespace-pre-line text-white">{lyricText}</div>

            </div>

          )}

        </div>



        <div className="col-span-4 bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">

          <div className="flex items-center justify-between">

            <span className="font-bold flex items-center gap-1.5"><Camera className="w-4 h-4 text-indigo-400" /> Cámara y Audio Local</span>

            <button type="button" onClick={refreshInputs} className="p-1 rounded bg-zinc-800 hover:bg-zinc-700" title="Actualizar dispositivos">

              <RefreshCw className="w-3.5 h-3.5" />

            </button>

          </div>



          <div className="space-y-1">

            <div className="text-zinc-400">Cámara</div>

            <select

              value={selectedCamId}

              onChange={(e) => {

                setSelectedCamId(e.target.value);

                if (camOn) startCamera(e.target.value, selectedMicId, includeMic);

              }}

              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-zinc-100"

            >

              {videoDevices.length === 0 && <option value="default">Cámara predeterminada</option>}

              {videoDevices.map((d) => (

                <option key={d.deviceId} value={d.deviceId}>{d.label}</option>

              ))}

            </select>

          </div>



          <div className="space-y-1">

            <div className="text-zinc-400 flex items-center gap-1"><Mic className="w-3.5 h-3.5 text-emerald-400" /> Micrófono / Entrada de Audio</div>

            <select

              value={selectedMicId}

              onChange={(e) => {

                setSelectedMicId(e.target.value);

                if (camOn && includeMic) startCamera(selectedCamId, e.target.value, true);

              }}

              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg p-2 text-zinc-100"

            >

              {audioInputs.length === 0 && <option value="default">Entrada de audio predeterminada</option>}

              {audioInputs.map((d) => (

                <option key={d.deviceId} value={d.deviceId}>{d.label}</option>

              ))}

            </select>

          </div>



          <label className="flex justify-between bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">

            <span>Incluir audio de entrada</span>

            <input

              type="checkbox"

              checked={includeMic}

              onChange={(e) => {

                const nextVal = e.target.checked;

                setIncludeMic(nextVal);

                if (camOn) startCamera(selectedCamId, selectedMicId, nextVal);

              }}

            />

          </label>



          <div className="pt-2 border-t border-zinc-800 space-y-1.5">

            <div className="font-bold flex items-center gap-1.5"><Smartphone className="w-4 h-4 text-amber-400" /> Otro Dispositivo (Cámara / Audio LAN)</div>

            <div className="text-zinc-400">Abre este enlace en tu teléfono o tablet en la misma red Wi-Fi/LAN:</div>

            <div className="p-2 rounded bg-zinc-950 border border-zinc-800 font-mono text-emerald-400 break-all">{remoteCamUrl}</div>

            <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg p-2">

              <span className={remoteStatus.connected ? 'text-emerald-400 font-semibold' : 'text-zinc-400'}>

                {remoteStatus.connected ? 'Enlazado: ' + remoteStatus.label : remoteStatus.label}

              </span>

              {remoteStatus.connected && (

                <button

                  type="button"

                  onClick={() => {

                    const ipc = (window as any).require ? (window as any).require('electron').ipcRenderer : null;

                    if (ipc) ipc.send('reset-remote-cam');

                  }}

                  className="px-2 py-0.5 rounded bg-zinc-800 text-[11px]"

                >

                  Desenlazar

                </button>

              )}

            </div>

          </div>



          <div className="pt-2 border-t border-zinc-800 space-y-1.5">

            <div className="font-bold flex items-center gap-1.5"><Subtitles className="w-4 h-4 text-indigo-400" /> Letras para Espectadores</div>

            <label className="flex justify-between bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">

              <span>Mostrar letras en la transmisión</span>

              <input type="checkbox" checked={showLyrics} onChange={(e) => setShowLyrics(e.target.checked)} />

            </label>

          </div>

        </div>

      </div>

    </div>

  );

}

`

  );

});



step('5. Instalando, compilando y empaquetando todas las apps', () => {

  for (const appName of ['keys', 'lyrics', 'stream']) {

    const targetApp = path.join(appsDir, appName);

    console.log('\n--- Procesando apps/' + appName + ' ---');

    runCmd('npm install', targetApp);

    runCmd('npm run build', targetApp);

    runCmd('npm run package:win', targetApp);

  }



  if (fs.existsSync(path.join(directorDir, 'package.json'))) {

    console.log('\n--- Procesando apps/director ---');

    runCmd('npm install', directorDir);

    runCmd('npm run build', directorDir);

    runCmd('npm run package:win', directorDir);

  }

});



console.log('\nTODO COMPLETADO. Revisa las carpetas release en cada app.');