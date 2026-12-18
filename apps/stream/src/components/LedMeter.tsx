
import { useEffect, useRef } from 'react';



const SEGS = 12;

interface Props { getAnalyser: () => AnalyserNode | null; orientation?: 'vertical' | 'horizontal'; }



export default function LedMeter({ getAnalyser, orientation = 'vertical' }: Props) {

  const refs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {

    let raf = 0, smooth = 0, peakSeg = -1, hold = 0;

    let fBuf = new Float32Array(256);

    const tick = () => {

      const a = getAnalyser();

      let target = 0;

      if (a) {

        if (fBuf.length !== a.fftSize) fBuf = new Float32Array(a.fftSize);

        if (typeof a.getFloatTimeDomainData === 'function') {

          (a.getFloatTimeDomainData as (b: Float32Array) => void)(fBuf);

          let sum = 0, pk = 0;

          for (let i = 0; i < fBuf.length; i += 1) { const av = Math.abs(fBuf[i]); if (av > pk) pk = av; sum += fBuf[i] * fBuf[i]; }

          const lvl = Math.max(Math.sqrt(sum / fBuf.length) * 1.9, pk * 0.85);

          target = Math.max(0, Math.min(1, (20 * Math.log10(Math.max(lvl, 1e-5)) + 48) / 54));

        }

      }

      smooth = target > smooth ? target : smooth * 0.84;

      const lit = Math.round(smooth * SEGS);

      if (lit - 1 >= peakSeg) { peakSeg = lit - 1; hold = 36; }

      else if (hold > 0) hold -= 1;

      else if (peakSeg >= 0) { peakSeg -= 1; hold = 4; }

      for (let i = 0; i < SEGS; i += 1) {

        const el = refs.current[i];

        if (!el) continue;

        el.dataset.lit = i < lit ? '1' : '0';

        el.dataset.peak = i === peakSeg && peakSeg >= 0 ? '1' : '0';

      }

      raf = window.requestAnimationFrame(tick);

    };

    raf = window.requestAnimationFrame(tick);

    return () => window.cancelAnimationFrame(raf);

  }, [getAnalyser]);



  return (

    <div className={`led-meter ${orientation === 'horizontal' ? 'is-h' : 'is-v'}`} aria-hidden="true">

      {Array.from({ length: SEGS }, (_, i) => (

        <div key={i} ref={(el) => { refs.current[i] = el; }} className={`led-seg led-${i >= 10 ? 'red' : i >= 7 ? 'amber' : 'green'}`} data-lit="0" data-peak="0" />

      ))}

    </div>

  );

}
