
import {

  formatMMSS,

  type CountdownState,

  type LowerThirdState,

  type StreamScene,

  type StreamSource,

  type TickerState,

  type TransitionType,

} from './types';



export interface MediaRegistry {

  cameraVideo: HTMLVideoElement | null;

  screenVideo: HTMLVideoElement | null;

  images: Map<string, HTMLImageElement>;
  brandLogo: HTMLImageElement | null;

}



export interface OverlayBundle {

  dsk: LowerThirdState;

  ticker: TickerState;

  countdown: CountdownState;

  captionsEnabled: boolean;

  captionText: string;

  nowMs: number;
  logoBugEnabled: boolean;

}



function drawCover(

  ctx: CanvasRenderingContext2D,

  media: HTMLVideoElement | HTMLImageElement,

  mw: number,

  mh: number,

  cw: number,

  ch: number,

  scale = 1,

  panX = 0

) {

  if (!mw || !mh) return;

  const ratio = Math.max(cw / mw, ch / mh) * scale;

  const dw = mw * ratio;

  const dh = mh * ratio;

  const maxShiftX = Math.max(0, (dw - cw) / 2);

  const dx = (cw - dw) / 2 - panX * maxShiftX;

  const dy = (ch - dh) / 2;

  ctx.drawImage(media, dx, dy, dw, dh);

}



function drawPlaceholder(ctx: CanvasRenderingContext2D, w: number, h: number, label: string, sub: string) {

  const isVert = h > w;

  ctx.save();

  ctx.fillStyle = '#0d0f13';

  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(229, 147, 38, 0.28)';

  ctx.lineWidth = 2;

  ctx.strokeRect(36, 36, w - 72, h - 72);

  ctx.fillStyle = '#e59326';

  ctx.font = `700 ${isVert ? 24 : 26}px ui-monospace, Menlo, Consolas, monospace`;

  ctx.textAlign = 'center';

  ctx.fillText(label, w / 2, h / 2 - 10);

  ctx.fillStyle = '#8b919d';

  ctx.font = `500 ${isVert ? 16 : 18}px system-ui, sans-serif`;

  ctx.fillText(sub, w / 2, h / 2 + 24, w - 96);

  ctx.restore();

}



function drawSource(

  ctx: CanvasRenderingContext2D,

  src: StreamSource,

  w: number,

  h: number,

  reg: MediaRegistry,

  panX: number,

  zoom: number

) {

  if (!src.visible || src.opacity <= 0.01) return;

  const isVert = h > w;

  ctx.save();

  ctx.globalAlpha = Math.min(1, Math.max(0, src.opacity));



  if (src.kind === 'color') {

    const grad = ctx.createLinearGradient(0, 0, w, h);

    grad.addColorStop(0, src.colorHex || '#16181d');

    grad.addColorStop(1, src.colorHex2 || '#090a0d');

    ctx.fillStyle = grad;

    ctx.fillRect(0, 0, w, h);

  } else if (src.kind === 'camera') {

    const vid = reg.cameraVideo;

    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {

      drawCover(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, (src.scale || 1) * (isVert ? zoom : 1), isVert ? panX : 0);

    } else {

      drawPlaceholder(ctx, w, h, 'CAMARA EN ESPERA', 'Pulsa el icono de Camara en Fuentes');

    }

  } else if (src.kind === 'screen') {

    const vid = reg.screenVideo;

    if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {

      if (isVert) {

        drawCover(ctx, vid, vid.videoWidth, vid.videoHeight, w, h, (src.scale || 1) * zoom, panX);

      } else {

        const ratio = Math.min(w / vid.videoWidth, h / vid.videoHeight) * (src.scale || 1);

        const dw = vid.videoWidth * ratio;

        const dh = vid.videoHeight * ratio;

        ctx.drawImage(vid, (w - dw) / 2, (h - dh) / 2, dw, dh);

      }

    } else {

      drawPlaceholder(ctx, w, h, 'CAPTURA DE PANTALLA', 'Pulsa el icono de Pantalla en Fuentes');

    }

  } else if (src.kind === 'image') {

    const img = src.imageUrl ? reg.images.get(src.imageUrl) : undefined;

    if (img && img.complete && img.naturalWidth > 0) {

      const ratio = Math.min((w * 0.72) / img.naturalWidth, (h * 0.72) / img.naturalHeight) * (src.scale || 1);

      const dw = img.naturalWidth * ratio;

      const dh = img.naturalHeight * ratio;

      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);

    } else {

      drawPlaceholder(ctx, w, h, 'IMAGEN / LOGO', 'Carga un PNG, JPG o SVG en Fuentes');

    }

  } else if (src.kind === 'text') {

    ctx.textAlign = 'center';

    ctx.fillStyle = '#e59326';

    ctx.fillRect(w / 2 - 44, h / 2 - 74, 88, 4);

    ctx.fillStyle = '#f2f4f8';

    ctx.font = `700 ${isVert ? 44 : 54}px system-ui, -apple-system, sans-serif`;

    ctx.fillText(src.titleText || 'SANCTUM STREAM', w / 2, h / 2 - 8, w - 80);

    ctx.fillStyle = '#b4bac6';

    ctx.font = `500 ${isVert ? 22 : 25}px system-ui, -apple-system, sans-serif`;

    ctx.fillText(src.subtitleText || '', w / 2, h / 2 + 40, w - 80);

  }

  ctx.restore();

}



