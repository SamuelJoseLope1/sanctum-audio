'use strict';

const http = require('http');
const os = require('os');

function getLocalAddresses(port) {
  const urls = [`http://127.0.0.1:${port}`];
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal && iface.address) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return Array.from(new Set(urls));
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 262144) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(payload));
}

function createLinkHub(options = {}) {
  const port = parseInt(options.port || process.env.SANCTUM_LINK_PORT || '9800', 10) || 9800;
  const host = options.host || '0.0.0.0';
  const log = typeof options.log === 'function' ? options.log : () => {};

  const state = {
    director: {
      songTitle: '',
      bpm: null,
      key: '',
      timeSignature: '',
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      activeSection: '',
      updatedAt: new Date().toISOString()
    },
    lyrics: {
      songTitle: '',
      slideText: '',
      screensOpen: 0,
      updatedAt: null
    },
    stream: {
      isLive: false,
      platforms: [],
      updatedAt: null
    }
  };

  const lastSeen = {
    director: Date.now(),
    lyrics: 0,
    stream: 0
  };

  function getSnapshot() {
    const now = Date.now();
    const apps = ['director'];
    if (now - lastSeen.lyrics < 60000) apps.push('lyrics');
    if (now - lastSeen.stream < 60000) apps.push('stream');

    return {
      ok: true,
      port,
      apps,
      director: { ...state.director },
      lyrics: { ...state.lyrics },
      stream: { ...state.stream },
      addresses: getLocalAddresses(port),
      updatedAt: new Date().toISOString()
    };
  }

  function updateSection(name, patch) {
    if (!state[name] || !patch || typeof patch !== 'object') return state[name];
    state[name] = {
      ...state[name],
      ...patch,
      updatedAt: new Date().toISOString()
    };
    lastSeen[name] = Date.now();
    return state[name];
  }

  const server = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      res.end();
      return;
    }

    const parsed = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    const p = parsed.pathname;

    if (req.method === 'GET' && p === '/health') {
      sendJson(res, 200, { ok: true, service: 'sanctum-link-hub', port });
      return;
    }

    if (req.method === 'GET' && (p === '/api/link/status' || p === '/api/link/state')) {
      sendJson(res, 200, getSnapshot());
      return;
    }

    if (p === '/api/link/director') {
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const updated = updateSection('director', body);
        sendJson(res, 200, { ok: true, director: updated });
        return;
      }
      sendJson(res, 200, state.director);
      return;
    }

    if (p === '/api/link/lyrics') {
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const updated = updateSection('lyrics', body);
        sendJson(res, 200, { ok: true, lyrics: updated });
        return;
      }
      sendJson(res, 200, state.lyrics);
      return;
    }

    if (p === '/api/link/stream') {
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const updated = updateSection('stream', body);
        sendJson(res, 200, { ok: true, stream: updated });
        return;
      }
      sendJson(res, 200, state.stream);
      return;
    }

    sendJson(res, 404, { ok: false, error: 'Endpoint no encontrado en Link Hub' });
  });

  function start() {
    return new Promise((resolve) => {
      let settled = false;
      server.once('error', (err) => {
        if (!settled) {
          settled = true;
          log('WARN', `Link Hub :${port} no pudo iniciar (${err.code || err.message}).`);
          resolve({ ok: false, port, error: err.message });
        }
      });
      server.listen(port, host, () => {
        if (!settled) {
          settled = true;
          log('INFO', `Link Hub activo en http://127.0.0.1:${port}`);
          resolve({ ok: true, port, addresses: getLocalAddresses(port) });
        }
      });
    });
  }

  function stop() {
    return new Promise((resolve) => {
      if (!server.listening) {
        resolve();
        return;
      }
      server.close(() => resolve());
    });
  }

  return {
    port,
    start,
    stop,
    getState: getSnapshot,
    updateDirectorState: (patch) => updateSection('director', patch)
  };
}

module.exports = { createLinkHub, getLocalAddresses };