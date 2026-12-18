'use strict';

const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');
const { createLinkHub } = require('./link-hub.cjs');

let mainWindow = null;
let linkHub = null;

function getLogPath() {
  return path.join(app.getPath('userData'), 'director-main.log');
}

function getAuthPath() {
  return path.join(app.getPath('userData'), 'sanctum-director-auth.json');
}

function writeLog(level, message) {
  const line = `[${new Date().toISOString()}] [${level}] ${String(message)}\n`;
  try {
    const logPath = getLogPath();
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, line, 'utf8');
  } catch {
    // noop
  }
  if (level === 'ERROR') console.error(line.trim());
  else console.log(line.trim());
}

function atomicWriteJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function loadAuthStore() {
  const filePath = getAuthPath();
  try {
    if (!fs.existsSync(filePath)) {
      return { users: [], activeSession: null };
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      users: Array.isArray(raw.users) ? raw.users : [],
      activeSession: raw.activeSession || null
    };
  } catch (err) {
    writeLog('ERROR', `No se pudo leer auth store: ${err.message}`);
    return { users: [], activeSession: null };
  }
}

function saveAuthStore(store) {
  atomicWriteJson(getAuthPath(), store);
}

function hashPassword(password, saltHex) {
  const derived = crypto.scryptSync(String(password), saltHex, 64, {
    N: 16384,
    r: 8,
    p: 1
  });
  return derived.toString('hex');
}

function verifyPassword(password, saltHex, expectedHashHex) {
  try {
    const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
    const expected = Buffer.from(String(expectedHashHex), 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function sanitizeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role || 'director',
    createdAt: u.createdAt
  };
}

function registerIpcHandlers() {
  ipcMain.handle('auth:list-users-count', () => {
    const store = loadAuthStore();
    return { ok: true, count: store.users.length };
  });

  ipcMain.handle('auth:get-session', () => {
    const store = loadAuthStore();
    const token = store.activeSession?.token;
    const userId = store.activeSession?.userId;
    const user = token && userId ? store.users.find((u) => u.id === userId) : null;
    return {
      ok: true,
      hasUsers: store.users.length > 0,
      user: user ? sanitizeUser(user) : null
    };
  });

  ipcMain.handle('auth:register', (_event, payload = {}) => {
    const name = String(payload.name || '').trim();
    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || '');

    if (!name || !email) {
      return { ok: false, error: 'Ingresa nombre y correo/usuario.' };
    }
    if (password.length < 6) {
      return { ok: false, error: 'La contrasena debe tener al menos 6 caracteres.' };
    }

    const store = loadAuthStore();
    if (store.users.some((u) => u.email === email)) {
      return { ok: false, error: 'Ya existe una cuenta local con ese correo/usuario.' };
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(password, salt);
    const user = {
      id: `usr_${crypto.randomBytes(8).toString('hex')}`,
      name,
      email,
      role: 'director',
      salt,
      passwordHash,
      createdAt: new Date().toISOString()
    };

    store.users.push(user);
    store.activeSession = {
      token: crypto.randomBytes(24).toString('hex'),
      userId: user.id,
      createdAt: new Date().toISOString()
    };
    saveAuthStore(store);
    writeLog('INFO', `Cuenta local creada: ${email}`);
    return { ok: true, user: sanitizeUser(user) };
  });

  ipcMain.handle('auth:login', (_event, payload = {}) => {
    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || '');
    const store = loadAuthStore();
    const user = store.users.find((u) => u.email === email);

    if (!user || !verifyPassword(password, user.salt, user.passwordHash)) {
      return { ok: false, error: 'Correo/usuario o contrasena incorrectos.' };
    }

    store.activeSession = {
      token: crypto.randomBytes(24).toString('hex'),
      userId: user.id,
      createdAt: new Date().toISOString()
    };
    saveAuthStore(store);
    writeLog('INFO', `Sesion local iniciada: ${email}`);
    return { ok: true, user: sanitizeUser(user) };
  });

  ipcMain.handle('auth:logout', () => {
    const store = loadAuthStore();
    store.activeSession = null;
    saveAuthStore(store);
    return { ok: true };
  });

  ipcMain.handle('link:get-status', () => {
    if (!linkHub) return { ok: false, apps: [] };
    return linkHub.getState();
  });

  ipcMain.handle('link:update-director', (_event, patch = {}) => {
    if (!linkHub) return { ok: false };
    return { ok: true, director: linkHub.updateDirectorState(patch) };
  });

  ipcMain.handle('app:get-info', () => ({
    version: app.getVersion(),
    isPackaged: app.isPackaged,
    userData: app.getPath('userData'),
    logPath: getLogPath(),
    linkPort: linkHub ? linkHub.port : 9800
  }));

  ipcMain.handle('app:toggle-devtools', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.toggleDevTools();
      return { ok: true };
    }
    return { ok: false };
  });

  ipcMain.handle('app:open-logs-folder', () => {
    const logPath = getLogPath();
    if (fs.existsSync(logPath)) {
      shell.showItemInFolder(logPath);
    } else {
      void shell.openPath(app.getPath('userData'));
    }
    return { ok: true };
  });

  ipcMain.handle('app:open-external', (_event, targetUrl) => {
    try {
      const u = new URL(String(targetUrl || ''));
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        void shell.openExternal(u.toString());
        return { ok: true };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  });
}