export function renderSceneToCanvas(

  ctx: CanvasRenderingContext2D,

  scene: StreamScene | null,

  w: number,

  h: number,

  reg: MediaRegistry

) {

  ctx.fillStyle = '#07080a';

  ctx.fillRect(0, 0, w, h);

  if (!scene) return;

  for (const src of scene.sources) {

    drawSource(ctx, src, w, h, reg, scene.verticalPanX || 0, scene.verticalZoom || 1);

  }

}



function drawOverlays(ctx: CanvasRenderingContext2D, ov: OverlayBundle, w: number, h: number) {

  const isVert = h > w;



  if (ov.countdown.enabled) {

    ctx.save();

    const boxW = isVert ? 310 : 340;

    const boxH = 104;

    const bx = isVert ? (w - boxW) / 2 : w - boxW - 36;

    const by = isVert ? 126 : 32;

    ctx.fillStyle = 'rgba(10, 12, 16, 0.88)';

    ctx.fillRect(bx, by, boxW, boxH);

    ctx.fillStyle = '#e59326';

    ctx.fillRect(bx, by, boxW, 4);

    ctx.textAlign = 'center';

    ctx.fillStyle = '#b4bac6';

    ctx.font = '700 15px ui-monospace, Menlo, monospace';

    ctx.fillText((ov.countdown.label || 'COMENZAMOS EN').toUpperCase(), bx + boxW / 2, by + 30, boxW - 24);

    ctx.fillStyle = '#ffffff';

    ctx.font = '700 50px ui-monospace, Menlo, monospace';

    ctx.fillText(formatMMSS(ov.countdown.secondsLeft), bx + boxW / 2, by + 84);

    ctx.restore();

  }



  if (ov.dsk.enabled && (ov.dsk.title.trim() || ov.dsk.subtitle.trim())) {

    ctx.save();

    const bottomSafe = isVert ? 270 : ov.ticker.enabled ? 68 : 34;

    if (isVert) {

      const bh = 104;

      const by = h - bottomSafe - bh;

      const margin = 42;

      ctx.fillStyle = 'rgba(10, 12, 16, 0.88)';

      ctx.fillRect(margin, by, w - margin * 2, bh);

      ctx.fillStyle = '#e59326';

      ctx.fillRect(margin, by, 8, bh);

      ctx.textAlign = 'left';

      ctx.fillStyle = '#ffffff';

      ctx.font = '700 30px system-ui, sans-serif';

      ctx.fillText(ov.dsk.title, margin + 24, by + 44, w - margin * 2 - 40);

      ctx.fillStyle = '#f0a43a';

      ctx.font = '600 19px ui-monospace, Menlo, monospace';

      ctx.fillText(ov.dsk.subtitle, margin + 24, by + 78, w - margin * 2 - 40);

    } else if (ov.dsk.style === 'caption') {

      const bh = 122;

      const by = h - bottomSafe - bh;

      ctx.fillStyle = 'rgba(10, 12, 16, 0.88)';

      ctx.fillRect(92, by, w - 184, bh);

      ctx.fillStyle = '#e59326';

      ctx.fillRect(92, by, w - 184, 4);

      ctx.textAlign = 'center';

      ctx.fillStyle = '#f3f5f8';

      ctx.font = '700 32px system-ui, sans-serif';

      ctx.fillText(ov.dsk.title, w / 2, by + 52, w - 220);

      ctx.fillStyle = '#e59326';

      ctx.font = '600 20px ui-monospace, Menlo, monospace';

      ctx.fillText(ov.dsk.subtitle, w / 2, by + 90, w - 220);

    } else if (ov.dsk.style === 'minimal') {

      const bh = 74;

      const by = h - bottomSafe - bh;

      ctx.fillStyle = 'rgba(8, 10, 14, 0.82)';

      ctx.fillRect(52, by, 580, bh);

      ctx.fillStyle = '#e59326';

      ctx.fillRect(52, by, 6, bh);

      ctx.textAlign = 'left';

      ctx.fillStyle = '#f3f5f8';

      ctx.font = '700 28px system-ui, sans-serif';

      ctx.fillText(ov.dsk.title, 74, by + 34, 540);

      ctx.fillStyle = '#c0c5cf';

      ctx.font = '500 18px ui-monospace, Menlo, monospace';

      ctx.fillText(ov.dsk.subtitle, 74, by + 60, 540);

    } else {

      const bh = 92;

      const by = h - bottomSafe - bh;

      ctx.fillStyle = 'rgba(12, 13, 16, 0.9)';

      ctx.fillRect(48, by, 680, bh);

      ctx.fillStyle = '#e59326';

      ctx.fillRect(48, by, 10, bh);

      ctx.textAlign = 'left';

      ctx.fillStyle = '#ffffff';

      ctx.font = '700 34px system-ui, sans-serif';

      ctx.fillText(ov.dsk.title, 76, by + 44, 630);

      ctx.fillStyle = '#f0a43a';

      ctx.font = '600 20px ui-monospace, Menlo, monospace';

      ctx.fillText(ov.dsk.subtitle, 76, by + 76, 630);

    }

    ctx.restore();

  }



  if (ov.captionsEnabled && ov.captionText.trim()) {

    ctx.save();

    const txt = ov.captionText.trim().slice(-90);

    const padX = 24;

    const capH = 54;

    const capY = isVert ? h - 410 : (ov.dsk.enabled ? h - 220 : h - 115);

    ctx.font = `700 ${isVert ? 24 : 26}px system-ui, sans-serif`;

    const tw = Math.min(w - 88, ctx.measureText(txt).width + padX * 2);

    const cx = (w - tw) / 2;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';

    ctx.fillRect(cx, capY, tw, capH);

    ctx.fillStyle = '#ffffff';

    ctx.textAlign = 'center';

    ctx.fillText(txt, w / 2, capY + 36, tw - padX);

    ctx.restore();

  }



  if (ov.ticker.enabled && ov.ticker.text.trim()) {

    ctx.save();

    const th = 42;

    const ty = isVert ? h - 220 : h - th;

    ctx.fillStyle = 'rgba(10, 11, 14, 0.92)';

    ctx.fillRect(0, ty, w, th);

    ctx.fillStyle = '#e59326';

    ctx.fillRect(0, ty, w, 3);

    ctx.font = '700 20px system-ui, sans-serif';

    const msg = `${ov.ticker.text.trim()}   \u2022   `;

    const mW = Math.max(200, ctx.measureText(msg).width);

    const offset = ((ov.nowMs / 1000) * Math.max(40, ov.ticker.speed)) % mW;

    ctx.fillStyle = '#f2f4f8';

    ctx.textAlign = 'left';

    for (let x = -offset; x < w + mW; x += mW) {

      ctx.fillText(msg, x, ty + 28);

    }

    ctx.restore();

  }

}



