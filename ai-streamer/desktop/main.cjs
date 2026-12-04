// Mei Studio: runs the Mei server inside the app, opens the studio window, and a "Mei Stage" window
// that TikTok LIVE Studio (or OBS) can capture as a window source.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const { pathToFileURL } = require('node:url');

if (!app.requestSingleInstanceLock()) { app.quit(); return; }
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); // her voice must play with no click

// the server: desktop/app/ once prepared, else the folder one up (running from the source)
const serverDir = fs.existsSync(path.join(__dirname, 'app', 'server.mjs')) ? path.join(__dirname, 'app') : path.join(__dirname, '..');
let studio = null, stage = null, port = 0;

function freePort(preferred) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => { const t = net.createServer(); t.listen(0, '127.0.0.1', () => { const p = t.address().port; t.close(() => resolve(p)); }); });
    s.listen(preferred, '127.0.0.1', () => s.close(() => resolve(preferred)));
  });
}

async function startServer() {
  process.env.MEI_DATA_DIR = path.join(app.getPath('userData'), 'mei-data'); // her face, mouths and keys live here, not in the install folder
  port = await freePort(8787);
  process.env.PORT = String(port);
  await import(pathToFileURL(path.join(serverDir, 'server.mjs')).href);
}

const base = () => `http://127.0.0.1:${port}`;
const web = { contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false };

function openStudio() {
  if (studio && !studio.isDestroyed()) { studio.show(); studio.focus(); return; }
  studio = new BrowserWindow({ width: 1180, height: 860, title: 'Mei Studio', backgroundColor: '#1b1030', autoHideMenuBar: true,
    webPreferences: { ...web, preload: path.join(__dirname, 'preload.cjs') } });
  studio.loadURL(base() + '/studio.html');
  studio.webContents.setWindowOpenHandler(({ url }) => { if (!url.startsWith(base())) { shell.openExternal(url); return { action: 'deny' }; } return { action: 'allow' }; });
  studio.on('closed', () => { studio = null; app.quit(); });
}

function openStage(url) {
  const target = base() + (url && url.startsWith('/') ? url : '/?autostart=1&chat=0');
  if (stage && !stage.isDestroyed()) { stage.loadURL(target); stage.show(); return; }
  // 9:16 like a phone screen; the title "Mei Stage" is what the window capture lists
  stage = new BrowserWindow({ width: 540, height: 960, minWidth: 270, minHeight: 480, title: 'Mei Stage', backgroundColor: '#1b1030', autoHideMenuBar: true,
    webPreferences: { ...web } });
  stage.setAspectRatio(9 / 16);
  stage.on('page-title-updated', (e) => e.preventDefault()); // keep the title steady so the capture keeps finding it
  stage.loadURL(target);
  stage.on('closed', () => { stage = null; });
}

ipcMain.handle('open-stage', (_e, url) => openStage(url));

app.on('second-instance', () => openStudio());
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  try { await startServer(); } catch (e) { require('electron').dialog.showErrorBox('Mei Studio could not start', String(e && e.message || e)); app.quit(); return; }
  openStudio();
});
app.on('window-all-closed', () => app.quit());
