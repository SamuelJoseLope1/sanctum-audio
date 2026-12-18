const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    icon: require('path').join(__dirname, '../build/icon.ico'), width: 1340, height: 860, title: 'Sanctum Keys', webPreferences: { nodeIntegration: false, contextIsolation: true } });
  win.loadFile(path.join(__dirname, '../dist/index.html'));
}

app.setAppUserModelId('com.sanctum.keys');
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
