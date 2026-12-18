export type ReactivePresetId = 'rx-nebula' | 'rx-aurora' | 'rx-embers' | 'rx-waves';

export const REACTIVE_PRESETS: Array<{ id: ReactivePresetId; name: string }> = [
  { id: 'rx-nebula', name: 'Nebulosa Audio-Reactiva' },
  { id: 'rx-aurora', name: 'Aurora Viva (Audio)' },
  { id: 'rx-embers', name: 'Partículas de Gloria' },
  { id: 'rx-waves', name: 'Ondas de Adoración' }
];

export function drawReactiveFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  preset: ReactivePresetId,
  t: number,
  energy: number,
  bass: number
) {
  const e = Math.min(1.8, Math.max(0.05, energy));
  const b = Math.min(1.8, Math.max(0.05, bass));

  if (preset === 'rx-nebula') {
    ctx.fillStyle = '#060814';
    ctx.fillRect(0, 0, w, h);
    const orbs = [
      { x: 0.3 + Math.sin(t * 0.45) * 0.22, y: 0.4 + Math.cos(t * 0.35) * 0.18, r: 0.45 + b * 0.18, c: 'rgba(79,70,229,0.55)' },
      { x: 0.72 + Math.cos(t * 0.38) * 0.2, y: 0.55 + Math.sin(t * 0.5) * 0.2, r: 0.42 + e * 0.18, c: 'rgba(14,165,233,0.48)' },
      { x: 0.5 + Math.sin(t * 0.28) * 0.25, y: 0.25 + Math.cos(t * 0.42) * 0.15, r: 0.36 + b * 0.15, c: 'rgba(168,85,247,0.42)' }
    ];
    for (const o of orbs) {
      const gx = o.x * w;
      const gy = o.y * h;
      const gr = o.r * Math.max(w, h);
      const grad = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      grad.addColorStop(0, o.c);
      grad.addColorStop(1, 'rgba(6,8,20,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    return;
  }

  if (preset === 'rx-aurora') {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#040a16');
    bg.addColorStop(1, '#091827');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      const baseY = h * (0.28 + k * 0.16);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += Math.max(18, w / 28)) {
        const y =
          baseY +
          Math.sin(x * 0.0045 + t * (0.7 + k * 0.2) + k) * (28 + b * 55) +
          Math.cos(x * 0.009 - t * 0.5) * (16 + e * 25);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, baseY - 90, 0, baseY + 140);
      const cols = ['rgba(16,185,129,0.28)', 'rgba(56,189,248,0.24)', 'rgba(129,140,248,0.22)', 'rgba(192,132,252,0.18)'];
      g.addColorStop(0, cols[k]);
      g.addColorStop(1, 'rgba(4,10,22,0)');
      ctx.fillStyle = g;
      ctx.fill();
    }
    return;
  }

  if (preset === 'rx-embers') {
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.9, 10, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    bg.addColorStop(0, `rgba(120,42,14,${0.45 + b * 0.25})`);
    bg.addColorStop(1, '#0b0608');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 42; i++) {
      const seed = i * 97.13;
      const speed = 0.08 + (i % 7) * 0.025 + e * 0.09;
      const prog = ((t * speed + (seed % 1)) % 1 + 1) % 1;
      const px = ((Math.sin(seed) * 0.5 + 0.5) * w) + Math.sin(t * 1.4 + seed) * 28;
      const py = h * (1.05 - prog * 1.15);
      const rad = (1.5 + (i % 4) * 1.1) * (0.85 + b * 0.8);
      const alpha = Math.sin(prog * Math.PI) * (0.5 + e * 0.45);
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fillStyle = i % 3 === 0 ? `rgba(251,191,36,${alpha})` : `rgba(251,146,60,${alpha})`;
      ctx.fill();
    }
    return;
  }

  ctx.fillStyle = '#070b18';
  ctx.fillRect(0, 0, w, h);
  for (let wv = 0; wv < 5; wv++) {
    ctx.beginPath();
    const cy = h * (0.35 + wv * 0.1);
    for (let x = 0; x <= w; x += Math.max(14, w / 40)) {
      const y = cy + Math.sin(x * 0.006 + t * (1 + wv * 0.2) + wv) * (20 + e * 48);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = `hsla(${210 + wv * 18}, 88%, 64%, ${0.22 + b * 0.3})`;
    ctx.lineWidth = 2 + b * 2.5;
    ctx.stroke();
  }
}

