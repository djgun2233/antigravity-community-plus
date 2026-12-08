'use strict';

// Embedded main-process host for the Hakimi desktop pet plugin.
// Loaded directly by Antigravity's Electron main process (custom-theme-main.js)
// when ~/.gemini/config/plugins/hakimi-pet/ is installed and enabled.
// Reuses Antigravity's own Electron runtime: zero extra Electron binary, zero .bat launcher,
// automatic startup with Antigravity, and clean teardown when Antigravity exits.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BaseWindow, BrowserWindow, Menu, ipcMain, screen } = require('electron');

const PLUGIN_ROOT = __dirname;
const PROTOTYPE_DIR = path.join(PLUGIN_ROOT, 'prototype');

const { PetRuntimeCoordinator } = require(path.join(PROTOTYPE_DIR, 'src', 'pet-runtime'));
const { HostHttpBridge } = require(path.join(PROTOTYPE_DIR, 'src', 'host-bridge'));
const { isAllowedLocalPulseUrl } = require(path.join(PROTOTYPE_DIR, 'src', 'quota-hover'));

let coordinator = null;
let hostBridge = null;
let pulseRefreshTimer = null;
let ipcRegistered = false;
let isShuttingDown = false;
let quitHookBound = false;
let startPromise = null;
let registerAuxWindowHook = null;
let focusOrCreateHostWindowHook = null;

function resolveAssetsDir(explicit) {
  if (explicit && fs.existsSync(explicit)) return explicit;
  const candidates = [
    path.join(PLUGIN_ROOT, 'assets'),
    path.join(os.homedir(), '.gemini', 'config', 'plugins', 'hakimi-pet', 'assets'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'custom_theme', 'app', 'pet_assets'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'manifest.json'))) return dir;
  }
  return candidates[0];
}

function pulseMetricsUrl(port) {
  const keyPath = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'gemini-pulse', 'sidecars', 'pulse', 'pulse-key.txt');
  const key = fs.readFileSync(keyPath, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/.test(key)) return null;
  return `http://127.0.0.1:${port}/api/metrics?access=${key}`;
}
function detectLocalPulseMetricsUrl(getTelemetryPort) {
  try {
    if (typeof getTelemetryPort === 'function') {
      const p = Number(getTelemetryPort());
      if (Number.isInteger(p) && p >= 1 && p <= 65535) {
        return pulseMetricsUrl(p);
      }
    }
    const portFile = path.join(
      os.homedir(),
      '.gemini',
      'config',
      'plugins',
      'gemini-pulse',
      'sidecars',
      'pulse',
      'port.txt',
    );
    if (!fs.existsSync(portFile)) return null;
    const raw = fs.readFileSync(portFile, 'utf8').trim();
    if (!/^\d{1,5}$/.test(raw)) return null;
    const port = Number(raw);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return pulseMetricsUrl(port);
  } catch (_) {
    return null;
  }
}

function getDisplayWorkAreaForPoint(point) {
  const display = point
    ? screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) })
    : screen.getPrimaryDisplay();
  return display ? display.workArea : null;
}

function isFromPetWindow(event) {
  if (!coordinator || !event || !event.sender) return false;
  const win = coordinator.getPetWindow();
  return Boolean(win && !win.isDestroyed() && win.webContents === event.sender);
}

function findAntigravityHostWindow() {
  const petWin = coordinator ? coordinator.getPetWindow() : null;
  const seen = new Set();
  const baseWins = BaseWindow && typeof BaseWindow.getAllWindows === 'function' ? BaseWindow.getAllWindows() : [];
  const browserWins = BrowserWindow && typeof BrowserWindow.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : [];
  const all = [];
  for (const w of [...baseWins, ...browserWins]) {
    if (!w || seen.has(w) || (typeof w.isDestroyed === 'function' && w.isDestroyed())) continue;
    seen.add(w);
    if (petWin && w === petWin) continue;
    all.push(w);
  }
  if (all.length === 0) return null;
  const visible = all.find((w) => typeof w.isVisible === 'function' && w.isVisible());
  return visible || all[0];
}

