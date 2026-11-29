'use strict';
// Explorer launcher for the decompiled Discord desktop client.
//
// What it does (without touching the decompiled sources):
//  * keeps all app data in ./.explorer-data so a real Discord install is never touched
//  * feeds the bootstrapper a dev build_info.json using "localModulesRoot", which is
//    Discord's own dev mode: no Squirrel, no updater.node, no module downloads
//  * maps discord_desktop_core to the decompiled core; the prebuilt native binaries in
//    ./others are NOT loaded (voice, overlay, game detection etc. are unavailable)
//  * turns off Electron's preload sandbox (added in Electron 20) because Discord's
//    preloads were written for Electron 13 and require() local files

const path = require('path');
const Module = require('module');
const electron = require('electron');
const { app } = electron;

const ROOT = path.join(__dirname, '..');
const BOOTSTRAP_DIR = path.join(ROOT, 'discord', 'bootstrap');
// EXPLORER_DATA_DIR lets you run a second, separate profile (e.g. with --multi-instance).
// Installed (packaged) builds can't write inside their app folder: they use %APPDATA%\Larpcord.
const DATA_DIR = process.env.EXPLORER_DATA_DIR ||
  (app.isPackaged ? path.join(app.getPath('appData'), 'Larpcord') : path.join(ROOT, '.explorer-data'));
const BUILD_INFO = path.join(DATA_DIR, 'build_info.json');

// Dev build info: legacy updater + localModulesRoot = Discord's own local/dev mode.
require('fs').mkdirSync(DATA_DIR, { recursive: true });
require('fs').writeFileSync(BUILD_INFO, JSON.stringify({
  newUpdater: false,
  releaseChannel: 'stable',
  version: '1.0.9003',
  debug: true,
  localModulesRoot: path.join(__dirname, 'modules')
}, null, 2));

// 1. Isolated data folder (paths.init builds userData from appData).
app.setPath('appData', DATA_DIR);
global.explorerDataDir = DATA_DIR;

// 1b. Its own app: own taskbar entry / pinning (not grouped with a real Discord install),
// own purple icon (assets/, regenerate with tools/make-icon.js).
const APP_NAME = 'Larpcord';
const APP_ID = 'Larpcord.Larpcord';
const OLD_NAMES = ['Larp Client']; // shortcuts from earlier versions, removed on start
const ASSETS = path.join(ROOT, 'assets');
const ICON_PNG = path.join(ASSETS, 'icon.png');
const ICON_ICO = path.join(ASSETS, 'icon.ico');
if (process.platform === 'win32') {
  app.setAppUserModelId(APP_ID);
  app.setAppUserModelId = () => {}; // the bootstrapper would set Discord's id
}

// 1c. Performance switches (explorer-perf.json, changed from the admin panel's Tools page;
// they apply on the next start).
const PERF_FILE = path.join(DATA_DIR, 'explorer-perf.json');
const PERF_DEFAULTS = { gpu: true, uncapFps: false, noThrottle: true };
let perf = { ...PERF_DEFAULTS };
try { perf = { ...PERF_DEFAULTS, ...JSON.parse(require('fs').readFileSync(PERF_FILE, 'utf8')) }; } catch (_) { /* defaults */ }
if (perf.gpu) {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
  app.commandLine.appendSwitch('enable-zero-copy');
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
}
if (perf.uncapFps) {
  app.commandLine.appendSwitch('disable-frame-rate-limit');
  app.commandLine.appendSwitch('disable-gpu-vsync');
}
if (perf.noThrottle) {
  // Keep animations and timers smooth while the window is behind other windows.
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-background-timer-throttling');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
}

// 2. Redirect the bootstrapper's require(process.resourcesPath/build_info.json).
const realResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (typeof request === 'string' && path.basename(request) === 'build_info.json' &&
      path.resolve(request).startsWith(path.resolve(process.resourcesPath))) {
    return BUILD_INFO;
  }
  try {
    return realResolve.call(this, request, parent, ...rest);
  } catch (err) {
    // Discord pushes module folders onto Module.globalPaths; Node stopped honouring
    // that after the fact, so retry bare discord_* requests against those folders.
    if (typeof request === 'string' && /^discord_/.test(request)) {
      for (const dir of Module.globalPaths) {
        try { return realResolve.call(this, path.join(dir, request), parent, ...rest); } catch (_) { /* next */ }
      }
    }
    throw err;
  }
};

