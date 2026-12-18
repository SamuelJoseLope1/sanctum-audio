import React, { useEffect, useRef, useState } from 'react';
import {
  X, Sparkles, Upload, RefreshCw, Plus, Trash2, Check,
  Sliders, Music, AlertCircle, Activity
} from 'lucide-react';
import {
  AnalysisResult, DetectedSection, KEY_ROOTS,
  analyzeAudioFiles, formatKeySolfege
} from './audioAnalyzer';

interface SequenceAnalyzerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialAnalysis: AnalysisResult | null;
  hasCurrentLocalSong: boolean;
  onReanalyzeCurrent: (sensitivity: number) => AnalysisResult | null;
  onApply: (data: {
    title: string;
    artist: string;
    bpm: number;
    originalKey: string;
    timeSignature: string;
    sections: DetectedSection[];
    analysis: AnalysisResult | null;
    files?: File[];
  }) => Promise<void> | void;
}

const SECTION_PRESETS = ['INTRO', 'VERSO 1', 'PRE-CORO', 'CORO', 'VERSO 2', 'PUENTE', 'INSTRUMENTAL', 'TAG', 'OUTRO'];

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;
}

export const SequenceAnalyzerModal: React.FC<SequenceAnalyzerModalProps> = ({
  isOpen,
  onClose,
  initialAnalysis,
  hasCurrentLocalSong,
  onReanalyzeCurrent,
  onApply
}) => {
  const [mode, setMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('Secuencia Local');
  const [bpm, setBpm] = useState(120);
  const [originalKey, setOriginalKey] = useState('C');
  const [timeSignature, setTimeSignature] = useState('4/4');
  const [sections, setSections] = useState<DetectedSection[]>([]);
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [sensitivity, setSensitivity] = useState(0.55);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const hydrateFromResult = (res: AnalysisResult) => {
    setAnalysis(res);
    setTitle(res.title || 'Secuencia Local');
    setArtist(res.artist || 'Secuencia Local');
    setBpm(res.bpm || 120);
    setOriginalKey(res.originalKey || 'C');
    setTimeSignature(res.timeSignature || '4/4');
    setSections((res.sections || []).map((s) => ({ ...s })));
    setDurationSeconds(res.durationSeconds || 0);
  };

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setPendingFiles(null);
    if (initialAnalysis) {
      hydrateFromResult(initialAnalysis);
      setMode(initialAnalysis.mode || 'AUTO');
    } else if (hasCurrentLocalSong) {
      const res = onReanalyzeCurrent(sensitivity);
      if (res) hydrateFromResult(res);
    }
  }, [isOpen, initialAnalysis]);

  if (!isOpen) return null;

  const runAnalysisOnFiles = async (files: File[], sens = sensitivity) => {
    if (!files.length) return;
    setError('');
    setPendingFiles(files);
    if (mode === 'MANUAL') {
      // Aun en modo manual extraemos duracion/titulo rapido o dejamos editar al usuario
      setIsBusy(true);
      try {
        const res = await analyzeAudioFiles(files, sens);
        setDurationSeconds(res.durationSeconds);
        if (!title) setTitle(res.title);
        setAnalysis(res);
        if (!sections.length) setSections(res.sections.map((s) => ({ ...s })));
      } catch (err: any) {
        setError('No se pudo leer el audio seleccionado: ' + (err?.message || err));
      } finally {
        setIsBusy(false);
      }
      return;
    }

    setIsBusy(true);
    try {
      const res = await analyzeAudioFiles(files, sens);
      hydrateFromResult(res);
    } catch (err: any) {
      setError('Error analizando el audio: ' + (err?.message || err));
    } finally {
      setIsBusy(false);
    }
  };

  const handleFilePick = (list: FileList | null) => {
    if (!list || !list.length) return;
    const files = Array.from(list);
    runAnalysisOnFiles(files, sensitivity);
  };

  const handleReanalyze = async () => {
    setError('');
    if (pendingFiles && pendingFiles.length) {
      await runAnalysisOnFiles(pendingFiles, sensitivity);
      return;
    }
    if (hasCurrentLocalSong) {
      const res = onReanalyzeCurrent(sensitivity);
      if (res) hydrateFromResult(res);
    } else {
      setError('Primero sube una secuencia o stems para analizar.');
    }
  };

  const handleAddSection = () => {
    const lastEnd = sections.length ? sections[sections.length - 1].endTime : 0;
    const maxEnd = durationSeconds > lastEnd + 4 ? Math.round(durationSeconds) : lastEnd + 16;
    setSections((prev) => [
      ...prev,
      { id: `sec-ed-${Date.now()}`, name: 'CORO', startTime: Math.round(lastEnd), endTime: maxEnd, energy: 0.7 }
    ]);
  };

  const handleUpdateSection = (idx: number, patch: Partial<DetectedSection>) => {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleRemoveSection = (idx: number) => {
    setSections((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleConfirm = async () => {
    if (!pendingFiles?.length && !hasCurrentLocalSong) {
      setError('Selecciona al menos un archivo de audio (MP3/WAV/M4A/OGG/FLAC).');
      return;
    }
    setIsApplying(true);
    try {
      const cleanSections = [...sections]
        .filter((s) => Number(s.endTime) > Number(s.startTime))
        .sort((a, b) => a.startTime - b.startTime);

      await onApply({
        title: title.trim() || 'Secuencia Local',
        artist: artist.trim() || 'Secuencia Local',
        bpm: Math.max(40, Math.min(220, Math.round(Number(bpm) || 120))),
        originalKey: originalKey || 'C',
        timeSignature: timeSignature || '4/4',
        sections: cleanSections,
        analysis: analysis ? { ...analysis, title, artist, bpm, originalKey, timeSignature, sections: cleanSections, mode } : null,
        files: pendingFiles || undefined
      });
      onClose();
    } catch (err: any) {
      setError('No se pudo aplicar la secuencia: ' + (err?.message || err));
    } finally {
      setIsApplying(false);
    }
  };

  const allKeys = KEY_ROOTS.flatMap((r) => [r, `${r}m`]);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[90vh] sanctum-panel rounded-2xl border border-slate-700/60 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800/80 flex items-center justify-between bg-[#0c101c]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-pink-600 flex items-center justify-center shadow-[0_0_18px_rgba(244,63,94,0.4)]">
              <Sparkles className="w-4.5 h-4.5 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide text-white uppercase">
                Analizador de Secuencias
              </h2>
              <p className="text-[11px] text-zinc-400">
                Detecta BPM, tonalidad, compás y secciones — o ingrésalos manualmente si ya los conoces
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#161d2e] hover:bg-rose-500/20 border border-slate-700/60 flex items-center justify-center text-zinc-400 hover:text-white transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto sanctum-scroll p-5 space-y-4">
          {/* Modo Auto vs Manual + Subida */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl sanctum-inset p-1 border border-slate-700/50">
              <button
                onClick={() => setMode('AUTO')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  mode === 'AUTO'
                    ? 'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Activity className="w-3.5 h-3.5" /> Auto-detectar (Audio)
              </button>
              <button
                onClick={() => setMode('MANUAL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                  mode === 'MANUAL'
                    ? 'bg-slate-700 text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" /> Ingresar manual
              </button>
            </div>

            <div className="flex items-center gap-2">
              {(pendingFiles?.length || hasCurrentLocalSong) && (
                <button
                  onClick={handleReanalyze}
                  disabled={isBusy}
                  className="px-3 py-1.5 rounded-lg bg-[#182034] hover:bg-slate-800 border border-slate-700/70 text-[11px] font-bold text-cyan-300 flex items-center gap-1.5 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                  Re-analizar
                </button>
              )}
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-rose-500/20 to-pink-500/20 hover:from-rose-500/35 hover:to-pink-500/35 border border-rose-500/50 text-[11px] font-bold text-rose-200 flex items-center gap-1.5 transition"
              >
                <Upload className="w-3.5 h-3.5" /> Subir secuencia / stems
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  handleFilePick(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Zona Drop */}
          <div
            onDragOver={(e) => { e.preventDefault(); }}
            onDrop={(e) => {
              e.preventDefault();
              handleFilePick(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl border border-dashed border-slate-700/80 hover:border-rose-500/60 bg-[#0b0f1b] px-4 py-3 text-center cursor-pointer transition"
          >
            <div className="flex items-center justify-center gap-2 text-xs text-zinc-300">
              <Music className="w-4 h-4 text-rose-400" />
              {isBusy ? (
                <span className="font-semibold text-amber-300">Analizando audio (BPM, tonalidad, compás y secciones)...</span>
              ) : pendingFiles?.length ? (
                <span>
                  <strong className="text-white">{pendingFiles.length} archivo(s)</strong> listo(s) — {fmtTime(durationSeconds)} · clic para cambiar
                </span>
              ) : hasCurrentLocalSong ? (
                <span>
                  Analizando la secuencia cargada ({fmtTime(durationSeconds)}) — o arrastra nuevos stems aquí
                </span>
              ) : (
                <span>Arrastra aquí tus stems (Click, Drums, Keys...) o un MP3/WAV estéreo</span>
              )}
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Hints del nombre del archivo si existen */}
          {analysis?.filenameHints && (analysis.filenameHints.bpm || analysis.filenameHints.key || analysis.filenameHints.timeSignature) && (
            <div className="px-3 py-2 rounded-lg bg-sky-500/10 border border-sky-500/30 text-[11px] text-sky-200 flex flex-wrap items-center gap-2">
              <span className="font-bold">Pistas en el nombre del archivo:</span>
              {analysis.filenameHints.bpm && (
                <button
                  onClick={() => setBpm(analysis.filenameHints.bpm!)}
                  className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 font-semibold"
                >
                  Usar {analysis.filenameHints.bpm} BPM
                </button>
              )}
              {analysis.filenameHints.key && (
                <button
                  onClick={() => setOriginalKey(analysis.filenameHints.key!)}
                  className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 font-semibold"
                >
                  Usar {analysis.filenameHints.key} ({formatKeySolfege(analysis.filenameHints.key)})
                </button>
              )}
              {analysis.filenameHints.timeSignature && (
                <button
                  onClick={() => setTimeSignature(analysis.filenameHints.timeSignature!)}
                  className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 font-semibold"
                >
                  Usar {analysis.filenameHints.timeSignature}
                </button>
              )}
            </div>
          )}

          {/* Titulo & Artista */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Título de la canción
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Way Maker"
                className="w-full px-3 py-2 rounded-lg sanctum-inset text-sm text-white focus:outline-none focus:border-rose-500/60"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                Artista / Ministerio
              </label>
              <input
                type="text"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Ej. Sinach / Local"
                className="w-full px-3 py-2 rounded-lg sanctum-inset text-sm text-white focus:outline-none focus:border-rose-500/60"
              />
            </div>
          </div>

          {/* Tarjetas BPM / TONALIDAD / COMPAS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* BPM */}
            <div className="rounded-xl bg-[#0d1220] border border-slate-800/90 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-rose-300">Tempo (BPM)</span>
                {analysis && mode === 'AUTO' && (
                  <span className="text-[9.5px] font-bold text-emerald-400">{analysis.bpmConfidence}% conf.</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={40}
                  max={220}
                  value={bpm}
                  onChange={(e) => setBpm(parseInt(e.target.value, 10) || 120)}
                  className="w-full px-2.5 py-1.5 rounded-lg sanctum-inset text-lg font-extrabold text-white tabular-nums focus:outline-none"
                />
                <button
                  onClick={() => setBpm((v) => Math.max(40, Math.round(v / 2)))}
                  className="px-2 py-2 rounded-lg bg-[#1a2236] hover:bg-slate-700 text-[10px] font-bold text-zinc-200"
                  title="Mitad de tempo"
                >÷2</button>
                <button
                  onClick={() => setBpm((v) => Math.min(220, Math.round(v * 2)))}
                  className="px-2 py-2 rounded-lg bg-[#1a2236] hover:bg-slate-700 text-[10px] font-bold text-zinc-200"
                  title="Doble tempo"
                >×2</button>
              </div>
              {analysis?.bpmCandidates && analysis.bpmCandidates.length > 1 && mode === 'AUTO' && (
                <div className="flex flex-wrap gap-1">
                  {analysis.bpmCandidates.map((c) => (
                    <button
                      key={c}
                      onClick={() => setBpm(c)}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                        bpm === c
                          ? 'bg-rose-500/25 border-rose-500/60 text-rose-200'
                          : 'bg-[#141a2b] border-slate-700/60 text-zinc-400 hover:text-white'
                      }`}
                    >{c}</button>
                  ))}
                </div>
              )}
              {analysis && mode === 'AUTO' && (
                <div className="text-[9.5px] text-zinc-500 truncate" title={analysis.bpmSource}>
                  Fuente: {analysis.bpmSource}
                </div>
              )}
            </div>

            {/* TONALIDAD */}
            <div className="rounded-xl bg-[#0d1220] border border-slate-800/90 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">Tonalidad</span>
                {analysis && mode === 'AUTO' && (
                  <span className="text-[9.5px] font-bold text-emerald-400">{analysis.keyConfidence}% conf.</span>
                )}
              </div>
              <select
                value={originalKey}
                onChange={(e) => setOriginalKey(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg sanctum-inset text-base font-extrabold text-white focus:outline-none"
              >
                {allKeys.map((k) => (
                  <option key={k} value={k} className="bg-[#0b0f1a]">
                    {k} — {formatKeySolfege(k)}
                  </option>
                ))}
              </select>
              {analysis?.keyCandidates && analysis.keyCandidates.length > 0 && mode === 'AUTO' && (
                <div className="flex flex-wrap gap-1">
                  {analysis.keyCandidates.map((c) => (
                    <button
                      key={c.key}
                      onClick={() => setOriginalKey(c.key)}
                      className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${
                        originalKey === c.key
                          ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                          : 'bg-[#141a2b] border-slate-700/60 text-zinc-400 hover:text-white'
                      }`}
                    >{c.key}</button>
                  ))}
                </div>
              )}
              {analysis && mode === 'AUTO' && (
                <div className="text-[9.5px] text-zinc-500 truncate" title={analysis.keySource}>
                  Fuente: {analysis.keySource}
                </div>
              )}
            </div>

            {/* COMPAS */}
            <div className="rounded-xl bg-[#0d1220] border border-slate-800/90 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">Compás</span>
                {analysis && mode === 'AUTO' && (
                  <span className="text-[9.5px] font-bold text-emerald-400">{analysis.timeSigConfidence}% conf.</span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {['4/4', '3/4', '6/8', '2/4'].map((ts) => (
                  <button
                    key={ts}
                    onClick={() => setTimeSignature(ts)}
                    className={`py-2 rounded-lg text-xs font-extrabold border transition ${
                      timeSignature === ts
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                        : 'bg-[#141a2b] border-slate-700/60 text-zinc-400 hover:text-white'
                    }`}
                  >{ts}</button>
                ))}
              </div>
            </div>
          </div>

          {/* EDITOR DE SECCIONES */}
          <div className="rounded-xl bg-[#0d1220] border border-slate-800/90 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-200">
                  Secciones ({sections.length})
                </span>
                {mode === 'AUTO' && (
                  <label className="flex items-center gap-2 text-[10px] text-zinc-400">
                    Sensibilidad
                    <input
                      type="range"
                      min={0.15}
                      max={0.95}
                      step={0.05}
                      value={sensitivity}
                      onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                      className="w-24 accent-rose-500"
                    />
                  </label>
                )}
              </div>
              <button
                onClick={handleAddSection}
                className="px-2.5 py-1 rounded-lg bg-[#1a2236] hover:bg-rose-500/20 border border-slate-700/70 text-[10px] font-bold text-zinc-200 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Añadir sección
              </button>
            </div>

            {sections.length === 0 ? (
              <div className="text-xs text-zinc-500 py-3 text-center">
                Sin secciones definidas. Sube un audio para detectarlas o añádelas manualmente.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-52 overflow-y-auto sanctum-scroll pr-1">
                {sections.map((sec, idx) => (
                  <div
                    key={sec.id}
                    className="grid grid-cols-[minmax(0,1.4fr)_86px_86px_54px_32px] gap-2 items-center bg-[#090d18] border border-slate-800/80 rounded-lg p-1.5"
                  >
                    <input
                      list="sanctum-section-presets"
                      value={sec.name}
                      onChange={(e) => handleUpdateSection(idx, { name: e.target.value.toUpperCase() })}
                      className="px-2 py-1 rounded bg-[#111626] border border-slate-700/50 text-xs font-bold text-white focus:outline-none focus:border-rose-500/60"
                    />
                    <div className="flex flex-col">
                      <span className="text-[8px] text-zinc-500 uppercase">Inicio (s)</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={Math.round(sec.startTime)}
                        onChange={(e) => handleUpdateSection(idx, { startTime: Math.max(0, Number(e.target.value) || 0) })}
                        className="px-1.5 py-0.5 rounded bg-[#111626] border border-slate-700/50 text-xs font-mono text-zinc-200"
                      />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[8px] text-zinc-500 uppercase">Fin (s)</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={Math.round(sec.endTime)}
                        onChange={(e) => handleUpdateSection(idx, { endTime: Math.max(1, Number(e.target.value) || 1) })}
                        className="px-1.5 py-0.5 rounded bg-[#111626] border border-slate-700/50 text-xs font-mono text-zinc-200"
                      />
                    </div>
                    <span className="text-[10px] text-zinc-400 font-mono text-right">
                      {fmtTime(sec.startTime)}
                    </span>
                    <button
                      onClick={() => handleRemoveSection(idx)}
                      className="w-7 h-7 rounded hover:bg-rose-500/20 text-zinc-500 hover:text-rose-400 flex items-center justify-center transition"
                      title="Eliminar sección"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <datalist id="sanctum-section-presets">
                  {SECTION_PRESETS.map((p) => <option key={p} value={p} />)}
                </datalist>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800/80 bg-[#0b0f1b] flex items-center justify-between gap-3">
          <div className="text-[10.5px] text-zinc-400">
            Resumen: <strong className="text-white">{bpm} BPM</strong> ·{' '}
            <strong className="text-amber-300">{originalKey} ({formatKeySolfege(originalKey)})</strong> ·{' '}
            <strong className="text-cyan-300">{timeSignature}</strong> · {sections.length} secciones
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#161d2e] hover:bg-slate-800 border border-slate-700/70 text-xs font-bold text-zinc-300 transition"
            >
              Cancelar
            </button>
            <button
              onClick={handleConfirm}
              disabled={isBusy || isApplying}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-600 hover:from-rose-400 hover:to-pink-500 disabled:opacity-50 text-xs font-extrabold text-white shadow-[0_0_18px_rgba(244,63,94,0.4)] flex items-center gap-1.5 transition"
            >
              <Check className="w-3.5 h-3.5" />
              {isApplying ? 'Aplicando...' : 'Aplicar a la Consola'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SequenceAnalyzerModal;