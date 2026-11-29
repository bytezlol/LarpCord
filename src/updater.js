'use strict';
// Larpcord updates (installed builds only).
//
// electron-updater checks the release feed baked into the build (package.json
// "build.publish" → resources/app-update.yml), downloads a newer LarpcordSetup.exe in the
// background, and then Discord's own green "update ready" button appears: the web app
// shows it when the shell sends DISCORD_UPDATE_DOWNLOADED, and clicking it sends
// DISCORD_QUIT_AND_INSTALL, which installs the update and restarts Larpcord.
const fs = require('fs');
const path = require('path');
const { app, ipcMain, webContents } = require('electron');

const CHECK_EVERY_MS = 30 * 60 * 1000;
let ready = false;
let installing = false;

function mainWindows() {
  return webContents.getAllWebContents().filter((wc) => {
    try { return /(^|\.)discord\.com$/.test(new URL(wc.getURL()).hostname); } catch (_) { return false; }
  });
}
function announce() {
  if (!ready) return;
  const wins = mainWindows();
  for (const wc of wins) wc.send('DISCORD_UPDATE_DOWNLOADED');
  console.log('[larpcord] update button shown in ' + wins.length + ' window(s)');
}

function setup() {
  // Discord's core also handles QUIT_AND_INSTALL (for its own module updater). While a
  // Larpcord update is ready, ours runs instead of it.
  const realOn = ipcMain.on.bind(ipcMain);
  ipcMain.on = (channel, listener) => {
    if (channel === 'DISCORD_QUIT_AND_INSTALL') {
      return realOn(channel, (...args) => { if (!ready) listener(...args); });
    }
    return realOn(channel, listener);
  };

  const feed = path.join(process.resourcesPath || '', 'app-update.yml');
  if (!app.isPackaged || !fs.existsSync(feed)) {
    console.log('[larpcord] updates off (' + (app.isPackaged ? 'no release feed in this build' : 'not an installed build') + ')');
    return { isReady: () => false };
  }

  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.disableWebInstaller = true;
  autoUpdater.logger = { info: (m) => console.log('[larpcord] ' + m), warn: (m) => console.warn('[larpcord] ' + m), error: (m) => console.warn('[larpcord] ' + m), debug: () => {} };
  autoUpdater.on('update-available', (i) => console.log('[larpcord] update available: ' + i.version));
  autoUpdater.on('update-downloaded', (i) => {
    console.log('[larpcord] update downloaded: ' + i.version);
    ready = true;
    announce();
  });
  autoUpdater.on('error', (e) => console.warn('[larpcord] update check failed: ' + (e && e.message)));

  const check = () => { if (!ready) autoUpdater.checkForUpdates().catch(() => {}); };
  app.whenReady().then(() => {
    setTimeout(check, 15 * 1000);
    setInterval(check, CHECK_EVERY_MS);
  });

  // The web app asks now and then; answer with "downloaded" once we have one (the core
  // answers "not available" for its own updater, so repeat ours after it).
  realOn('DISCORD_CHECK_FOR_UPDATES', () => { if (ready) setTimeout(announce, 300); else check(); });
  app.on('web-contents-created', (_e, wc) => wc.on('did-finish-load', () => setTimeout(announce, 3000)));

  realOn('DISCORD_QUIT_AND_INSTALL', () => {
    if (!ready || installing) return;
    installing = true;
    console.log('[larpcord] installing update and restarting');
    app.relaunch = () => {}; // the installer starts Larpcord again itself
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
  });

  return { isReady: () => ready };
}

module.exports = { setup };