// 3. Disable the preload sandbox for every window the client opens.
const RealBrowserWindow = electron.BrowserWindow;
// A Proxy (not a subclass): Electron's window registry (fromId, getAllWindows,
// getFocusedWindow) doesn't recognise subclass instances, so windows must be real
// BrowserWindows. Static methods pass through to the real class unchanged.
function patchWindowOptions(options = {}) {
  {
    const prefs = { ...(options.webPreferences || {}), sandbox: false };
    if (prefs.preload) {
      // Wrap Discord's preload so it can find our build_info.json too.
      prefs.additionalArguments = [
        ...(prefs.additionalArguments || []),
        `--explorer-preload=${prefs.preload}`,
        `--explorer-build-info=${BUILD_INFO}`
      ];
      prefs.preload = path.join(__dirname, 'preload-shim.js');
    }
    options.webPreferences = prefs;
    options.icon = ICON_PNG;
  }
  return options;
}
const ExplorerBrowserWindow = new Proxy(RealBrowserWindow, {
  construct(target, args) {
    const win = new target(patchWindowOptions(args[0]));
    // The core titles windows "<page> - Discord"; show Larpcord instead.
    const realSetTitle = win.setTitle.bind(win);
    win.setTitle = (t) => realSetTitle(String(t).replace(/Discord/g, APP_NAME));
    return win;
  }
});
// Echo error dialogs to the terminal so startup failures are visible in the log.
const realDialog = electron.dialog;
const loggingDialog = new Proxy(realDialog, {
  get(target, prop) {
    const value = Reflect.get(target, prop);
    if (typeof value !== 'function') return value;
    if (/^show(MessageBox|ErrorBox)/.test(String(prop))) {
      return (...args) => {
        console.log(`[explorer] dialog.${String(prop)}:`, JSON.stringify(args.filter((a) => !(a instanceof RealBrowserWindow))));
        return value.apply(target, args);
      };
    }
    return value.bind(target);
  }
});
// Tray: the default and unread icons become the purple ones (other states are voice-only).
const TRAY_SWAP = { tray: 'tray', 'tray-unread': 'tray-unread' };
const realNativeImage = electron.nativeImage;
const explorerNativeImage = new Proxy(realNativeImage, {
  get(target, prop) {
    if (prop === 'createFromPath') {
      return (p) => {
        const m = /[\\/](tray(?:-unread)?)(@[\d.]+x)?\.png$/.exec(String(p || ''));
        if (m && TRAY_SWAP[m[1]]) {
          const img = target.createFromPath(path.join(ASSETS, TRAY_SWAP[m[1]] + '.png'));
          const hi = path.join(ASSETS, TRAY_SWAP[m[1]] + '@2x.png');
          if (!img.isEmpty()) { try { img.addRepresentation({ scaleFactor: 2, buffer: require('fs').readFileSync(hi) }); } catch (_) { /* 1x only */ } return img; }
        }
        return target.createFromPath(p);
      };
    }
    const v = Reflect.get(target, prop);
    return typeof v === 'function' ? v.bind(target) : v;
  }
});
const patchedElectron = new Proxy(electron, {
  get(target, prop) {
    if (prop === 'BrowserWindow') return ExplorerBrowserWindow;
    if (prop === 'nativeImage') return explorerNativeImage;
    if (prop === 'dialog') return loggingDialog;
    return Reflect.get(target, prop);
  }
});
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return patchedElectron;
  return realLoad.call(this, request, ...rest);
};

// 4. Old Electron set require.main to the app entry; paths.js relies on it.
if (!process.mainModule) process.mainModule = module;

const SPLASH_CSS = `
  .splash-inner .splash-text > span.splash-status, .splash-inner .splash-text > span.splash-status * {
    font-family: Whitney, "Helvetica Neue", Helvetica, Arial, sans-serif !important;
    font-style: normal !important; font-weight: 600 !important; text-transform: none !important; font-size: 16px !important;
  }
  #larpcord-credit {
    position: fixed; left: 0; right: 0; bottom: 14px; z-index: 4000; text-align: center;
    font-family: Whitney, "Helvetica Neue", Helvetica, Arial, sans-serif; font-size: 12px; font-weight: 400; color: #b9bbbe;
    -webkit-app-region: drag; pointer-events: none;
  }
`;

// 5. Log what every window loads, so you can follow the startup in the terminal.
app.on('web-contents-created', (_e, wc) => {
  wc.on('did-finish-load', () => console.log('[explorer] loaded:', wc.getURL()));
  // Splash screen restyle: darker background like today's Discord, credit line, own title.
  wc.on('dom-ready', () => {
    if (!/app_bootstrap\/splash\/index\.html/.test(wc.getURL())) return;
    wc.insertCSS(SPLASH_CSS).catch(() => {});
    wc.executeJavaScript(`(() => {
      document.title = ${JSON.stringify(APP_NAME)};
      if (document.getElementById('larpcord-credit')) return;
      const d = document.createElement('div');
      d.id = 'larpcord-credit';
      d.textContent = 'Made by bytez';
      document.body.appendChild(d);
    })()`).catch(() => {});
  });
  // Window titles (taskbar hover, Alt+Tab) say Larpcord instead of Discord.
  wc.on('did-finish-load', () => {
    const win = electron.BrowserWindow.fromWebContents(wc);
    if (win && /discord/i.test(win.getTitle())) win.setTitle(win.getTitle().replace(/Discord/g, APP_NAME));
  });
  wc.on('page-title-updated', (e, title) => {
    if (!/discord/i.test(title)) return;
    const win = electron.BrowserWindow.fromWebContents(wc);
    if (!win) return;
    e.preventDefault();
    win.setTitle(title.replace(/Discord/g, APP_NAME));
  });
  wc.on('did-fail-load', (_ev, code, desc, url) => console.log('[explorer] FAILED:', url, code, desc));
  wc.on('preload-error', (_ev, file, err) => console.log('[explorer] preload error in', file, err));
  wc.on('render-process-gone', (_ev, d) => console.log('[explorer] renderer gone:', d.reason));
});

