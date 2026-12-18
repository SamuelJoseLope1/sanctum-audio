
import { useRef, type KeyboardEvent as RKE, type MouseEvent as RME, type PointerEvent as RPE } from 'react';

import { FADER_MARKS } from '../stream/types';



interface Props { value: number; defaultValue?: number; onChange?: (v: number) => void; label?: string; }



export default function ConsoleFader({ value, defaultValue = 0.8, onChange, label = 'Level' }: Props) {

  const ref = useRef<HTMLDivElement | null>(null);

  const drag = useRef({ on: false, y: 0, v: value });

  const c = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

  const posFromY = (y: number) => {

    const r = ref.current?.getBoundingClientRect();

    if (!r) return c;

    return Math.min(1, Math.max(0, 1 - (y - (r.top + 14)) / Math.max(1, r.height - 28)));

  };

  const onDown = (e: RPE<HTMLDivElement>) => {

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);

    const next = e.shiftKey ? c : posFromY(e.clientY);

    drag.current = { on: true, y: e.clientY, v: next };

    if (!e.shiftKey) onChange?.(next);

  };

  const onMove = (e: RPE<HTMLDivElement>) => {

    if (!drag.current.on) return;

    e.stopPropagation();

    const usable = Math.max(1, (ref.current?.getBoundingClientRect().height || 120) - 28);

    const next = e.shiftKey ? Math.min(1, Math.max(0, drag.current.v + ((drag.current.y - e.clientY) / usable) * 0.22)) : posFromY(e.clientY);

    drag.current.v = next; drag.current.y = e.clientY; onChange?.(next);

  };

  const onUp = (e: RPE<HTMLDivElement>) => {

    if (!drag.current.on) return;

    e.stopPropagation(); drag.current.on = false;

    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}

  };

  const onDbl = (e: RME<HTMLDivElement>) => { e.stopPropagation(); onChange?.(defaultValue); };

  const onKey = (e: RKE<HTMLDivElement>) => {

    const step = e.shiftKey ? 0.008 : 0.03;

    if (e.key === 'ArrowUp') { e.preventDefault(); onChange?.(Math.min(1, c + step)); }

    if (e.key === 'ArrowDown') { e.preventDefault(); onChange?.(Math.max(0, c - step)); }

  };



  return (

    <div ref={ref} className="fader-unit" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={1} aria-valuenow={Number(c.toFixed(3))}

      title={`${label} (Doble clic: 0 dB | Shift: fino)`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl} onKeyDown={onKey}>

      <div className="fader-scale" aria-hidden="true">

        {FADER_MARKS.map((m) => (

          <div key={m.label} className={`fader-mark ${m.label === '0' ? 'is-unity' : ''}`} style={{ top: `calc(14px + (1 - ${m.pos}) * (100% - 28px))` }}>

            <span className="tabular">{m.label}</span><span className="fader-tick" />

          </div>

        ))}

      </div>

      <div className="fader-slot-wrap">

        <div className="fader-slot" />

        <div className="fader-cap" style={{ top: `calc(14px + (1 - ${c}) * (100% - 28px))` }}><span className="fader-groove" /></div>

      </div>

    </div>

  );

}