function probeUrl(url, timeoutMs = 250) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => {
      res.resume();
      resolve(res.statusCode && res.statusCode < 500);
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

async function resolveStartTarget() {
  const envUrl = process.env.VITE_DEV_SERVER_URL || process.env.ELECTRON_START_URL;
  if (envUrl) return { type: 'url', value: envUrl };

  if (!app.isPackaged) {
    const ports = [5173, 5174, 5175, 5180, 3000, 4173];
    for (const p of ports) {
      const candidate = `http://127.0.0.1:${p}`;
      const ok = await probeUrl(candidate);
      if (ok) return { type: 'url', value: candidate };
    }
  }

  const distIndex = path.join(__dirname, '..', 'dist', 'index.html');
  return { type: 'file', value: distIndex };
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#090b12',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show();
  });

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.type !== 'keyDown') return;
    const isF12 = input.key === 'F12';
    const isToggle = (input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i';
    if (isF12 || isToggle) {
      mainWindow.webContents.toggleDevTools();
    }
  });

  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    writeLog('ERROR', `did-fail-load (${code}) ${desc} -> ${url}`);
  });

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    writeLog('ERROR', `render-process-gone: ${details.reason} (exit=${details.exitCode})`);
  });

  mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) {
      writeLog('ERROR', `Renderer [${sourceId}:${line}] ${message}`);
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const target = await resolveStartTarget();
  writeLog('INFO', `Cargando UI desde ${target.type}: ${target.value}`);
  if (target.type === 'url') {
    await mainWindow.loadURL(target.value);
  } else if (fs.existsSync(target.value)) {
    await mainWindow.loadFile(target.value);
  } else {
    writeLog('ERROR', `No se encontro ${target.value} ni servidor Vite activo.`);
    mainWindow.show();
    await mainWindow.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          '<body style="background:#090b12;color:#f4f4f5;font-family:sans-serif;padding:32px;"><h2>Sanctum Director</h2><p>No se encontro servidor Vite activo ni dist/index.html. Ejecuta <code>npm run electron:dev</code> o revisa F12 / director-main.log.</p></body>'
        )
    );
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    writeLog('INFO', 'Iniciando Sanctum Director...');
    linkHub = createLinkHub({ log: writeLog });
    await linkHub.start();
    registerIpcHandlers();
    await createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createWindow();
      }
    });
  });

  app.on('before-quit', () => {
    if (linkHub) {
      void linkHub.stop();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  process.on('uncaughtException', (err) => {
    writeLog('ERROR', `uncaughtException: ${err.stack || err.message}`);
  });

  process.on('unhandledRejection', (reason) => {
    writeLog('ERROR', `unhandledRejection: ${String(reason)}`);
  });
}