// 5b. Microphone for voice messages. The core's permission handlers deny everything except
// notifications/fullscreen, because the native voice engine never needed browser access.
// This build records voice messages in the page (see admin/page-larp.js), so allow
// audio-only capture for discord.com. Camera and everything else are still decided by the core.
app.once('ready', () => {
  const { session } = electron;
  const ses = session.defaultSession;
  const isDiscord = (url) => { try { return /(^|\.)discord\.com$/.test(new URL(url).hostname); } catch (_) { return false; } };
  const audioOnly = (d) => {
    const types = (d && (d.mediaTypes || (d.mediaType ? [d.mediaType] : []))) || [];
    return types.length > 0 && types.every((t) => t === 'audio');
  };
  const realRequest = ses.setPermissionRequestHandler.bind(ses);
  const realCheck = ses.setPermissionCheckHandler.bind(ses);
  ses.setPermissionRequestHandler = (handler) => realRequest((wc, permission, callback, details) => {
    if (permission === 'media' && audioOnly(details) && isDiscord(details.requestingUrl)) return callback(true);
    return handler ? handler(wc, permission, callback, details) : callback(false);
  });
  ses.setPermissionCheckHandler = (handler) => realCheck((wc, permission, origin, details) => {
    if (permission === 'media' && (!details || !details.mediaType || details.mediaType === 'audio') && isDiscord(origin)) return true;
    return handler ? handler(wc, permission, origin, details) : false;
  });
});

// 5c. Start menu + desktop shortcut "Larpcord" (purple icon, same app id), so it shows
// up as its own app in Windows search, the taskbar and pins. Kept in sync on every start;
// skipped for side profiles started with EXPLORER_DATA_DIR.
// The installer (LarpcordSetup.exe) makes its own shortcuts, so this only runs for
// `npm start`, and not at all once Larpcord is installed.
const INSTALLED_EXE = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Larpcord', 'Larpcord.exe');
app.once('ready', () => {
  if (process.platform !== 'win32' || process.env.EXPLORER_DATA_DIR || app.isPackaged) return;
  const fs = require('fs');
  if (fs.existsSync(INSTALLED_EXE)) return;
  const { shell } = electron;
  const opts = {
    target: process.execPath,
    args: `"${ROOT}"`,
    cwd: ROOT,
    icon: ICON_ICO,
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: 'Larpcord'
  };
  const places = [
    path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', APP_NAME + '.lnk'),
    path.join(app.getPath('desktop'), APP_NAME + '.lnk')
  ];
  for (const old of OLD_NAMES) {
    for (const dir of places.map((p) => path.dirname(p))) {
      const lnk = path.join(dir, old + '.lnk');
      try { if (fs.existsSync(lnk)) fs.unlinkSync(lnk); } catch (_) { /* leave it */ }
    }
  }
  for (const lnk of places) {
    try { shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', opts); } catch (err) { console.log('[explorer] shortcut failed:', lnk, err.message); }
  }
});

// 5d. "Open on startup": Discord's code registers `..\Update.exe --processStart <exe>`
// (Squirrel layout) under the exe's name. Larpcord has no Update.exe, so register the
// app itself under "Larpcord" instead.
if (process.platform === 'win32') {
  try {
    const winUtils = require(path.join(BOOTSTRAP_DIR, 'app_bootstrap', 'windowsUtils.js'));
    const realAdd = winUtils.addToRegistry;
    winUtils.addToRegistry = (queue, callback) => realAdd(queue.map((entry) => {
      if (!Array.isArray(entry) || !/\\Run$/.test(String(entry[0])) || entry[1] !== '/v') return entry;
      const minimized = /--start-minimized/.test(String(entry[4] || ''));
      const cmd = `"${process.execPath}"` + (app.isPackaged ? '' : ` "${ROOT}"`) + (minimized ? ' --start-minimized' : '');
      const out = entry.slice();
      out[2] = APP_NAME;
      out[4] = cmd;
      return out;
    }), callback);
  } catch (err) {
    console.log('[explorer] autostart patch failed:', err.message);
  }
}

// 5e. Larpcord updates: Discord's green update button, fed by electron-updater.
require('./updater').setup();

// 6. Backend for the admin panel (src/admin).
require('./admin/main-ipc');

// 7. Hand off to Discord's real bootstrapper.
console.log('[explorer] data dir:', DATA_DIR);
require(path.join(BOOTSTRAP_DIR, 'app_bootstrap', 'index.js'));
