import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as RME } from 'react';
import { AlertOctagon, ChevronLeft, ChevronRight, Moon, Plus, Radio, RotateCcw, Sliders, Sun, Volume2, VolumeX } from 'lucide-react';
import { AudioOutputSelector } from './AudioOutputSelector';
import {
  CHANNEL_HEX, DEFAULT_SONGS, MAX_LAYERS, PAD_NOTES, cloneLayers, createId, createLayer,
  faderPosToDbString, getLayerColor, midiToName, type SnapshotItem, type SongPreset,
  type SynthLayer, type ThemeMode, type ViewMode,
} from './console/constants';
import { consoleEngine } from './console/engine';
import RotaryKnob from './components/RotaryKnob';
import ConsoleFader from './components/ConsoleFader';
import LedMeter from './components/LedMeter';
import Keyboard61 from './components/Keyboard61';
import './console.css';

const PC_OFF: Record<string, number> = { KeyA:0, KeyW:1, KeyS:2, KeyE:3, KeyD:4, KeyF:5, KeyT:6, KeyG:7, KeyY:8, KeyH:9, KeyU:10, KeyJ:11, KeyK:12 };

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try { return localStorage.getItem('keys_console_theme_v1') === 'silver' ? 'silver' : 'dark'; } catch { return 'dark'; }
  });
  const [audioOutputId, setAudioOutputId] = useState(() => {
    try { return localStorage.getItem('audioOut_keys') || 'default'; } catch { return 'default'; }
  });
  const [songs] = useState<SongPreset[]>(DEFAULT_SONGS);
  const [activeSongId, setActiveSongId] = useState('sg1');
  const activeSong = useMemo(() => songs.find((s) => s.id === activeSongId) || songs[0], [songs, activeSongId]);

  const [view, setView] = useState<ViewMode>('MIXER');
  const [patchLock, setPatchLock] = useState(false);
  const [masterVol, setMasterVol] = useState(0.85);
  const [masterTone, setMasterTone] = useState(0.9);
  const [padNote, setPadNote] = useState<string>('G');
  const [droneOn, setDroneOn] = useState(false);
  const [padLevel, setPadLevel] = useState(0.45);
  const [brightness, setBrightness] = useState(43);
  const [shimmer, setShimmer] = useState(0);

  const [layers, setLayers] = useState<SynthLayer[]>(() => [0,1,2,3,4].map((i) => createLayer(i)));
  const [selectedLayerId, setSelectedLayerId] = useState('');
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>(() => []);
  const [activeSnapshotId, setActiveSnapshotId] = useState('');
  const [storeMode, setStoreMode] = useState(false);
  const [spillover, setSpillover] = useState(true);
  const [editSnapId, setEditSnapId] = useState<string | null>(null);
  const [editSnapName, setEditSnapName] = useState('');
  const [sustain, setSustain] = useState(false);
  const [syncText, setSyncText] = useState('Canal sanctum-sync listo');
  const [activeNotes, setActiveNotes] = useState<Set<number>>(() => new Set());
  const [lastEv, setLastEv] = useState({ note: '\u2014', vel: 0 });
  const [midiState, setMidiState] = useState({ supported: false, count: 0 });
  const [kbOct, setKbOct] = useState(4);
  const [notesSize, setNotesSize] = useState(14);
  const [songNotes, setSongNotes] = useState<Record<string, string>>({});

  const sourcesRef = useRef(new Map<number, Set<string>>());
  const pcHeldRef = useRef(new Map<string, number>());
  const layersRef = useRef(layers); layersRef.current = layers;
  const sustainRef = useRef(sustain); sustainRef.current = sustain;
  const bpmRef = useRef(activeSong.bpm); bpmRef.current = activeSong.bpm;
  const octRef = useRef(kbOct); octRef.current = kbOct;
  const syncModeRef = useRef<'params' | 'toggle' | 'snapshot'>('params');

  useEffect(() => { if (!selectedLayerId && layers[0]) setSelectedLayerId(layers[0].id); }, [layers, selectedLayerId]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem('keys_console_theme_v1', theme); } catch {}
  }, [theme]);
  useEffect(() => {
    document.querySelectorAll('audio,video').forEach((el) => {
      const fn = (el as unknown as { setSinkId?: (id: string) => Promise<void> }).setSinkId;
      if (typeof fn === 'function') fn.call(el, audioOutputId).catch(() => {});
    });
    consoleEngine.setSinkId(audioOutputId);
  }, [audioOutputId]);
  useEffect(() => { consoleEngine.setMaster({ volume: masterVol, tone: masterTone }); }, [masterVol, masterTone]);
  useEffect(() => {
    const mode = syncModeRef.current; syncModeRef.current = 'params';
    consoleEngine.syncLayers(layers, { isSnapshot: mode === 'snapshot', spillover, paramsOnly: mode === 'params' });
  }, [layers, spillover]);
  useEffect(() => {
    consoleEngine.setDrone({ enabled: droneOn, padIndex: Math.max(0, PAD_NOTES.indexOf(padNote as (typeof PAD_NOTES)[number])), level: padLevel, brightness, shimmer });
  }, [droneOn, padNote, padLevel, brightness, shimmer]);
  useEffect(() => { if (!sustain) consoleEngine.releaseSustained(); }, [sustain]);
  useEffect(() => {
    let ch: BroadcastChannel | null = null;
    try {
      ch = new BroadcastChannel('sanctum-sync');
      ch.onmessage = (ev) => {
        if (ev.data?.type === 'SONG_SYNC') {
          setSyncText(`Director: ${ev.data.songTitle || 'Cancion'} \u00B7 ${ev.data.key || 'C'} \u00B7 ${ev.data.bpm || 120} BPM`);
        }
      };
    } catch {}
    return () => { try { ch?.close(); } catch {} };
  }, []);

  const noteOn = useCallback((midi: number, vel: number, src: string) => {
    consoleEngine.ensureContext();
    let set = sourcesRef.current.get(midi);
    const wasEmpty = !set || set.size === 0;
    if (!set) { set = new Set(); sourcesRef.current.set(midi, set); }
    set.add(src);
    if (wasEmpty) {
      consoleEngine.noteOn(midi, vel, layersRef.current, bpmRef.current);
      setActiveNotes((p) => { const n = new Set(p); n.add(midi); return n; });
    }
    setLastEv({ note: midiToName(midi), vel: Math.round(vel * 127) });
  }, []);
  const noteOff = useCallback((midi: number, src: string) => {
    const set = sourcesRef.current.get(midi);
    if (!set) return;
    set.delete(src);
    if (set.size === 0) {
      sourcesRef.current.delete(midi);
      consoleEngine.noteOff(midi, sustainRef.current);
      setActiveNotes((p) => { if (!p.has(midi)) return p; const n = new Set(p); n.delete(midi); return n; });
    }
  }, []);

  useEffect(() => {
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && ['INPUT','TEXTAREA','SELECT'].includes(t.tagName);
    const kd = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      if (e.code === 'KeyZ') { setKbOct((o) => Math.max(2, o - 1)); return; }
      if (e.code === 'KeyX') { setKbOct((o) => Math.min(6, o + 1)); return; }
      const off = PC_OFF[e.code];
      if (off !== undefined) {
        const m = (octRef.current + 1) * 12 + off;
        pcHeldRef.current.set(e.code, m); noteOn(m, 0.82, `kb-${e.code}`);
      }
    };
    const ku = (e: KeyboardEvent) => {
      const m = pcHeldRef.current.get(e.code);
      if (m !== undefined) { pcHeldRef.current.delete(e.code); noteOff(m, `kb-${e.code}`); }
    };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  }, [noteOn, noteOff]);

  useEffect(() => {
    const nav = navigator as Navigator & { requestMIDIAccess?: () => Promise<{ inputs: { values(): IterableIterator<{ onmidimessage: ((e: { data: Uint8Array | null }) => void) | null }> }; onstatechange: (() => void) | null }> };
    if (typeof nav.requestMIDIAccess !== 'function') return undefined;
    let access: Awaited<ReturnType<NonNullable<typeof nav.requestMIDIAccess>>> | null = null;
    const onMsg = (e: { data: Uint8Array | null }) => {
      if (!e.data || e.data.length < 3) return;
      const [st, d1, d2] = e.data; const cmd = st & 0xf0;
      if (cmd === 0x90 && d2 > 0) noteOn(d1, d2 / 127, 'midi');
      else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) noteOff(d1, 'midi');
      else if (cmd === 0xb0 && d1 === 64) setSustain(d2 >= 64);
    };
    const bind = () => {
      if (!access) return;
      const ins = Array.from(access.inputs.values());
      ins.forEach((inp) => { inp.onmidimessage = onMsg; });
      setMidiState({ supported: true, count: ins.length });
    };
    nav.requestMIDIAccess().then((a) => { access = a; bind(); a.onstatechange = bind; }).catch(() => setMidiState({ supported: true, count: 0 }));
    return () => { if (access) { access.onstatechange = null; Array.from(access.inputs.values()).forEach((i) => { i.onmidimessage = null; }); } };
  }, [noteOn, noteOff]);

  const patchLayer = useCallback((id: string, p: Partial<SynthLayer>, mode: 'params' | 'toggle' = 'params') => {
    syncModeRef.current = mode;
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...p } : l)));
  }, []);
  const toggleMod = (layerId: string, modId: string) => {
    syncModeRef.current = 'params';
    setLayers((prev) => prev.map((l) => l.id === layerId ? { ...l, modules: l.modules.map((m) => m.id === modId ? { ...m, active: !m.active } : m) } : l));
  };
  const addLayer = () => {
    if (layers.length >= MAX_LAYERS) return;
    const nl = createLayer(layers.length);
    setLayers((p) => [...p, nl]); setSelectedLayerId(nl.id);
  };
  const dupLayer = (l: SynthLayer) => {
    if (layers.length >= MAX_LAYERS) return;
    const copy: SynthLayer = { ...cloneLayers([l])[0], id: createId('layer'), name: `${l.name} +` };
    setLayers((p) => { const idx = p.findIndex((x) => x.id === l.id); const n = [...p]; n.splice(idx + 1, 0, copy); return n; });
    setSelectedLayerId(copy.id);
  };
  const delLayer = (id: string) => {
    if (layers.length <= 1) return;
    syncModeRef.current = 'toggle';
    setLayers((p) => p.filter((l) => l.id !== id));
  };
  const panic = () => {
    sourcesRef.current.clear(); pcHeldRef.current.clear(); setActiveNotes(new Set());
    consoleEngine.allNotesOff(); setDroneOn(false);
  };
  const saveNewSnapshot = () => {
    const snap: SnapshotItem = { id: createId('snap'), name: `S${snapshots.length + 1} ${activeSong.key}`, layers: cloneLayers(layers) };
    setSnapshots((p) => [...p, snap]); setActiveSnapshotId(snap.id); setStoreMode(false);
  };
  const handleSnapClick = (snap: SnapshotItem, e: RME<HTMLButtonElement>) => {
    if (storeMode || e.shiftKey) {
      setSnapshots((p) => p.map((s) => s.id === snap.id ? { ...s, layers: cloneLayers(layers) } : s));
      setActiveSnapshotId(snap.id); setStoreMode(false); return;
    }
    const next = cloneLayers(snap.layers);
    syncModeRef.current = 'snapshot';
    consoleEngine.syncLayers(next, { isSnapshot: true, spillover });
    setLayers(next); setActiveSnapshotId(snap.id);
  };

  const selLayer = layers.find((l) => l.id === selectedLayerId) || layers[0];
  const hasSolo = layers.some((l) => l.solo);
  const getML = useCallback(() => consoleEngine.getMasterAnalysers().left, []);
  const getMR = useCallback(() => consoleEngine.getMasterAnalysers().right, []);
  const getDA = useCallback(() => consoleEngine.getDroneAnalyser(), []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="tb-g">
          {/* LOGO ORIGINAL PRESERVADO INTACTO */}
          <div className="brand-keep font-bold tracking-tight text-sm flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500 inline-block" />
            <span>sanctum keys</span>
          </div>
          <div className="oled oled-c tabular">
            <span className="oled-d">IN</span><strong>{activeSong.key}</strong>
            <span className="oled-d">|</span>
            <span className="oled-d">NXT</span><strong>{activeSong.nextKey}</strong>
            <span className="oled-d">|</span><span>{activeSong.bpm} BPM</span>
          </div>
          <div className="oled oled-c tabular">
            <span className="oled-dot" data-on={midiState.count > 0 ? '1' : '0'} />
            <span>{midiState.count > 0 ? `MIDI ${midiState.count}` : midiState.supported ? 'MIDI' : 'KEY/PTR'}</span>
            <span className="oled-d">|</span><span>{lastEv.note} V{String(lastEv.vel).padStart(3, '0')}</span>
          </div>
        </div>

        <nav className="view-sw" aria-label="Vistas">
          {(['MIXER', 'STAGE', 'NOTES'] as const).map((v) => (
            <button key={v} type="button" className={`seg-btn ${view === v ? 'is-on' : ''}`} onClick={() => setView(v)}>{v}</button>
          ))}
        </nav>

        <div className="tb-g">
          <button type="button" className={`c-btn ${patchLock ? 'is-on' : ''}`} onClick={() => setPatchLock((v) => !v)}>LOCK</button>
          <button type="button" className={`c-btn ${sustain ? 'is-arm' : ''}`} onClick={() => setSustain((v) => !v)}>SUST</button>
          <div className="audio-slot">
            <AudioOutputSelector storageKey="audioOut_keys" value={audioOutputId} onChange={setAudioOutputId} label="Salida" />
          </div>
          <button type="button" className="c-btn" onClick={() => setTheme((t) => t === 'dark' ? 'silver' : 'dark')} title="Cambiar Dark / Studio Silver">
            {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button type="button" className="c-btn is-dn" onClick={panic}><AlertOctagon size={13} /> PANIC</button>
        </div>
      </header>

      <div className="cabin">
        <aside className="left-rack">
          <section className="rack-mod setlist-mod">
            <div className="mod-hd"><span className="mod-tt">KEYS AT CHURCH</span><span className="oled oled-t tabular">{songs.length}</span></div>
            <div className="oled sync-oled"><Radio size={11} /><span>{syncText}</span></div>
            <div className="set-items">
              {songs.map((s) => (
                <button key={s.id} type="button" className={`set-row ${s.id === activeSong.id ? 'is-on' : ''}`}
                  onClick={() => { if (!patchLock) setActiveSongId(s.id); }}>
                  <span className="set-ti">{s.title}</span>
                  <span className="set-me tabular">{s.key} {'\u2192'} {s.nextKey} {'\u00B7'} {s.bpm} BPM</span>
                </button>
              ))}
            </div>
            <div className="set-ft">
              <button type="button" className="c-btn" onClick={() => { const i = songs.findIndex((s) => s.id === activeSong.id); if (i > 0) setActiveSongId(songs[i - 1].id); }}>
                <ChevronLeft size={13} /> Prev
              </button>
              <button type="button" className="c-btn is-ac" disabled={layers.length >= MAX_LAYERS} onClick={addLayer}><Plus size={12} /> Capa</button>
              <button type="button" className="c-btn" onClick={() => { const i = songs.findIndex((s) => s.id === activeSong.id); if (i >= 0 && i < songs.length - 1) setActiveSongId(songs[i + 1].id); }}>
                Next <ChevronRight size={13} />
              </button>
            </div>
          </section>

          <section className="rack-mod">
            <div className="mod-hd">
              <span className="mod-tt">DRONE PAD ({padNote})</span>
              <button type="button" className={`pill ${droneOn ? 'is-on' : ''}`} onClick={() => { consoleEngine.ensureContext(); setDroneOn((v) => !v); }}>{droneOn ? 'ON' : 'OFF'}</button>
            </div>
            <div className="drone-keys">
              {PAD_NOTES.map((n) => (
                <button key={n} type="button" className={`dk-btn ${padNote === n ? 'is-on' : ''}`} onClick={() => setPadNote(n)}>{n}</button>
              ))}
            </div>
            <div className="drone-knobs">
              <RotaryKnob label="LVL" size={38} value={padLevel} defaultValue={0.45} onChange={setPadLevel} format={(v) => `${Math.round(v * 100)}%`} />
              <RotaryKnob label="BRT" size={38} min={0} max={100} value={brightness} defaultValue={43} onChange={(v) => setBrightness(Math.round(v))} format={(v) => `${Math.round(v)}%`} />
              <RotaryKnob label="SHIM" size={38} min={0} max={100} value={shimmer} defaultValue={0} onChange={(v) => setShimmer(Math.round(v))} format={(v) => `${Math.round(v)}%`} />
            </div>
            <div className="drone-m"><span className="oled oled-t tabular">{padNote}</span><LedMeter getAnalyser={getDA} orientation="horizontal" /></div>
          </section>
        </aside>

        <main className="center">
          {view === 'MIXER' && (
            <>
              <div className="mix-bar">
                <div className="oled oled-c tabular">CAPAS {String(layers.length).padStart(2, '0')} / {MAX_LAYERS}</div>
                <span style={{ fontFamily: 'var(--f-mono)', fontSize: 11, color: 'var(--mu)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{activeSong.title}</span>
                <div className="tb-g">
                  <span className="oled oled-c tabular" title="Octava PC (Z / X)">OCT C{kbOct}</span>
                  <button type="button" className="c-btn is-ac" disabled={layers.length >= MAX_LAYERS} onClick={addLayer}><Plus size={12} /> ADD LAYER</button>
                </div>
              </div>
              <div className="mix-deck">
                <div className="mix-scroll">
                  {layers.map((l, idx) => {
                    const col = CHANNEL_HEX[getLayerColor(l, idx)];
                    const dim = hasSolo ? !l.solo || l.muted : l.muted;
                    return (
                      <article key={l.id} className={`strip ${l.id === selLayer?.id ? 'is-sel' : ''} ${dim ? 'is-dim' : ''}`} onClick={() => setSelectedLayerId(l.id)}>
                        <div className="st-top">
                          <span className="st-num tabular" style={{ borderTopColor: col }}>{String(idx + 1).padStart(2, '0')}</span>
                          <span className="st-zone tabular">{midiToName(l.minNote)}-{midiToName(l.maxNote)}</span>
                          <div style={{ display: 'flex', gap: 2 }}>
                            <button type="button" className="tiny-op" disabled={layers.length >= MAX_LAYERS} onClick={(e) => { e.stopPropagation(); dupLayer(l); }} title="Duplicar">+</button>
                            <button type="button" className="tiny-op" disabled={layers.length <= 1} onClick={(e) => { e.stopPropagation(); delLayer(l.id); }} title="Quitar">{'\u00D7'}</button>
                          </div>
                        </div>
                        <input type="text" className="st-name" value={l.name} onClick={(e) => e.stopPropagation()} onChange={(e) => patchLayer(l.id, { name: e.target.value })} />
                        <div className="st-mods">
                          {l.modules.map((m) => (
                            <button key={m.id} type="button" className={`mod-btn ${m.active ? 'is-on' : ''}`} onClick={(e) => { e.stopPropagation(); toggleMod(l.id, m.id); }}>
                              <div className="mod-sl">{m.slot}</div>
                              <div className="mod-nm">{m.name}</div>
                            </button>
                          ))}
                        </div>
                        <div className="st-eq">
                          <RotaryKnob label="HI" size={30} min={-12} max={12} defaultValue={0} bipolar value={l.highDb} onChange={(v) => patchLayer(l.id, { highDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />
                          <RotaryKnob label="MID" size={30} min={-12} max={12} defaultValue={0} bipolar value={l.midDb} onChange={(v) => patchLayer(l.id, { midDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />
                          <RotaryKnob label="LOW" size={30} min={-12} max={12} defaultValue={0} bipolar value={l.lowDb} onChange={(v) => patchLayer(l.id, { lowDb: Math.round(v) })} format={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`} />
                          <RotaryKnob label="REV" size={30} defaultValue={0.35} value={l.reverbMix} onChange={(v) => patchLayer(l.id, { reverbMix: v })} format={(v) => `${Math.round(v * 100)}`} />
                        </div>
                        <div className="st-ms">
                          <button type="button" className={`ms-btn is-m ${l.muted ? 'is-on' : ''}`} onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { muted: !l.muted }, 'toggle'); }}>
                            {l.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
                          </button>
                          <button type="button" className={`ms-btn is-s ${l.solo ? 'is-on' : ''}`} onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { solo: !l.solo }, 'toggle'); }}>S</button>
                          <button type="button" className="ms-btn" title="Reset EQ a 0 dB" onClick={(e) => { e.stopPropagation(); patchLayer(l.id, { lowDb: 0, midDb: 0, highDb: 0 }); }}><RotateCcw size={10} /></button>
                        </div>
                        <div className="st-fader">
                          <ConsoleFader label={`${l.name} Level`} value={l.volume} defaultValue={0.8} onChange={(v) => patchLayer(l.id, { volume: v })} />
                          <LedMeter getAnalyser={() => consoleEngine.getLayerAnalyser(l.id)} />
                        </div>
                        <div className="oled st-db tabular">{faderPosToDbString(l.volume)}</div>
                      </article>
                    );
                  })}
                </div>
                <aside className="master">
                  <div className="master-hd">MASTER</div>
                  <RotaryKnob label="TONE" size={38} value={masterTone} defaultValue={0.9} onChange={setMasterTone} format={(v) => `${Math.round(v * 100)}`} />
                  <div className="st-fader">
                    <ConsoleFader label="Master" value={masterVol} defaultValue={0.85} onChange={setMasterVol} />
                    <div className="st-stereo"><LedMeter getAnalyser={getML} /><LedMeter getAnalyser={getMR} /></div>
                  </div>
                  <div className="oled st-db tabular">{faderPosToDbString(masterVol)}</div>
                </aside>
              </div>
            </>
          )}

          {view === 'STAGE' && (
            <div className="stage-v">
              <div className="stage-ban">
                <div>
                  <div style={{ fontFamily: 'var(--f-mono)', fontSize: 10, letterSpacing: '.14em', color: 'var(--ac)' }}>TEMA EN ESCENA</div>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>{activeSong.title}</div>
                </div>
                <div className="tb-g">
                  <div className="oled oled-c tabular" style={{ height: 40 }}><span>{lastEv.note}</span><span className="oled-d">V{lastEv.vel}</span></div>
                  <button type="button" className={`c-btn ${droneOn ? 'is-arm' : ''}`} style={{ height: 40 }} onClick={() => { consoleEngine.ensureContext(); setDroneOn((v) => !v); }}>
                    DRONE {padNote} {droneOn ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>
              <div className="stage-grid">
                {layers.map((l, i) => {
                  const live = hasSolo ? l.solo && !l.muted : !l.muted;
                  return (
                    <div key={l.id} className={`stage-card ${live ? '' : 'is-off'}`} style={{ borderLeftColor: CHANNEL_HEX[getLayerColor(l, i)] }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700 }}>{l.name}</div>
                          <div className="set-me tabular">{midiToName(l.minNote)}{'\u2013'}{midiToName(l.maxNote)} {'\u00B7'} {faderPosToDbString(l.volume)}</div>
                        </div>
                        <button type="button" className={`pill ${live ? 'is-on' : ''}`} onClick={() => patchLayer(l.id, { muted: !l.muted }, 'toggle')}>{live ? 'ON' : 'MUTE'}</button>
                      </div>
                      <input type="range" min={0} max={1} step={0.01} value={l.volume} style={{ width: '100%', accentColor: 'var(--ac)' }} onChange={(e) => patchLayer(l.id, { volume: parseFloat(e.target.value) })} />
                      <LedMeter getAnalyser={() => consoleEngine.getLayerAnalyser(l.id)} orientation="horizontal" />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {view === 'NOTES' && selLayer && (
            <div className="notes-v">
              <div className="notes-insp">
                <Sliders size={14} style={{ color: 'var(--ac)' }} />
                <select className="notes-in" value={selLayer.id} onChange={(e) => setSelectedLayerId(e.target.value)}>
                  {layers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
                <span className="oled oled-c tabular">TRANS {selLayer.transposeSemitones > 0 ? '+' : ''}{selLayer.transposeSemitones} st</span>
                <button type="button" className="c-btn" onClick={() => patchLayer(selLayer.id, { transposeSemitones: Math.max(-24, selLayer.transposeSemitones - 1) })}>-1</button>
                <button type="button" className="c-btn" onClick={() => patchLayer(selLayer.id, { transposeSemitones: 0 })}>0</button>
                <button type="button" className="c-btn" onClick={() => patchLayer(selLayer.id, { transposeSemitones: Math.min(24, selLayer.transposeSemitones + 1) })}>+1</button>
                <input type="text" className="notes-in" placeholder="SF2 / SoundFont..." value={selLayer.sf2Name || ''} onChange={(e) => patchLayer(selLayer.id, { sf2Name: e.target.value || null })} />
                <span className="oled oled-c tabular">RANGO {midiToName(selLayer.minNote)}{'\u2013'}{midiToName(selLayer.maxNote)}</span>
                <div className="tb-g" style={{ marginLeft: 'auto' }}>
                  <button type="button" className="c-btn" onClick={() => setNotesSize((s) => Math.max(12, s - 1))}>A-</button>
                  <span className="oled oled-c tabular">{notesSize}px</span>
                  <button type="button" className="c-btn" onClick={() => setNotesSize((s) => Math.min(24, s + 1))}>A+</button>
                </div>
              </div>
              <textarea className="notes-ed" style={{ fontSize: `${notesSize}px` }} placeholder={`Notas y acordes para ${activeSong.title}...`}
                value={songNotes[activeSong.id] || ''} onChange={(e) => setSongNotes((p) => ({ ...p, [activeSong.id]: e.target.value }))} spellCheck={false} />
            </div>
          )}
        </main>
      </div>

      <section className="snap-bar" aria-label="Snapshots">
        <span className="mod-tt">SNAPSHOTS</span>
        <button type="button" className="c-btn is-ac" onClick={saveNewSnapshot}><Plus size={11} /> SAVE</button>
        <button type="button" className={`c-btn ${storeMode ? 'is-on' : ''}`} onClick={() => setStoreMode((v) => !v)} title="Sobrescribir slot">{storeMode ? 'ELIGE SLOT' : 'STORE'}</button>
        <div className="snap-slots">
          {snapshots.map((sn) => editSnapId === sn.id ? (
            <input key={sn.id} autoFocus className="notes-in" style={{ width: 96 }} value={editSnapName} onChange={(e) => setEditSnapName(e.target.value)}
              onBlur={() => { if (editSnapName.trim()) setSnapshots((p) => p.map((s) => s.id === sn.id ? { ...s, name: editSnapName.trim() } : s)); setEditSnapId(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { if (editSnapName.trim()) setSnapshots((p) => p.map((s) => s.id === sn.id ? { ...s, name: editSnapName.trim() } : s)); setEditSnapId(null); } if (e.key === 'Escape') setEditSnapId(null); }} />
          ) : (
            <span key={sn.id} style={{ display: 'inline-flex' }}>
              <button type="button" className={`snap-btn ${activeSnapshotId === sn.id ? 'is-on' : ''}`} onClick={(e) => handleSnapClick(sn, e)}
                onDoubleClick={() => { setEditSnapId(sn.id); setEditSnapName(sn.name); }} title="Doble clic: renombrar | Shift+Clic: sobrescribir">
                <span className="snap-led" /><span>{sn.name}</span>
              </button>
              <button type="button" className="snap-del" onClick={() => setSnapshots((p) => p.filter((s) => s.id !== sn.id))}>{'\u00D7'}</button>
            </span>
          ))}
        </div>
        <button type="button" className={`pill ${spillover ? 'is-on' : ''}`} onClick={() => setSpillover((v) => !v)}>SPILLOVER {spillover ? 'ON' : 'OFF'}</button>
      </section>

      <Keyboard61 activeNotes={activeNotes} layers={layers} selectedLayerId={selLayer?.id || ''} onSelectLayer={setSelectedLayerId}
        onUpdateZone={(id, min, max) => patchLayer(id, { minNote: min, maxNote: max })} onNoteOn={noteOn} onNoteOff={noteOff} />
    </div>
  );
}
export default App;