export function renderProgramFrame(

  ctx: CanvasRenderingContext2D,

  bufA: HTMLCanvasElement,

  bufB: HTMLCanvasElement,

  pgmScene: StreamScene | null,

  pvwScene: StreamScene | null,

  progress: number,

  transType: TransitionType,

  ftb: boolean,

  overlays: OverlayBundle,

  reg: MediaRegistry

) {

  const w = ctx.canvas.width;

  const h = ctx.canvas.height;

  const t = Math.min(1, Math.max(0, progress));



  if (t <= 0.001) {

    renderSceneToCanvas(ctx, pgmScene, w, h, reg);

  } else if (t >= 0.999) {

    renderSceneToCanvas(ctx, pvwScene, w, h, reg);

  } else {

    const cA = bufA.getContext('2d');

    const cB = bufB.getContext('2d');

    if (cA && cB) {

      renderSceneToCanvas(cA, pgmScene, w, h, reg);

      renderSceneToCanvas(cB, pvwScene, w, h, reg);

      ctx.clearRect(0, 0, w, h);

      if (transType === 'MIX') {

        ctx.drawImage(bufA, 0, 0);

        ctx.save();

        ctx.globalAlpha = t;

        ctx.drawImage(bufB, 0, 0);

        ctx.restore();

      } else if (transType === 'DIP') {

        ctx.fillStyle = '#000000';

        ctx.fillRect(0, 0, w, h);

        ctx.save();

        if (t < 0.5) {

          ctx.globalAlpha = 1 - t * 2;

          ctx.drawImage(bufA, 0, 0);

        } else {

          ctx.globalAlpha = (t - 0.5) * 2;

          ctx.drawImage(bufB, 0, 0);

        }

        ctx.restore();

      } else {

        const splitX = Math.round(w * t);

        ctx.drawImage(bufA, 0, 0);

        ctx.save();

        ctx.beginPath();

        ctx.rect(0, 0, splitX, h);

        ctx.clip();

        ctx.drawImage(bufB, 0, 0);

        ctx.restore();

        ctx.fillStyle = '#e59326';

        ctx.fillRect(splitX - 2, 0, 4, h);

      }

    }

  }



  drawOverlays(ctx, overlays, w, h);
  if (overlays.logoBugEnabled && reg.brandLogo && reg.brandLogo.complete && reg.brandLogo.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.88;
    const isVert = h > w;
    const sz = isVert ? 66 : 64;
    const lx = isVert ? 28 : 30;
    const ly = isVert ? 132 : 26;
    ctx.drawImage(reg.brandLogo, lx, ly, sz, sz);
    ctx.restore();
  }



  if (ftb) {

    ctx.fillStyle = 'rgba(0, 0, 0, 0.94)';

    ctx.fillRect(0, 0, w, h);

  }

}