export function createProjectorReactiveScript(): string {
  return `
  (function(){
    var cv = document.getElementById('proj-reactive');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    window.__sanctumReactive = { active: false, preset: 'rx-nebula', energy: 0.2, bass: 0.2 };
    function resize(){ cv.width = window.innerWidth; cv.height = window.innerHeight; }
    resize(); window.addEventListener('resize', resize);
    var t = 0;
    function loop(){
      requestAnimationFrame(loop);
      var st = window.__sanctumReactive;
      if (!st || !st.active) { cv.style.display = 'none'; return; }
      cv.style.display = 'block';
      t += 0.016;
      var w = cv.width, h = cv.height, e = Math.min(1.8, Math.max(0.05, st.energy || 0.2)), b = Math.min(1.8, Math.max(0.05, st.bass || 0.2));
      if (st.preset === 'rx-nebula') {
        ctx.fillStyle = '#060814'; ctx.fillRect(0,0,w,h);
        var orbs = [
          {x:0.3+Math.sin(t*0.45)*0.22, y:0.4+Math.cos(t*0.35)*0.18, r:0.45+b*0.18, c:'rgba(79,70,229,0.55)'},
          {x:0.72+Math.cos(t*0.38)*0.2, y:0.55+Math.sin(t*0.5)*0.2, r:0.42+e*0.18, c:'rgba(14,165,233,0.48)'},
          {x:0.5+Math.sin(t*0.28)*0.25, y:0.25+Math.cos(t*0.42)*0.15, r:0.36+b*0.15, c:'rgba(168,85,247,0.42)'}
        ];
        for (var i=0;i<orbs.length;i++){
          var o=orbs[i], g=ctx.createRadialGradient(o.x*w,o.y*h,0,o.x*w,o.y*h,o.r*Math.max(w,h));
          g.addColorStop(0,o.c); g.addColorStop(1,'rgba(6,8,20,0)'); ctx.fillStyle=g; ctx.fillRect(0,0,w,h);
        }
      } else if (st.preset === 'rx-aurora') {
        var bg=ctx.createLinearGradient(0,0,0,h); bg.addColorStop(0,'#040a16'); bg.addColorStop(1,'#091827');
        ctx.fillStyle=bg; ctx.fillRect(0,0,w,h);
        var cols=['rgba(16,185,129,0.28)','rgba(56,189,248,0.24)','rgba(129,140,248,0.22)','rgba(192,132,252,0.18)'];
        for (var k=0;k<4;k++){
          ctx.beginPath(); var by=h*(0.28+k*0.16); ctx.moveTo(0,h);
          for (var x=0;x<=w;x+=Math.max(24,w/28)){
            ctx.lineTo(x, by + Math.sin(x*0.0045+t*(0.7+k*0.2)+k)*(28+b*55) + Math.cos(x*0.009-t*0.5)*(16+e*25));
          }
          ctx.lineTo(w,h); ctx.closePath();
          var gr=ctx.createLinearGradient(0,by-90,0,by+140); gr.addColorStop(0,cols[k]); gr.addColorStop(1,'rgba(4,10,22,0)');
          ctx.fillStyle=gr; ctx.fill();
        }
      } else if (st.preset === 'rx-embers') {
        var eb=ctx.createRadialGradient(w*0.5,h*0.9,10,w*0.5,h*0.5,Math.max(w,h)*0.85);
        eb.addColorStop(0,'rgba(120,42,14,'+(0.45+b*0.25)+')'); eb.addColorStop(1,'#0b0608');
        ctx.fillStyle=eb; ctx.fillRect(0,0,w,h);
        for (var p=0;p<48;p++){
          var sd=p*97.13, sp=0.08+(p%7)*0.025+e*0.09, pr=((t*sp+(sd%1))%1+1)%1;
          var px=((Math.sin(sd)*0.5+0.5)*w)+Math.sin(t*1.4+sd)*34, py=h*(1.05-pr*1.15);
          var rd=(2+(p%4)*1.3)*(0.85+b*0.85), al=Math.sin(pr*Math.PI)*(0.5+e*0.45);
          ctx.beginPath(); ctx.arc(px,py,rd,0,Math.PI*2);
          ctx.fillStyle=(p%3===0?'rgba(251,191,36,':'rgba(251,146,60,')+al+')'; ctx.fill();
        }
      } else {
        ctx.fillStyle='#070b18'; ctx.fillRect(0,0,w,h);
        for (var wv=0;wv<5;wv++){
          ctx.beginPath(); var cy=h*(0.35+wv*0.1);
          for (var wx=0;wx<=w;wx+=Math.max(18,w/40)){
            var wy=cy+Math.sin(wx*0.006+t*(1+wv*0.2)+wv)*(20+e*48);
            if(wx===0) ctx.moveTo(wx,wy); else ctx.lineTo(wx,wy);
          }
          ctx.strokeStyle='hsla('+(210+wv*18)+',88%,64%,'+(0.22+b*0.3)+')';
          ctx.lineWidth=2+b*2.5; ctx.stroke();
        }
      }
    }
    loop();
  })();
  `;
}