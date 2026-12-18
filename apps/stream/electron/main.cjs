const { app, BrowserWindow, session, desktopCapturer } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const { WebSocketServer } = require('ws');

const RELAY_PORT = Number(process.env.SANCTUM_RELAY_PORT || 8787);
const SYNC_PORT = Number(process.env.SANCTUM_SYNC_PORT || 8788);
let relayWss = null;
let syncWss = null;
const activeProcs = new Set();

app.setAppUserModelId('com.sanctum.stream');

function startEmbeddedSyncHub() {
  try {
    syncWss = new WebSocketServer({ port: SYNC_PORT });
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
  } catch {
    // Otro modulo de Sanctum ya esta corriendo el Hub en 8788
  }
}

function startEmbeddedRelay() {
  try {
    relayWss = new WebSocketServer({ port: RELAY_PORT });
    relayWss.on('error', () => {});
    relayWss.on('connection', (ws) => {
      let ff = null;
      let orientation = 'horizontal';
      const send = (p) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(p)); };
      const stopFfmpeg = () => {
        if (!ff) return;
        activeProcs.delete(ff);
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
              const urls = (Array.isArray(msg.targets) ? msg.targets : []).map((t) => String(t.url || '').trim()).filter(Boolean);
              if (urls.length === 0) { send({ type: 'ERROR', orientation, message: 'No hay destinos RTMP activos.' }); return; }

              const bitrate = orientation === 'vertical' ? '3800k' : '4500k';
              const maxrate = orientation === 'vertical' ? '4200k' : '5000k';
              const args = [
                '-loglevel', 'warning', '-fflags', '+genpts', '-i', 'pipe:0',
                '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
                '-pix_fmt', 'yuv420p', '-r', '30', '-g', '60',
                '-b:v', bitrate, '-maxrate', maxrate, '-bufsize', '9000k',
                '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
              ];
              if (urls.length === 1) args.push('-f', 'flv', urls[0]);
              else args.push('-flags', '+global_header', '-f', 'tee', '-map', '0:v', '-map', '0:a?', urls.map((u) => `[f=flv:onfail=ignore]${u}`).join('|'));

              ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] });
              activeProcs.add(ff);
              send({ type: 'LIVE', orientation, count: urls.length, message: `Transmitiendo ${orientation} a ${urls.length} destino(s)` });
              ff.on('error', (err) => { send({ type: 'ERROR', orientation, message: `FFmpeg no encontrado: ${err.message}` }); activeProcs.delete(ff); ff = null; });
              ff.on('close', (code) => { send({ type: 'STOPPED', orientation, code }); activeProcs.delete(ff); ff = null; });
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
  } catch {}
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 1100,
    minHeight: 680,
    title: 'sanctum stream',
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    backgroundColor: '#0c0d10',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(true));
  if (typeof session.defaultSession.setDisplayMediaRequestHandler === 'function') {
    session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
      try {
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        callback({ video: sources[0], audio: 'loopback' });
      } catch {
        callback({});
      }
    });
  }
  startEmbeddedSyncHub();
  startEmbeddedRelay();
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('before-quit', () => {
  for (const proc of activeProcs) { try { proc.kill('SIGINT'); } catch {} }
  activeProcs.clear();
  try { relayWss?.close(); } catch {}
  try { syncWss?.close(); } catch {}
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});