function focusAntigravityHostWindow(options = {}) {
  if (typeof focusOrCreateHostWindowHook === 'function') {
    const res = focusOrCreateHostWindowHook(options);
    if (res && res.ok) {
      setTimeout(() => {
        try {
          const pw = coordinator ? coordinator.getPetWindow() : null;
          if (pw && !pw.isDestroyed()) pw.setAlwaysOnTop(true, 'screen-saver');
        } catch (_) {}
      }, 90);
      return res;
    }
  }
  const mode = options && options.mode === 'toggle' ? 'toggle' : 'show';
  const hostWin = findAntigravityHostWindow();
  if (!hostWin) {
    try {
      if (app && typeof app.emit === 'function') app.emit('activate');
    } catch (_) {}
    return { ok: false, action: 'activate-emitted' };
  }
  try {
    if (mode === 'toggle' && !hostWin.isMinimized() && hostWin.isVisible() && hostWin.isFocused()) {
      hostWin.minimize();
      return { ok: true, action: 'minimized' };
    }
    if (hostWin.isMinimized()) hostWin.restore();
    if (!hostWin.isVisible()) hostWin.show();
    if (process.platform === 'win32' && typeof hostWin.setAlwaysOnTop === 'function') {
      const wasOnTop = typeof hostWin.isAlwaysOnTop === 'function' ? hostWin.isAlwaysOnTop() : false;
      if (!wasOnTop) {
        hostWin.setAlwaysOnTop(true);
        setTimeout(() => {
          try {
            if (!hostWin.isDestroyed()) hostWin.setAlwaysOnTop(false);
          } catch (_) {}
          try {
            const pw = coordinator ? coordinator.getPetWindow() : null;
            if (pw && !pw.isDestroyed()) pw.setAlwaysOnTop(true, 'screen-saver');
          } catch (_) {}
        }, 60);
      }
    }
    hostWin.focus();
    return { ok: true, action: 'focused' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

function createPetBrowserWindow(winOpts) {
  const win = new BrowserWindow({
    x: winOpts.x,
    y: winOpts.y,
    width: winOpts.width,
    height: winOpts.height,
    frame: false,
    transparent: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    movable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    focusable: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(PROTOTYPE_DIR, 'preload-pet.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  if (typeof registerAuxWindowHook === 'function') {
    try { registerAuxWindowHook(win); } catch (_) {}
  }
  win.loadFile(path.join(PROTOTYPE_DIR, 'renderer', 'pet.html'));

  win.on('blur', () => {
    if (coordinator && !isShuttingDown) {
      coordinator.handlePetBlur();
    }
  });

  win.webContents.on('did-finish-load', () => {
    if (coordinator && !win.isDestroyed()) {
      win.webContents.send('pet:snapshot', coordinator.getSnapshot());
    }
  });

  return win;
}

function popupNativeContextMenu() {
  if (!coordinator) return;
  const win = coordinator.getPetWindow();
  if (!win || win.isDestroyed()) return;
  const items = coordinator.getContextMenuItems();
  const template = items.map((item) => {
    if (item.type === 'separator') {
      return { type: 'separator' };
    }
    if (item.type === 'checkbox') {
      return {
        label: item.label,
        type: 'checkbox',
        checked: Boolean(item.checked),
        click: (menuItem) => {
          coordinator.setSoundEnabled(Boolean(menuItem.checked));
        },
      };
    }
    if (item.sizes) {
      return {
        label: item.label,
        submenu: item.sizes.map((percent) => ({
          label: `${percent}%`,
          type: 'radio',
          checked: percent === item.value,
          click: () => coordinator.setPetSize(percent),
        })),
      };
    }
    return {
      label: item.label,
      enabled: item.enabled !== false,
      click: () => {
        void coordinator.executeAction(item.id);
      },
    };
  });
  const menu = Menu.buildFromTemplate(template);
  menu.popup({
    window: win,
    callback: () => {
      if (coordinator && !isShuttingDown) {
        coordinator.setMenuOpen(false);
      }
    },
  });
}

function registerPetIpcHandlers() {
  if (ipcRegistered) return;
  ipcRegistered = true;

  ipcMain.on('pet:hover-hit', (event, isOpaque) => {
    if (isFromPetWindow(event)) {
      coordinator.handlePetHoverHit(Boolean(isOpaque));
    }
  });

  ipcMain.on('pet:pointer-down', (event, payload) => {
    if (!isFromPetWindow(event)) return;
    const pt = screen.getCursorScreenPoint();
    coordinator.handlePetPress(pt, payload ? payload.gestureId : null);
  });

  ipcMain.on('pet:pointer-move', (event, payload) => {
    if (!isFromPetWindow(event)) return;
    const pt = screen.getCursorScreenPoint();
    coordinator.handlePointerMove(pt, payload ? payload.gestureId : null);
  });

  ipcMain.on('pet:pointer-up', (event, payload) => {
    if (!isFromPetWindow(event)) return;
    const pt = screen.getCursorScreenPoint();
    coordinator.handlePointerRelease(pt, payload ? payload.gestureId : null);
  });

  ipcMain.on('pet:cancel', (event, reason) => {
    if (!isFromPetWindow(event)) return;
    coordinator.handleCancel(typeof reason === 'string' ? reason : 'pet-cancel');
  });

  ipcMain.on('pet:open-context-menu', (event) => {
    if (!isFromPetWindow(event)) return;
    popupNativeContextMenu();
  });

  ipcMain.on('pet:focus-host', (event, payload) => {
    if (!isFromPetWindow(event)) return;
    coordinator.focusHostWindow(payload || {});
  });

  try {
    ipcMain.handle('pet:execute-action', async (event, actionId) => {
      if (!isFromPetWindow(event)) return null;
      return coordinator.executeAction(actionId);
    });
  } catch (_) {}

  try {
    ipcMain.handle('pet:get-glb-model', (event) => {
      if (!isFromPetWindow(event)) return null;
      return coordinator ? coordinator.getGlbModelBase64() : null;
    });
  } catch (_) {}
}

function getBridgeInfo() {
  if (!hostBridge || !hostBridge.port || !hostBridge.token) return null;
  return { port: hostBridge.port, token: hostBridge.token };
}

function isRunning() {
  return Boolean(coordinator && hostBridge && !isShuttingDown);
}

async function start(options = {}) {
  if (isRunning()) return getBridgeInfo();
  if (startPromise) return startPromise;

  startPromise = (async () => {
    isShuttingDown = false;
    registerAuxWindowHook = typeof options.registerAuxWindow === 'function' ? options.registerAuxWindow : null;
    focusOrCreateHostWindowHook = typeof options.focusOrCreateHostWindow === 'function' ? options.focusOrCreateHostWindow : null;
    if (app && typeof app.whenReady === 'function' && !app.isReady()) {
      await app.whenReady();
    }

    const assetsDir = resolveAssetsDir(options.assetsDir);
    const primaryWorkArea = screen.getPrimaryDisplay().workArea;
    const initialPulse = detectLocalPulseMetricsUrl(options.getTelemetryPort);
    const safePulseUrl = isAllowedLocalPulseUrl(initialPulse) ? initialPulse : null;
    const renderMode = 'four-state-3d';

    coordinator = new PetRuntimeCoordinator({
      workArea: primaryWorkArea,
      assetsDir,
      pulseUrl: safePulseUrl,
      renderMode,
      idleActivityDelayMs: options.idleActivityDelayMs || null,
      createPetWindow: createPetBrowserWindow,
      getCursorScreenPoint: () => screen.getCursorScreenPoint(),
      getDisplayWorkArea: getDisplayWorkAreaForPoint,
      isHostConnected: () => Boolean(hostBridge && hostBridge.hasConnectedHost()),
      onFocusHost: (opts) => focusAntigravityHostWindow(opts),
      emitToPetRenderer: (snapshot) => {
        const win = coordinator ? coordinator.getPetWindow() : null;
        if (win && !win.isDestroyed()) {
          win.webContents.send('pet:snapshot', snapshot);
        }
      },
      emitAudioCommand: (audioPayload) => {
        const win = coordinator ? coordinator.getPetWindow() : null;
        if (win && !win.isDestroyed()) {
          win.webContents.send('pet:play-audio', audioPayload);
        }
      },
      emitGazeUpdate: (gazePayload) => {
        const win = coordinator ? coordinator.getPetWindow() : null;
        if (win && !win.isDestroyed()) {
          win.webContents.send('pet:gaze', gazePayload);
        }
      },
      emitToHost: (eventMsg) => {
        if (hostBridge) {
          hostBridge.sendPetEvent(eventMsg);
        }
      },
    });

    registerPetIpcHandlers();

    hostBridge = new HostHttpBridge({
      coordinator,
      bridgeFilePath: options.bridgeFilePath || undefined,
    });
    const info = await hostBridge.start();
    coordinator.ensurePetWindow();

    if (!quitHookBound && app && typeof app.on === 'function') {
      quitHookBound = true;
      app.on('before-quit', () => {
        void stop('app-before-quit');
      });
    }

    return { port: info.port, token: info.token };
  })();

  try {
    return await startPromise;
  } catch (err) {
    console.error('[hakimi-pet] embedded start failed:', err && err.message);
    await stop('start-failed');
    return null;
  } finally {
    startPromise = null;
  }
}

async function stop(reason = 'plugin-stop') {
  if (isShuttingDown) return;
  isShuttingDown = true;
  if (pulseRefreshTimer) {
    clearInterval(pulseRefreshTimer);
    pulseRefreshTimer = null;
  }
  if (hostBridge) {
    try {
      await hostBridge.stop();
    } catch (_) {}
    hostBridge = null;
  }
  if (coordinator) {
    try {
      coordinator.dispose(reason);
    } catch (_) {}
    coordinator = null;
  }
}

module.exports = {
  start,
  stop,
  getBridgeInfo,
  isRunning,
};
