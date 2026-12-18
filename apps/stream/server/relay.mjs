import { WebSocketServer } from 'ws';
import { spawn } from 'node:child_process';

const PORT = Number(process.env.SANCTUM_RELAY_PORT || 8787);
const SYNC_PORT = Number(process.env.SANCTUM_SYNC_PORT || 8788);

// 1. Sanctum Sync Hub compartido para todas las apps de Sanctum
try {
  const syncWss = new WebSocketServer({ port: SYNC_PORT });
  syncWss.on('error', () => {});
  syncWss.on('connection', (client) => {
    client.on('message', (msg) => {
      const text = msg.toString('utf8');
      for (const peer of syncWss.clients) {
        if (peer !== client && peer.readyState === peer.OPEN) {
          peer.send(text);
        }
      }
    });
  });
  console.log(`[sanctum-sync hub] Activo en ws://localhost:${SYNC_PORT}`);
} catch {}

// 2. Relay Multistream FFmpeg (16:9 + 9:16)
const wss = new WebSocketServer({ port: PORT });
console.log(`[sanctum stream relay] Escuchando en ws://localhost:${PORT}`);

wss.on('connection', (ws) => {
  let ff = null;
  let orientation = 'horizontal';

  const send = (payload) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  };

  const stopFfmpeg = () => {
    if (!ff) return;
    try { ff.stdin.end(); } catch {}
    try { ff.kill('SIGINT'); } catch {}
    ff = null;
  };

  ws.on('message', (data, isBinary) => {
    if (!isBinary) {
      try {
        const msg = JSON.parse(data.toString('utf8'));
        if (msg.type === 'START') {
          stopFfmpeg();
          orientation = msg.orientation === 'vertical' ? 'vertical' : 'horizontal';
          const urls = (Array.isArray(msg.targets) ? msg.targets : [])
            .map((t) => String(t.url || '').trim())
            .filter(Boolean);

          if (urls.length === 0) {
            send({ type: 'ERROR', orientation, message: 'No hay destinos RTMP activos.' });
            return;
          }

          const bitrate = orientation === 'vertical' ? '3800k' : '4500k';
          const maxrate = orientation === 'vertical' ? '4200k' : '5000k';
          const args = [
            '-loglevel', 'warning', '-fflags', '+genpts', '-i', 'pipe:0',
            '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
            '-pix_fmt', 'yuv420p', '-r', '30', '-g', '60',
            '-b:v', bitrate, '-maxrate', maxrate, '-bufsize', '9000k',
            '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
          ];

          if (urls.length === 1) {
            args.push('-f', 'flv', urls[0]);
          } else {
            const teeTarget = urls.map((u) => `[f=flv:onfail=ignore]${u}`).join('|');
            args.push('-flags', '+global_header', '-f', 'tee', '-map', '0:v', '-map', '0:a?', teeTarget);
          }

          ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
          send({ type: 'LIVE', orientation, count: urls.length, message: `Transmitiendo ${orientation} a ${urls.length} destino(s)` });
          ff.on('error', (err) => { send({ type: 'ERROR', orientation, message: `FFmpeg no encontrado: ${err.message}` }); ff = null; });
          ff.on('close', (code) => { send({ type: 'STOPPED', orientation, code }); ff = null; });
        } else if (msg.type === 'STOP') {
          stopFfmpeg();
          send({ type: 'STOPPED', orientation });
        }
      } catch (err) {
        send({ type: 'ERROR', orientation, message: String(err) });
      }
      return;
    }
    if (ff && ff.stdin.writable) ff.stdin.write(data);
  });

  ws.on('close', () => stopFfmpeg());
});