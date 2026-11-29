'use strict';
// Main-process backend for the explorer admin panel (src/admin/panel.js).
// Everything here is local to this machine: it reads/changes the client's own state
// and never talks to Discord's servers.

const fs = require('fs');
const path = require('path');
const { app, ipcMain, shell, session, webContents } = require('electron');

const MODULES_DIR = path.join(__dirname, '..', 'modules');
const OTHERS_DIR = path.join(__dirname, '..', '..', 'others');
const startedAt = Date.now();

// ---- log capture -----------------------------------------------------------
const LOG_LIMIT = 500;
const logs = [];
function pushLog(source, level, text) {
  text = String(text).slice(0, 2000);
  // Content-Security-Policy "Report Only" messages are harmless noise from discord.com.
  if (/^\[Report Only\]/.test(text)) return;
  // Repeated identical messages (e.g. Discord retrying the missing discord_voice module)
  // are merged into one entry with a count instead of flooding the log.
  for (let i = logs.length - 1; i >= Math.max(0, logs.length - 30); i--) {
    const e = logs[i];
    if (e.source === source && e.level === level && e.text === text) {
      e.count = (e.count || 1) + 1;
      e.t = Date.now();
      logs.splice(i, 1);
      logs.push(e);
      return;
    }
  }
  const entry = { t: Date.now(), source, level, text };
  logs.push(entry);
  if (logs.length > LOG_LIMIT) logs.shift();
  queueLogLine(entry);
}

// Also written to <data>/discord/explorer-console.log (fresh each launch) for debugging.
let logFile = null;
let logQueue = [];
let logTimer = null;
function queueLogLine(e) {
  logQueue.push(`${new Date(e.t).toISOString()} [${e.source}] ${e.level.toUpperCase()} ${e.text}\n`);
  if (!logTimer) logTimer = setTimeout(flushLog, 1000);
}
function flushLog() {
  logTimer = null;
  const userData = app.getPath('userData');
  if (!/[\\/]discord[^\\/]*$/.test(userData)) { logTimer = setTimeout(flushLog, 1000); return; } // wait for paths.init
  const lines = logQueue.join('');
  logQueue = [];
  try {
    if (!logFile) { logFile = path.join(userData, 'explorer-console.log'); fs.writeFileSync(logFile, ''); }
    fs.appendFileSync(logFile, lines);
  } catch (_) { /* ignore */ }
}

// Main-process console.
for (const level of ['log', 'info', 'warn', 'error']) {
  const real = console[level].bind(console);
  console[level] = (...args) => {
    pushLog('main', level === 'log' ? 'info' : level, args.map(fmt).join(' '));
    real(...args);
  };
}
function fmt(v) {
  if (typeof v === 'string') return v;
  if (v instanceof Error) return v.stack || v.message;
  try { return JSON.stringify(v); } catch (_) { return String(v); }
}

// Renderer consoles (warnings and errors only; info is too noisy on discord.com).
const LEVELS = ['verbose', 'info', 'warn', 'error'];
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (_ev, level, message, line, sourceId) => {
    if (level < 2) return;
    const where = sourceId ? ` (${sourceId.split('/').pop()}:${line})` : '';
    pushLog('renderer', LEVELS[level] || 'info', message + where);
  });
});

// ---- native module status ---------------------------------------------------
const KNOWN_MODULES = [
  'discord_desktop_core', 'discord_utils', 'discord_voice', 'discord_erlpack',
  'discord_spellcheck', 'discord_game_utils', 'discord_media', 'discord_krisp',
  'discord_cloudsync', 'discord_dispatch', 'discord_rpc', 'discord_overlay2',
  'discord_hook', 'discord_modules'
];
function moduleStatus() {
  return KNOWN_MODULES.map((name) => {
    let status = 'missing';
    if (name === 'discord_desktop_core') status = 'decompiled';
    else if (fs.existsSync(path.join(MODULES_DIR, name))) status = 'stub';
    const folder = name.replace(/^discord_/, 'discord ').replace(/_/g, ' ').replace('overlay2', 'overlay');
    const bundled = fs.existsSync(path.join(OTHERS_DIR, folder));
    return { name, status, bundled };
  });
}

// ---- handlers --------------------------------------------------------------
function settingsObj() {
  return global.appSettings && global.appSettings.settings ? global.appSettings : null;
}

const handlers = {
  info() {
    return {
      appVersion: app.getVersion(),
      releaseChannel: global.releaseChannel,
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      v8: process.versions.v8,
      platform: `${process.platform} ${process.arch}`,
      userData: app.getPath('userData'),
      moduleDataPath: global.moduleDataPath,
      uptimeMs: Date.now() - startedAt,
      memoryMB: Math.round(process.memoryUsage().rss / 1048576),
      windows: webContents.getAllWebContents().length
    };
  },
  modules: () => moduleStatus(),
  logs: () => logs.slice(),
  clearLogs() { logs.length = 0; return true; },
  getSettings() {
    const s = settingsObj();
    return s ? { path: s.path, values: { ...s.settings } } : null;
  },
  setSetting(_e, key, value) {
    const s = settingsObj();
    if (!s || typeof key !== 'string' || !key) throw new Error('Settings not available');
    if (value === undefined) delete s.settings[key]; else s.set(key, value);
    s.save();
    return { ...s.settings };
  },
  openDevTools(e) { e.sender.openDevTools({ mode: 'detach' }); return true; },
  reload(e) { e.sender.reloadIgnoringCache(); return true; },
  relaunch() { app.relaunch(); app.exit(0); return true; },
  openDataFolder() { return shell.openPath(app.getPath('userData')); },
  async clearCache() {
    await session.defaultSession.clearCache();
    await session.defaultSession.clearCodeCaches({});
    return true;
  },
  toggleAlwaysOnTop(e) {
    const win = require('electron').BrowserWindow.fromWebContents(e.sender);
    if (!win) return false;
    win.setAlwaysOnTop(!win.isAlwaysOnTop());
    return win.isAlwaysOnTop();
  },
  setZoom(e, factor) {
    const f = Math.min(2, Math.max(0.5, Number(factor) || 1));
    e.sender.setZoomFactor(f);
    return f;
  }
};

