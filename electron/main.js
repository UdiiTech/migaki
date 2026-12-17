const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, nativeImage } = require('electron');
const path = require('path');

let win = null;
let tray = null;
let trayEnabled = false;
let isQuitting = false;

ipcMain.handle('http:post', async (_e, { url, headers, body }) => {
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json };
});

function showWindow() {
  if (!win) return;
  win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
}

function setTray(enabled) {
  trayEnabled = !!enabled;
  if (trayEnabled && !tray) {
    try {
      const iconPath = path.join(__dirname, 'icon.png');
      let icon = nativeImage.createFromPath(iconPath);
      if (icon.isEmpty()) icon = nativeImage.createEmpty();
      tray = new Tray(icon);
      tray.setToolTip('Migaki');
      tray.setContextMenu(Menu.buildFromTemplate([
        { label: 'Show Migaki', click: showWindow },
        { type: 'separator' },
        { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
      ]));
      tray.on('click', showWindow);
      tray.on('double-click', showWindow);
    } catch { tray = null; }
  } else if (!trayEnabled && tray) {
    tray.destroy();
    tray = null;
  }
}

ipcMain.handle('tray:set', (_e, enabled) => { setTray(enabled); return true; });

ipcMain.handle('app:autostart', (_e, enabled) => {
  try {
    app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath });
  } catch {}
  return true;
});

ipcMain.handle('app:notify', (_e, { title, body }) => {
  try {
    if (Notification.isSupported()) new Notification({ title, body }).show();
  } catch {}
  return true;
});

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 900, minHeight: 620,
    backgroundColor: '#0f1020', autoHideMenuBar: true, title: 'Migaki',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  win.on('close', (e) => {
    if (trayEnabled && !isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
}

app.whenReady().then(() => {
  app.setAppUserModelId('com.udiitech.migaki');
  createWindow();
});
app.on('before-quit', () => { isQuitting = true; });
app.on('window-all-closed', () => app.quit());
