const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  ipcMain,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_APP_URL =
  'https://ais-pre-fiqdlu4ssymtbp7fppcge2-1026351298059.asia-southeast1.run.app';

const AUTH_HOSTS = new Set([
  'accounts.google.com',
  'accounts.youtube.com',
  'apis.google.com',
  'content.googleapis.com',
]);

let mainWindow = null;
let promptWindow = null;

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function isValidAppUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function loadAppUrl() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && isValidAppUrl(parsed.appUrl)) {
      return parsed.appUrl.trim();
    }
  } catch {
    // Use default URL on first launch
  }
  return DEFAULT_APP_URL;
}

function saveAppUrl(nextUrl) {
  const clean = String(nextUrl || '').trim();
  if (!isValidAppUrl(clean)) return false;
  fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
  fs.writeFileSync(
    getConfigPath(),
    JSON.stringify({ appUrl: clean }, null, 2),
    'utf8'
  );
  return true;
}

function loadWindowState() {
  const fallback = { width: 1380, height: 880, isMaximized: false };
  try {
    const raw = fs.readFileSync(getWindowStatePath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.width === 'number' &&
      typeof parsed.height === 'number'
    ) {
      return {
        x: typeof parsed.x === 'number' ? parsed.x : undefined,
        y: typeof parsed.y === 'number' ? parsed.y : undefined,
        width: Math.max(1024, parsed.width),
        height: Math.max(680, parsed.height),
        isMaximized: Boolean(parsed.isMaximized),
      };
    }
  } catch {
    // Default window bounds
  }
  return fallback;
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = isMaximized ? win.getNormalBounds() : win.getBounds();
    fs.mkdirSync(path.dirname(getWindowStatePath()), { recursive: true });
    fs.writeFileSync(
      getWindowStatePath(),
      JSON.stringify({ ...bounds, isMaximized }, null, 2),
      'utf8'
    );
  } catch {
    // Ignore non-fatal state write errors
  }
}

function isAllowedAuthOrAppPopup(targetUrl, appUrl) {
  try {
    const target = new URL(targetUrl);
    if (target.protocol !== 'https:' && target.protocol !== 'http:') {
      return false;
    }
    const appOrigin = new URL(appUrl).origin;
    if (target.origin === appOrigin) return true;
    if (AUTH_HOSTS.has(target.hostname)) return true;
    if (
      target.hostname.endsWith('.firebaseapp.com') ||
      target.hostname.endsWith('.web.app')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function openServerUrlDialog() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (promptWindow && !promptWindow.isDestroyed()) {
    promptWindow.focus();
    return;
  }

  const currentUrl = loadAppUrl();
  promptWindow = new BrowserWindow({
    width: 520,
    height: 250,
    parent: mainWindow,
    modal: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    title: 'Change Server URL',
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload-prompt.cjs'),
    },
  });

  promptWindow.loadFile(path.join(__dirname, 'server-url.html'), {
    query: {
      current: currentUrl,
      defaultUrl: DEFAULT_APP_URL,
    },
  });
  promptWindow.on('closed', () => {
    promptWindow = null;
  });
}

function buildAppMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'App',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.loadURL(loadAppUrl());
            }
          },
        },
        {
          label: 'Force Reload',
          accelerator: 'CmdOrCtrl+Shift+R',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.reloadIgnoringCache();
            }
          },
        },
        {
          label: 'Print / Save PDF...',
          accelerator: 'CmdOrCtrl+P',
          click: () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.print({ printBackground: true });
            }
          },
        },
        { type: 'separator' },
        {
          label: 'Change Server URL...',
          click: () => openServerUrlDialog(),
        },
        {
          label: 'Reset Server URL to Default',
          click: () => {
            saveAppUrl(DEFAULT_APP_URL);
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.loadURL(DEFAULT_APP_URL);
            }
          },
        },
        {
          label: 'Open in System Browser',
          click: () => shell.openExternal(loadAppUrl()),
        },
        { type: 'separator' },
        {
          label: 'Clear Cache & Sign Out',
          click: async () => {
            const result = await dialog.showMessageBox(mainWindow, {
              type: 'question',
              buttons: ['Cancel', 'Clear & Reload'],
              defaultId: 1,
              title: 'Clear Session',
              message: 'Clear cached desktop session and sign out?',
            });
            if (result.response === 1) {
              await session.defaultSession.clearStorageData();
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.loadURL(loadAppUrl());
              }
            }
          },
        },
        ...(isMac ? [] : [{ type: 'separator' }, { role: 'quit' }]),
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow() {
  const state = loadWindowState();
  const appUrl = loadAppUrl();

  // Strip Electron token from User-Agent so Firebase/Google OAuth popups operate cleanly
  const cleanUa = session.defaultSession
    .getUserAgent()
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*foundrycast-erp-desktop\/[^\s]+/gi, '');
  session.defaultSession.setUserAgent(cleanUa);

  mainWindow = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 1024,
    minHeight: 680,
    title: 'FoundryCast ERP',
    icon: path.join(__dirname, 'icon.png'),
    backgroundColor: '#0f172a',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  if (state.isMaximized) {
    mainWindow.maximize();
  }

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const activeAppUrl = loadAppUrl();
    if (isAllowedAuthOrAppPopup(url, activeAppUrl)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 560,
          height: 700,
          parent: mainWindow,
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
          },
        },
      };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      if (validatedURL && validatedURL.startsWith('file://')) return;
      mainWindow.loadFile(path.join(__dirname, 'offline.html'), {
        query: {
          url: loadAppUrl(),
          err: `${errorDescription} (${errorCode})`,
        },
      });
    }
  );

  mainWindow.webContents.session.webRequest.onCompleted(
    { urls: ['http://*/*', 'https://*/*'] },
    (details) => {
      if (
        details.resourceType === 'mainFrame' &&
        details.statusCode >= 400 &&
        mainWindow &&
        !mainWindow.isDestroyed()
      ) {
        const activeUrl = loadAppUrl();
        if (details.url.startsWith(activeUrl)) {
          mainWindow.loadFile(path.join(__dirname, 'offline.html'), {
            query: {
              url: activeUrl,
              err: `HTTP ${details.statusCode} — Server URL not active or not deployed yet`,
            },
          });
        }
      }
    }
  );

  mainWindow.on('close', () => saveWindowState(mainWindow));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(appUrl);
}

ipcMain.handle('prompt-save-url', (_event, nextUrl) => {
  const ok = saveAppUrl(nextUrl);
  if (ok && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.loadURL(loadAppUrl());
  }
  return ok;
});

ipcMain.handle('open-server-url-dialog', () => {
  openServerUrlDialog();
});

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

  app.whenReady().then(() => {
    buildAppMenu();
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
