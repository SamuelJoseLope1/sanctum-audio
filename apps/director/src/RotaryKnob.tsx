import React, { useRef } from 'react';

interface RotaryKnobProps {
  value: number;
  min?: number;
  max?: number;
  defaultValue?: number;
  size?: number;
  color?: string;
  label?: string;
  bipolar?: boolean;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  if (Math.abs(endAngle - startAngle) < 0.1) return '';
  const s = Math.min(startAngle, endAngle);
  const e = Math.max(startAngle, endAngle);
  const start = polarToCartesian(cx, cy, r, e);
  const end = polarToCartesian(cx, cy, r, s);
  const largeArc = e - s <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  value,
  min = 0,
  max = 1,
  defaultValue = 0.5,
  size = 42,
  color = '#f43f5e',
  label,
  bipolar = false,
  onChange,
  formatValue
}) => {
  const dragRef = useRef<{ startY: number; startVal: number } | null>(null);
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min || 1)));
  const startDeg = -135;
  const endDeg = 135;
  const valDeg = startDeg + norm * (endDeg - startDeg);
  const arcStart = bipolar ? 0 : startDeg;
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.41;
  const knobR = size * 0.30;
  const pointer = polarToCartesian(cx, cy, knobR - 3, valDeg);
  const pointerInner = polarToCartesian(cx, cy, knobR * 0.35, valDeg);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startVal: value };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dy = dragRef.current.startY - e.clientY;
    const range = max - min;
    const next = Math.max(min, Math.min(max, dragRef.current.startVal + (dy / 110) * range));
    onChange(next);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    dragRef.current = null;
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch (_err) {}
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const step = (max - min) * 0.03;
    const next = Math.max(min, Math.min(max, value + (e.deltaY < 0 ? step : -step)));
    onChange(next);
  };

  return (
    <div className="flex flex-col items-center gap-0.5 select-none">
      <div
        role="slider"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        title={formatValue ? formatValue(value) : value.toFixed(2)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onWheel={handleWheel}
        onDoubleClick={() => onChange(defaultValue)}
        className="cursor-ns-resize relative flex items-center justify-center touch-none"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <path
            d={describeArc(cx, cy, r, startDeg, endDeg)}
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth={3}
            strokeLinecap="round"
          />
          {Math.abs(valDeg - arcStart) > 0.6 && (
            <path
              d={describeArc(cx, cy, r, arcStart, valDeg)}
              fill="none"
              stroke={color}
              strokeWidth={3.1}
              strokeLinecap="round"
              style={{ filter: `drop-shadow(0 0 4px ${color}99)` }}
            />
          )}
          <circle cx={cx} cy={cy} r={knobR + 1.5} fill="#0a0d16" />
          <circle
            cx={cx}
            cy={cy}
            r={knobR}
            fill="url(#knobGrad)"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth={1}
          />
          <defs>
            <radialGradient id="knobGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#3b4358" />
              <stop offset="100%" stopColor="#141824" />
            </radialGradient>
          </defs>
          <line
            x1={pointerInner.x}
            y1={pointerInner.y}
            x2={pointer.x}
            y2={pointer.y}
            stroke={color}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </svg>
      </div>
      {label && (
        <span className="text-[9px] font-bold tracking-[0.09em] text-zinc-400 uppercase leading-none">
          {label}
        </span>
      )}
    </div>
  );
};

export default RotaryKnob;