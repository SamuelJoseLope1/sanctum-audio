const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { startRemoteServer } = require('./remote-server.cjs');

let mainWin = null;
let remoteSrv = null;

function createMainWindow() {
  mainWin = new BrowserWindow({
    icon: path.join(__dirname, '../build/icon.ico'),
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#090d16',
    title: 'Sanctum Lyrics',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false
    }
  });

  mainWin.webContents.setWindowOpenHandler(() => ({
    action: 'allow',
    overrideBrowserWindowOptions: {
      icon: path.join(__dirname, '../build/icon.ico'),
      autoHideMenuBar: true,
      backgroundColor: '#000000',
      webPreferences: {
        backgroundThrottling: false
      }
    }
  }));

  mainWin.webContents.on('did-create-window', (childWin) => {
    childWin.setMenuBarVisibility(false);
    childWin.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F11') {
        event.preventDefault();
        childWin.setFullScreen(!childWin.isFullScreen());
      } else if (input.type === 'keyDown' && input.key === 'Escape' && childWin.isFullScreen()) {
        event.preventDefault();
        childWin.setFullScreen(false);
      }
    });
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWin.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWin.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWin.on('closed', () => {
    mainWin = null;
  });
}

function initRemote() {
  try {
    remoteSrv = startRemoteServer(
      (cmd) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send('sanctum-remote-cmd', cmd);
        }
      },
      (count) => {
        for (const win of BrowserWindow.getAllWindows()) {
          if (!win.isDestroyed()) win.webContents.send('sanctum-remote-clients', count);
        }
      },
      9876
    );
  } catch (err) {
    console.error('Error iniciando servidor remoto:', err);
  }
}

ipcMain.handle('sanctum-remote-info', () => {
  if (!remoteSrv) return { urls: ['http://127.0.0.1:9876'], clients: 0, port: 9876 };
  return { urls: remoteSrv.getUrls(), clients: remoteSrv.getClientCount(), port: remoteSrv.port };
});

ipcMain.on('sanctum-remote-state', (_ev, st) => {
  if (remoteSrv) remoteSrv.broadcastState(st);
});

ipcMain.handle('sanctum-get-displays', () => {
  const primaryId = screen.getPrimaryDisplay().id;
  return screen.getAllDisplays().map((d, idx) => ({
    id: `disp-${d.id}`,
    label: `${d.label || `Pantalla ${idx + 1}`} (${d.bounds.width}x${d.bounds.height})${d.id === primaryId ? ' · Principal' : ''}`,
    left: d.bounds.x,
    top: d.bounds.y,
    width: d.bounds.width,
    height: d.bounds.height,
    isPrimary: d.id === primaryId
  }));
});

app.setAppUserModelId('com.sanctum.lyrics');
app.whenReady().then(() => {
  initRemote();
  createMainWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});