// ---- client-side badges ------------------------------------------------------
// Stored next to the host settings; only read by this machine's own windows.
const badgesFile = () => path.join(app.getPath('userData'), 'explorer-badges.json');
const BADGE_DEFAULTS = { enabled: true, selected: [], userId: '', collectionAll: false };
function readBadges() {
  let cfg;
  try { cfg = { ...BADGE_DEFAULTS, ...JSON.parse(fs.readFileSync(badgesFile(), 'utf8')) }; } catch (_) { cfg = { ...BADGE_DEFAULTS }; }
  cfg.larp = normalizeLarp(cfg.larp);
  return cfg;
}
// Local log of API requests seen by the page (see page-badges.js recordApi).
const API_LOG_LIMIT = 400;
let apiLog = null;
const apiLogFile = () => path.join(app.getPath('userData'), 'explorer-api-log.json');
handlers.appendApiLog = (_e, entries) => {
  if (!Array.isArray(entries)) return false;
  if (!apiLog) { try { apiLog = JSON.parse(fs.readFileSync(apiLogFile(), 'utf8')); } catch (_) { apiLog = []; } }
  apiLog.push(...entries.slice(0, 200));
  if (apiLog.length > API_LOG_LIMIT) apiLog.splice(0, apiLog.length - API_LOG_LIMIT);
  // Written at most every 5 s (the file is large; rewriting it per batch cost frames).
  if (!apiLogTimer) apiLogTimer = setTimeout(() => { apiLogTimer = null; fs.writeFile(apiLogFile(), JSON.stringify(apiLog), () => {}); }, 5000);
  return true;
};
let apiLogTimer = null;

// Performance switches read by src/main.js at startup (explorer-perf.json in the data dir).
const perfFile = () => path.join(global.explorerDataDir || app.getPath('appData'), 'explorer-perf.json');
const PERF_DEFAULTS = { gpu: true, uncapFps: false, noThrottle: true };
handlers.getPerf = () => { try { return { ...PERF_DEFAULTS, ...JSON.parse(fs.readFileSync(perfFile(), 'utf8')) }; } catch (_) { return { ...PERF_DEFAULTS }; } };
handlers.setPerf = (_e, key, value) => {
  const cur = handlers.getPerf();
  if (!(key in PERF_DEFAULTS)) throw new Error('unknown setting');
  cur[key] = !!value;
  fs.writeFileSync(perfFile(), JSON.stringify(cur, null, 2));
  return cur;
};
handlers.gpuInfo = () => app.getGPUFeatureStatus();

handlers.getBadges = () => readBadges();
// Larp features (page-larp.js). Everything off by default.
function normalizeLarp(l) {
  l = l && typeof l === 'object' ? l : {};
  const o = l.orbs || {}, u = l.username || {}, g = l.logger || {}, v = l.voice || {};
  return {
    orbs: { enabled: !!o.enabled, amount: Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(o.amount) || 0))) },
    username: { enabled: !!u.enabled, value: typeof u.value === 'string' ? u.value.slice(0, 4000) : '' },
    logger: { enabled: !!g.enabled, ignoreSelf: g.ignoreSelf !== false },
    voice: { enabled: !!v.enabled, hours: Math.max(0, Math.min(10000000, Number(v.hours) || 0)) }
  };
}

handlers.setBadges = (_e, cfg) => {
  const next = {
    enabled: !!(cfg && cfg.enabled),
    collectionAll: !!(cfg && cfg.collectionAll),
    selected: Array.isArray(cfg && cfg.selected) ? cfg.selected.filter((s) => typeof s === 'string') : [],
    userId: cfg && /^\d{5,25}$/.test(String(cfg.userId || '')) ? String(cfg.userId) : '',
    // Your full badge order / hidden choice from Discord's badge editor (see page-badges.js).
    badgeSettings: readBadges().badgeSettings || null,
    larp: normalizeLarp(cfg && cfg.larp)
  };
  fs.writeFileSync(badgesFile(), JSON.stringify(next, null, 2));
  return next;
};
handlers.setBadgeSettings = (_e, settings) => {
  if (!settings || typeof settings !== 'object') return false;
  const cur = readBadges();
  cur.badgeSettings = settings;
  fs.writeFileSync(badgesFile(), JSON.stringify(cur, null, 2));
  return true;
};
// Synchronous read for the preload, which must hand the config to the page before
// Discord's own code makes its first request.
ipcMain.on('EXPLORER_ADMIN_SYNC_getBadges', (e) => { e.returnValue = readBadges(); });

for (const [name, fn] of Object.entries(handlers)) {
  ipcMain.handle(`EXPLORER_ADMIN_${name}`, (e, ...args) => fn(e, ...args));
}

pushLog('main', 'info', '[explorer] admin panel backend ready');
