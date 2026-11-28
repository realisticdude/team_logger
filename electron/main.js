const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog } = require('electron');
const path = require('path');
const screenshotService = require('./screenshotService');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let lastToken = null;      // last seen login token (so 'offline' can still be sent after logout/close)
let offlineSent = false;   // quit sequence: send 'offline' once, then really quit

// Timer state lives here (main process). Tracking — heartbeats and screenshots — runs ONLY
// while the employee has pressed "Start Timer"; logging in alone never starts it.
const timer = { running: false, startedAt: null };

// ---------- Single instance: a second launch focuses the existing window ----------
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

// ---------- Icons (drawn in code, so there is no image file that can go missing) ----------
// A filled circle: green while the timer runs, grey while stopped.
function makeIcon(running, size = 32) {
  const [r, g, b] = running ? [34, 197, 94] : [107, 114, 128];
  const buf = Buffer.alloc(size * size * 4);
  const c = (size - 1) / 2;
  const radius = size / 2 - 1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      const alpha = Math.max(0, Math.min(1, radius - d + 0.5)); // anti-aliased edge
      const inner = d < radius * 0.45; // white centre dot
      const i = (y * size + x) * 4; // BGRA
      buf[i] = inner ? 255 : b;
      buf[i + 1] = inner ? 255 : g;
      buf[i + 2] = inner ? 255 : r;
      buf[i + 3] = Math.round(alpha * 255);
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function showWindow() {
  if (!mainWindow) return createWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

// ---------- Timer control ----------
function broadcastTimer() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('timer:status', { ...timer });
  }
  updateTray();
}

async function readToken() {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  try {
    return await mainWindow.webContents.executeJavaScript('localStorage.getItem("team-logger-token")');
  } catch {
    return null;
  }
}

async function startTimer() {
  if (timer.running) return { ...timer };
  const token = await readToken();
  if (!token) return { ...timer, error: 'Please log in first.' };
  timer.running = true;
  timer.startedAt = Date.now();
  screenshotService.startScreenshotService(token);
  console.log('Timer started.');
  broadcastTimer();
  return { ...timer };
}

function stopTimer(reason = 'user') {
  if (!timer.running) return { ...timer };
  screenshotService.stopScreenshotService();
  timer.running = false;
  timer.startedAt = null;
  console.log(`Timer stopped (${reason}).`);
  broadcastTimer();
  // Still logged in with the app open -> show as Away straight away (not after the next tick).
  if ((reason === 'user' || reason === 'tray') && lastToken) {
    screenshotService.sendPresence(lastToken, 'away');
  }
  return { ...timer };
}

// ---------- Presence (app open / closed) ----------
// Timer running  -> the screenshot service sends active/idle heartbeats (counted as work time).
// Timer stopped  -> 'away' every 30s while the app is open and someone is logged in.
// Logout / quit  -> 'offline' once. If the PC just switches off, the dashboard shows Offline
//                   after 2 minutes without any heartbeat.
const PRESENCE_EVERY_MS = 30 * 1000;
let lastPresenceAt = 0;

async function presenceTick() {
  const token = await readToken();
  if (!token) {
    if (lastToken) {
      if (timer.running) stopTimer('logged out');
      screenshotService.sendPresence(lastToken, 'offline');
      lastToken = null;
    }
    return;
  }
  const isNewLogin = token !== lastToken;
  lastToken = token;
  if (timer.running) return;
  if (isNewLogin || Date.now() - lastPresenceAt >= PRESENCE_EVERY_MS) {
    lastPresenceAt = Date.now();
    screenshotService.sendPresence(token, 'away');
  }
}

// The backend rejected the token (expired/invalid): tracking stopped itself.
screenshotService.setOnUnauthorized(() => {
  timer.running = false;
  timer.startedAt = null;
  broadcastTimer();
});

ipcMain.handle('timer:start', () => startTimer());
ipcMain.handle('timer:stop', () => stopTimer('user'));
ipcMain.handle('timer:status', () => ({ ...timer }));

// ---------- Tray ----------
function formatElapsed(ms) {
  const s = Math.floor(ms / 1000);
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  const m = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  return `${h}:${m}`;
}

function updateTray() {
  if (!tray) return;
  tray.setImage(makeIcon(timer.running, 16));
  tray.setToolTip(
    timer.running
      ? `Team Logger — timer running (${formatElapsed(Date.now() - timer.startedAt)})`
      : 'Team Logger — timer stopped'
  );
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open Team Logger', click: showWindow },
      { type: 'separator' },
      timer.running
        ? { label: 'Stop Timer', click: () => stopTimer('tray') }
        : { label: 'Start Timer', click: () => startTimer() },
      { type: 'separator' },
      { label: 'Quit', click: () => quitApp() },
    ])
  );
}

function createTray() {
  tray = new Tray(makeIcon(false, 16));
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
  updateTray();
  // Keep the tooltip's elapsed time fresh.
  setInterval(() => timer.running && updateTray(), 60 * 1000).unref?.();
}

// ---------- Quit ----------
function quitApp() {
  isQuitting = true;
  stopTimer('quit');
  app.quit();
}

// ---------- Window ----------
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    icon: makeIcon(false, 64),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  if (!app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../frontend/dist/index.html'));
  }

  // Minimise behaves normally: the app stays in the taskbar (it is never hidden).

  // Closing the window: if the timer is running, ask; otherwise quit normally.
  mainWindow.on('close', (event) => {
    if (isQuitting || !timer.running) {
      isQuitting = true;
      stopTimer('quit');
      return;
    }
    event.preventDefault();
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'question',
      buttons: ['Keep running (minimise)', 'Stop timer and quit', 'Cancel'],
      defaultId: 0,
      cancelId: 2,
      title: 'Team Logger',
      message: 'Your timer is still running.',
      detail: 'Keep it running in the taskbar, or stop the timer and quit Team Logger?',
    });
    if (choice === 0) mainWindow.minimize();
    if (choice === 1) quitApp();
  });

  // Every 5s: notice login/logout quickly, stop tracking on logout, keep 'away' presence fresh.
  const tokenWatch = setInterval(presenceTick, 5000);

  mainWindow.on('closed', () => {
    clearInterval(tokenWatch);
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  if (!gotLock) return;
  createTray();
  createWindow();
});

app.on('before-quit', (event) => {
  isQuitting = true;
  stopTimer('quit');
  if (offlineSent || !lastToken) return;
  // Hold the quit briefly so the dashboard flips to Offline immediately.
  event.preventDefault();
  offlineSent = true;
  const token = lastToken;
  lastToken = null;
  screenshotService.sendPresence(token, 'offline', 3000).finally(() => app.quit());
});

app.on('window-all-closed', () => {
  // The window only closes for real when quitting, so quit the whole app (no hidden process).
  app.quit();
});

app.on('activate', () => showWindow());
