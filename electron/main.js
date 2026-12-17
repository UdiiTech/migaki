const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

ipcMain.handle('http:post', async (_e, { url, headers, body }) => {
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json };
});

function createWindow() {
  const win = new BrowserWindow({
    width: 480, height: 860, minWidth: 360, backgroundColor: '#0f1020', autoHideMenuBar: true, title: 'Migaki',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true },
  });
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
