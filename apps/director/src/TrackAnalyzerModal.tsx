import React, { useEffect, useState } from 'react';
import { X, Sparkles, RefreshCw, Plus, Trash2, Check } from 'lucide-react';
import type { DetectedSection, TrackAnalysisResult } from './localMultitrackEngine';

const KEYS = [
  'C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B',
  'Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'Abm', 'Am', 'Bbm', 'Bm'
];

interface TrackAnalyzerModalProps {
  isOpen: boolean;
  isAnalyzing: boolean;
  songTitle: string;
  initialResult: TrackAnalysisResult | null;
  onClose: () => void;
  onReanalyze: () => void;
  onApply: (result: TrackAnalysisResult) => void;
}

export const TrackAnalyzerModal: React.FC<TrackAnalyzerModalProps> = ({
  isOpen,
  isAnalyzing,
  songTitle,
  initialResult,
  onClose,
  onReanalyze,
  onApply
}) => {
  const [bpm, setBpm] = useState(120);
  const [timeSignature, setTimeSignature] = useState<'4/4' | '3/4'>('4/4');
  const [key, setKey] = useState('C');
  const [sections, setSections] = useState<DetectedSection[]>([]);

  useEffect(() => {
    if (!isOpen || !initialResult) return;
    setBpm(initialResult.bpm || 120);
    setTimeSignature(initialResult.timeSignature === '3/4' ? '3/4' : '4/4');
    setKey(initialResult.key || 'C');
    setSections(initialResult.sections.map((s) => ({ ...s })));
  }, [isOpen, initialResult]);

  if (!isOpen) return null;

  const duration = initialResult?.duration || 0;
  const confidencePct = Math.round((initialResult?.confidence || 0) * 100);

  const updateSection = (idx: number, patch: Partial<DetectedSection>) => {
    setSections((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addSection = () => {
    const lastEnd = sections.length > 0 ? sections[sections.length - 1].endSec : 0;
    const endSec = Math.max(lastEnd + 16, Math.round(duration || lastEnd + 16));
    setSections((prev) => [
      ...prev,
      { id: `sec-${Date.now()}`, label: 'Verso', startSec: lastEnd, endSec, energy: 0.5 }
    ]);
  };

  const handleApply = () => {
    onApply({
      bpm: Math.max(40, Math.min(240, Math.round(bpm) || 120)),
      timeSignature,
      key,
      confidence: initialResult?.confidence || 0,
      duration,
      sections: [...sections].sort((a, b) => a.startSec - b.startSec),
      mixPeaks: initialResult?.mixPeaks || []
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#0e1320] border border-slate-700/80 shadow-2xl overflow-hidden text-zinc-100">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Sparkles className={`w-4 h-4 text-rose-400 ${isAnalyzing ? 'animate-spin' : ''}`} />
            <div>
              <h3 className="text-sm font-bold">Analizador de stems</h3>
              <p className="text-[11px] text-zinc-400">{songTitle || 'Pistas locales cargadas'}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-800 text-zinc-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-400">BPM</span>
              <input
                type="number"
                min={40}
                max={240}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="w-full rounded-lg bg-[#161d2f] border border-slate-700 px-3 py-2 text-sm font-bold focus:outline-none focus:border-rose-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-400">Tonalidad ({confidencePct}%)</span>
              <select
                value={key}
                onChange={(e) => setKey(e.target.value)}
                className="w-full rounded-lg bg-[#161d2f] border border-slate-700 px-3 py-2 text-sm font-bold focus:outline-none focus:border-rose-500"
              >
                {KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-zinc-400">Compás</span>
              <select
                value={timeSignature}
                onChange={(e) => setTimeSignature(e.target.value as '4/4' | '3/4')}
                className="w-full rounded-lg bg-[#161d2f] border border-slate-700 px-3 py-2 text-sm font-bold focus:outline-none focus:border-rose-500"
              >
                <option value="4/4">4/4</option>
                <option value="3/4">3/4</option>
              </select>
            </label>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-300">Secciones ({sections.length})</span>
              <button
                onClick={addSection}
                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-semibold flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Añadir
              </button>
            </div>
            <div className="space-y-1.5">
              {sections.map((sec, idx) => (
                <div key={sec.id} className="grid grid-cols-12 gap-2 items-center bg-[#141a2a] border border-slate-800 rounded-lg px-2.5 py-1.5">
                  <input
                    value={sec.label}
                    onChange={(e) => updateSection(idx, { label: e.target.value })}
                    className="col-span-5 bg-transparent text-xs font-semibold focus:outline-none"
                  />
                  <input
                    type="number"
                    min={0}
                    value={Math.round(sec.startSec)}
                    onChange={(e) => updateSection(idx, { startSec: Number(e.target.value) })}
                    className="col-span-3 rounded bg-[#0e1320] border border-slate-700 px-2 py-1 text-[11px] text-center"
                    title="Inicio (segundos)"
                  />
                  <input
                    type="number"
                    min={0}
                    value={Math.round(sec.endSec)}
                    onChange={(e) => updateSection(idx, { endSec: Number(e.target.value) })}
                    className="col-span-3 rounded bg-[#0e1320] border border-slate-700 px-2 py-1 text-[11px] text-center"
                    title="Fin (segundos)"
                  />
                  <button
                    onClick={() => setSections((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-1 flex justify-center text-zinc-500 hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {sections.length === 0 && (
                <p className="text-[11px] text-zinc-500 py-2">No hay secciones aún. Carga stems o añade una manualmente.</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-3 border-t border-slate-800 bg-[#0b0f1a]">
          <button
            onClick={onReanalyze}
            disabled={isAnalyzing}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
            {isAnalyzing ? 'Analizando...' : 'Re-analizar'}
          </button>
          <div className="flex items-center gap-2">
            <button onClick={onClose} className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-white">
              Cancelar
            </button>
            <button
              onClick={handleApply}
              className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold flex items-center gap-1.5"
            >
              <Check className="w-3.5 h-3.5" /> Aplicar
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TrackAnalyzerModal;