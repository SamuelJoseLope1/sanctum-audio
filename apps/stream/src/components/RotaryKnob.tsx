
import { useId, useRef, type KeyboardEvent as RKE, type MouseEvent as RME, type PointerEvent as RPE } from 'react';



interface Props {

  label: string; value: number; min?: number; max?: number; defaultValue?: number;

  size?: number; bipolar?: boolean; format?: (v: number) => string; onChange?: (v: number) => void;

}

const polar = (cx: number, cy: number, r: number, deg: number) => {

  const rad = ((deg - 90) * Math.PI) / 180;

  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };

};

const arc = (cx: number, cy: number, r: number, a1: number, a2: number) => {

  const s = Math.min(a1, a2), e = Math.max(a1, a2);

  if (e - s < 0.5) return '';

  const p1 = polar(cx, cy, r, s), p2 = polar(cx, cy, r, e);

  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${e - s <= 180 ? 0 : 1} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;

};

const TICKS = Array.from({ length: 11 }, (_, i) => -135 + i * 27);



export default function RotaryKnob({ label, value, min = 0, max = 1, defaultValue = 0.5, size = 34, bipolar = false, format, onChange }: Props) {

  const gid = `kn-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const drag = useRef({ on: false, y: 0, v: value });

  const span = max - min || 1;

  const ratio = Math.min(1, Math.max(0, (value - min) / span));

  const ang = -135 + ratio * 270;

  const txt = format ? format(value) : `${Math.round(ratio * 100)}`;



  const onDown = (e: RPE<HTMLDivElement>) => {

    if (e.button !== 0 && e.pointerType === 'mouse') return;

    e.preventDefault(); e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);

    drag.current = { on: true, y: e.clientY, v: value };

  };

  const onMove = (e: RPE<HTMLDivElement>) => {

    if (!drag.current.on) return;

    e.stopPropagation();

    const dy = drag.current.y - e.clientY; drag.current.y = e.clientY;

    const next = Math.min(max, Math.max(min, drag.current.v + dy * (e.shiftKey ? 0.0014 : 0.006) * span));

    drag.current.v = next; onChange?.(next);

  };

  const onUp = (e: RPE<HTMLDivElement>) => {

    if (!drag.current.on) return;

    e.stopPropagation(); drag.current.on = false;

    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}

  };

  const onDbl = (e: RME<HTMLDivElement>) => { e.stopPropagation(); onChange?.(defaultValue); };

  const onKey = (e: RKE<HTMLDivElement>) => {

    const step = (e.shiftKey ? 0.01 : 0.05) * span;

    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); onChange?.(Math.min(max, value + step)); }

    if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); onChange?.(Math.max(min, value - step)); }

  };

  const vArc = arc(28, 28, 23, bipolar ? 0 : -135, ang);



  return (

    <div className="knob-wrap" title={`${label}: ${txt} (Doble clic: reset | Shift: fino)`}>

      <div className="knob-hit" role="slider" tabIndex={0} aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={Number(value.toFixed(2))}

        style={{ width: size, height: size }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDbl} onKeyDown={onKey}>

        <svg viewBox="0 0 56 56" width={size} height={size}>

          <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--knob-1)" /><stop offset="100%" stopColor="var(--knob-2)" /></linearGradient></defs>

          {TICKS.map((d) => { const p1 = polar(28, 28, 20.5, d), p2 = polar(28, 28, 25.5, d); return <line key={d} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} className="knob-tick" />; })}

          <path d={arc(28, 28, 23, -135, 135)} className="knob-arc-bg" />

          {vArc && <path d={vArc} className="knob-arc-fg" />}

          <circle cx="28" cy="28" r="16.4" className="knob-skirt" />

          <circle cx="28" cy="28" r="13.8" fill={`url(#${gid})`} className="knob-cap" />

          <g transform={`rotate(${ang} 28 28)`}><line x1="28" y1="16" x2="28" y2="23.2" className="knob-ind" /></g>

        </svg>

      </div>

      <div className="knob-lbl">{label}</div>

      <div className="knob-val tabular">{txt}</div>

    </div>

  );

}
