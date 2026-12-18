import { useEffect, useMemo, useRef, type PointerEvent as RPE } from 'react';
import { CHANNEL_HEX, KEYBOARD_MAX, KEYBOARD_MIN, KEYBOARD_SPAN, getLayerColor, isBlackKey, midiToName, type SynthLayer } from '../console/constants';

interface Props {
  activeNotes: Set<number>; layers: SynthLayer[]; selectedLayerId: string;
  onSelectLayer: (id: string) => void;
  onUpdateZone: (id: string, min: number, max: number) => void;
  onNoteOn: (midi: number, vel: number, src: string) => void;
  onNoteOff: (midi: number, src: string) => void;
}
interface Drag { mode: 'left' | 'right' | 'move'; start: number; origMin: number; origMax: number; id: string; }

export default function Keyboard61({ activeNotes, layers, selectedLayerId, onSelectLayer, onUpdateZone, onNoteOn, onNoteOff }: Props) {
  const gliss = useRef<{ on: boolean; pid: number | null; midi: number | null }>({ on: false, pid: null, midi: null });
  const rDrag = useRef<Drag | null>(null);
  const railRef = useRef<HTMLDivElement | null>(null);

  const { whites, blacks } = useMemo(() => {
    const w: number[] = [], b: Array<{ midi: number; after: number }> = [];
    for (let m = KEYBOARD_MIN; m <= KEYBOARD_MAX; m += 1) {
      if (isBlackKey(m)) b.push({ midi: m, after: w.length }); else w.push(m);
    }
    return { whites: w, blacks: b };
  }, []);
  const wPct = 100 / whites.length;
  const bPct = wPct * 0.62;
  const sel = useMemo(() => layers.find((l) => l.id === selectedLayerId) || layers[0] || null, [layers, selectedLayerId]);
  const velAt = (el: HTMLElement, y: number) => 0.16 + Math.min(1, Math.max(0, (y - el.getBoundingClientRect().top) / Math.max(1, el.getBoundingClientRect().height))) * 0.84;

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!gliss.current.on || e.pointerId !== gliss.current.pid) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-midi]') as HTMLElement | null;
      const next = el?.dataset.midi ? Number(el.dataset.midi) : null;
      if (next !== gliss.current.midi) {
        if (gliss.current.midi !== null) onNoteOff(gliss.current.midi, 'ptr');
        gliss.current.midi = next;
        if (next !== null && el) onNoteOn(next, velAt(el, e.clientY), 'ptr');
      }
    };
    const end = (e?: PointerEvent | FocusEvent) => {
      if (!gliss.current.on) return;
      if (e && 'pointerId' in e && e.pointerId !== gliss.current.pid) return;
      if (gliss.current.midi !== null) onNoteOff(gliss.current.midi, 'ptr');
      gliss.current = { on: false, pid: null, midi: null };
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end); window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end); window.removeEventListener('blur', end);
    };
  }, [onNoteOn, onNoteOff]);

  const startKey = (e: RPE<HTMLDivElement>, midi: number) => {
    e.preventDefault();
    if (gliss.current.on && gliss.current.midi !== null) onNoteOff(gliss.current.midi, 'ptr');
    gliss.current = { on: true, pid: e.pointerId, midi };
    onNoteOn(midi, velAt(e.currentTarget, e.clientY), 'ptr');
  };
  const xToMidi = (x: number) => {
    const r = railRef.current?.getBoundingClientRect();
    return r ? Math.round(KEYBOARD_MIN + Math.min(1, Math.max(0, (x - r.left) / Math.max(1, r.width))) * KEYBOARD_SPAN) : KEYBOARD_MIN;
  };
  const startRail = (e: RPE<HTMLDivElement>, mode: Drag['mode']) => {
    if (!sel) return;
    e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);
    rDrag.current = { mode, start: xToMidi(e.clientX), origMin: sel.minNote, origMax: sel.maxNote, id: sel.id };
  };
  const moveRail = (e: RPE<HTMLDivElement>) => {
    const d = rDrag.current; if (!d) return;
    const cur = xToMidi(e.clientX);
    if (d.mode === 'left') onUpdateZone(d.id, Math.max(KEYBOARD_MIN, Math.min(d.origMax - 1, cur)), d.origMax);
    else if (d.mode === 'right') onUpdateZone(d.id, d.origMin, Math.min(KEYBOARD_MAX, Math.max(d.origMin + 1, cur)));
    else {
      const sp = d.origMax - d.origMin;
      const mn = Math.max(KEYBOARD_MIN, Math.min(KEYBOARD_MAX - sp, d.origMin + (cur - d.start)));
      onUpdateZone(d.id, mn, mn + sp);
    }
  };
  const endRail = (e: RPE<HTMLDivElement>) => {
    if (!rDrag.current) return;
    rDrag.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
  };
  const pct = (m: number) => ((m - KEYBOARD_MIN) / KEYBOARD_SPAN) * 100;

  return (
    <section className="kb-dock" aria-label="Teclado 61 teclas C2 a C7">
      <div className="split-rail" ref={railRef}>
        {layers.map((l, i) => l.id === sel?.id ? null : (
          <button key={l.id} type="button" className={`zone-ghost ${l.muted ? 'is-muted' : ''}`}
            style={{ left: `${pct(l.minNote)}%`, width: `${Math.max(1.8, pct(l.maxNote) - pct(l.minNote))}%`, borderTopColor: CHANNEL_HEX[getLayerColor(l, i)] }}
            title={`${l.name}: ${midiToName(l.minNote)}\u2013${midiToName(l.maxNote)}`} onClick={() => onSelectLayer(l.id)} />
        ))}
        {sel && (
          <div className="zone-active" style={{ left: `${pct(sel.minNote)}%`, width: `${Math.max(2.5, pct(sel.maxNote) - pct(sel.minNote))}%` }}
            onPointerDown={(e) => startRail(e, 'move')} onPointerMove={moveRail} onPointerUp={endRail} onPointerCancel={endRail}>
            <div className="zone-h is-l" onPointerDown={(e) => startRail(e, 'left')} onPointerMove={moveRail} onPointerUp={endRail} onPointerCancel={endRail} />
            <span className="zone-tag tabular">{sel.name} {'\u00B7'} {midiToName(sel.minNote)}{'\u2013'}{midiToName(sel.maxNote)}</span>
            <div className="zone-h is-r" onPointerDown={(e) => startRail(e, 'right')} onPointerMove={moveRail} onPointerUp={endRail} onPointerCancel={endRail} />
          </div>
        )}
      </div>
      <div className="felt-tape" aria-hidden="true" />
      <div className="keys-bed">
        <div className="white-keys">
          {whites.map((m) => (
            <div key={m} data-midi={m} className={`k-white ${activeNotes.has(m) ? 'is-on' : ''}`} onPointerDown={(e) => startKey(e, m)}>
              {activeNotes.has(m) && <span className="k-led" />}
              {m % 12 === 0 && <span className="k-lbl tabular">{midiToName(m)}</span>}
            </div>
          ))}
        </div>
        <div className="black-keys">
          {blacks.map(({ midi, after }) => (
            <div key={midi} data-midi={midi} className={`k-black ${activeNotes.has(midi) ? 'is-on' : ''}`}
              style={{ left: `${after * wPct - bPct / 2}%`, width: `${bPct}%` }} onPointerDown={(e) => startKey(e, midi)}>
              {activeNotes.has(midi) && <span className="k-led is-b" />}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}