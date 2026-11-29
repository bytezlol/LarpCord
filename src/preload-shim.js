'use strict';
// Runs in each window before Discord's own preload: applies the same build_info.json
// redirect as main.js, adds a small DiscordNative compat layer, hooks the admin panel's
// recorders, then loads the original preload script.
const path = require('path');
const Module = require('module');

function arg(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
}

const buildInfo = arg('explorer-build-info');
const originalPreload = arg('explorer-preload');

const realResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  if (buildInfo && typeof request === 'string' && path.basename(request) === 'build_info.json' &&
      path.resolve(request).startsWith(path.resolve(process.resourcesPath))) {
    return buildInfo;
  }
  return realResolve.call(this, request, parent, ...rest);
};

// Only the main Discord window (not the splash, popouts or notifications) gets the panel.
const isMainDiscordWindow = process.isMainFrame && window.opener === null &&
  /(^|\.)discord\.com$/.test(location.hostname);
const panel = isMainDiscordWindow ? require('./admin/panel') : null;

// Finished voice recordings posted by the page: name -> ArrayBuffer (kept briefly in memory).
const voiceRecordings = new Map();
window.addEventListener('message', (e) => {
  const d = e.data;
  if (!d || d.__explorerVoice !== true || typeof d.name !== 'string' || !(d.buffer instanceof ArrayBuffer)) return;
  voiceRecordings.set(d.name, d.buffer);
  while (voiceRecordings.size > 5) voiceRecordings.delete(voiceRecordings.keys().next().value);
});

// Compatibility layer: today's discord.com web app expects a newer DiscordNative API
// than this 2021 client exposes. Fill in the missing pieces just before it is exposed.
function addCompat(native) {
  const app = native.app || {};
  if (typeof app.getBuildNumber !== 'function') app.getBuildNumber = () => null;
  if (typeof app.getAppArch !== 'function') app.getAppArch = () => process.arch;

  // Voice messages: the web app only offers "Record Voice Message" when these exist.
  // Recordings are made in the page (admin/page-larp.js) and handed over here.
  if (native.fileManager && typeof native.fileManager.readVoiceMessageRecording !== 'function') {
    native.fileManager = {
      ...native.fileManager,
      async readVoiceMessageRecording(name) {
        for (let i = 0; i < 100 && !voiceRecordings.has(name); i++) await new Promise((r) => setTimeout(r, 50));
        const rec = voiceRecordings.get(name);
        if (!rec) throw new Error(`Voice recording ${name} not found`);
        return { data: new Uint8Array(rec), filename: name };
      },
      async deleteVoiceMessageRecording(name) {
        voiceRecordings.delete(name);
      }
    };
  }

  if (panel && native.nativeModules) {
    const nm = native.nativeModules;
    native.nativeModules = {
      ...nm,
      requireModule(name) {
        try {
          const mod = nm.requireModule(name);
          panel.recordNative(name, true);
          return mod;
        } catch (err) {
          panel.recordNative(name, false, err);
          throw err;
        }
      }
    };
  }
  return native;
}

const electron = require('electron');
const realIpc = electron.ipcRenderer;
const ipcRenderer = panel ? panel.wrapIpcRenderer(realIpc) : realIpc;

// Client-side badges: install the profile-response hook in the page's main world now,
// before any of Discord's scripts run.
if (panel) {
  try {
    const { BADGES } = require('./admin/badges');
    const { buildPageScript } = require('./admin/page-badges');
    const cfg = realIpc.sendSync('EXPLORER_ADMIN_SYNC_getBadges');
    electron.webFrame.executeJavaScript(buildPageScript(cfg, BADGES));
  } catch (err) {
    console.error('[explorer] badge hook failed:', err);
  }
}
const patchedBridge = {
  ...electron.contextBridge,
  exposeInMainWorld(key, api) {
    return electron.contextBridge.exposeInMainWorld(key, key === 'DiscordNative' ? addCompat(api) : api);
  }
};
const patchedElectron = new Proxy(electron, {
  get(target, prop) {
    if (prop === 'contextBridge') return patchedBridge;
    if (prop === 'ipcRenderer') return ipcRenderer;
    return Reflect.get(target, prop);
  }
});
const realLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'electron') return patchedElectron;
  return realLoad.call(this, request, ...rest);
};

if (panel) {
  const start = () => {
    try { panel.install(realIpc); } catch (err) { console.error('[explorer] admin panel failed to start:', err); }
  };
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}

if (originalPreload) require(originalPreload);
