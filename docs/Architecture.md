# Architecture

Larpcord runs Discord's decompiled desktop shell (bootstrapper `discord/bootstrap`, core `discord/core`) on a current Electron, and loads the live discord.com web app inside it. The decompiled sources are **never edited**; everything Larpcord does is in `src/`, hooking the shell from the outside.

```
Larpcord.exe (Electron 33)
└─ src/main.js ─────────────── launcher
   ├─ app identity, data folder, GPU switches
   ├─ Proxy over electron (BrowserWindow, nativeImage, dialog)
   ├─ src/updater.js ──────── GitHub Releases → Discord's update button
   ├─ src/admin/main-ipc.js ─ admin panel backend (IPC)
   └─ app_bootstrap/index.js ───── Discord's bootstrapper (local "dev" mode)
        └─ discord_desktop_core → discord/core/app
             └─ main window → https://discord.com/app
                  └─ src/preload-shim.js ── per-window preload
                       ├─ DiscordNative compatibility (addCompat)
                       ├─ page hooks (main world): page-badges.js + page-larp.js
                       ├─ admin/panel.js (isolated world, shadow DOM)
                       └─ Discord's original preload
```

## Launcher (`src/main.js`)

| Step | What |
| --- | --- |
| Build info | Writes a `build_info.json` with Discord's own `localModulesRoot` mode: no Squirrel, no `updater.node`, no module downloads. `Module._resolveFilename` redirects the bootstrapper's `require(resources/build_info.json)` to it |
| Data | `app.setPath('appData', …)`: `.explorer-data/` from source, `%APPDATA%\Larpcord` when installed |
| Identity | App user model ID `Larpcord.Larpcord`, purple window/tray icons, window titles, Start menu/desktop shortcuts (source runs only) |
| Windows | A `Proxy` over `BrowserWindow` (not a subclass, so `fromId`/`getAllWindows` keep working) disables the Electron 20+ preload sandbox and wraps each preload with `preload-shim.js` |
| Permissions | Allows audio-only microphone access for discord.com (voice messages) |
| Autostart | Rewrites Discord's Squirrel-style `Run` entry to point at Larpcord |
| Splash | Injects the credit line and Whitney styling into the bootstrapper's splash window |

## Preload (`src/preload-shim.js`)

- Applies the same `build_info.json` redirect.
- `addCompat()` fills in `DiscordNative` APIs today's web app expects but the 2021 shell lacks (`app.getBuildNumber`, `app.getAppArch`, voice message file access).
- Injects the page hooks with `webFrame.executeJavaScript` **before** Discord's scripts run.
- Starts the admin panel/settings UI on `DOMContentLoaded`, then loads Discord's original preload.

## Page hooks (`src/admin/page-*.js`)

Serialised functions that run in the page's main world:

- **HTTP**: `XMLHttpRequest` (`responseText`/`response` getters, `send`) and `fetch` are wrapped. Responses for your profile, the badge collection, badge settings, Orbs balance and `/users/@me` are rewritten; outgoing badge-settings bodies are cleaned of fake badges.
- **Gateway**: Discord decodes gateway messages with `JSON.parse`; a thin wrapper sees each dispatch (`READY`, `USER_UPDATE`, `MESSAGE_DELETE`…).
- **Flux**: Discord has several `Dispatcher` instances; the main one is the instance with the most registered action types. Larpcord dispatches `USER_PROFILE_FETCH_SUCCESS` (live badge updates) and `ACCESSIBILITY_SET_*` (size controls) through it.
- **Webpack**: pushing a chunk onto `webpackChunkdiscord_app` yields each runtime's `require`, used to find stores (e.g. the media engine store for voice recording).

## Settings UI (`src/admin/panel.js`)

Runs in the preload's isolated world and renders into a shadow root.

- **Sidebar**: Discord's entries are `<li data-settings-sidebar-item="…">`. Larpcord copies a collapsed entry for its category, and when opened copies the expanded category's page list (rows with `data-list-item-id`, the current one with `aria-current`, the moving white bar) and fills it with its own pages.
- **Content**: the Larp pages render over Discord's settings content area (same position and background).
- **Focus**: Discord's settings dialog traps focus, so while Larpcord UI is open its host element is moved into the dialog; focus, paste and pointer events are stopped at the host.
- **Password**: checked against a SHA-256 hash, once per window load.

## Updates (`src/updater.js`)

electron-updater reads `resources/app-update.yml` (generated from `build.publish`), checks every 30 minutes and downloads the new installer. It then sends `DISCORD_UPDATE_DOWNLOADED` to the window, which makes Discord's web app show its green button; the button sends `DISCORD_QUIT_AND_INSTALL`, which Larpcord handles instead of Discord's own module updater.

## Native modules

`src/modules/` provides `discord_desktop_core` (pointing at the decompiled core) and a no-op `discord_utils`. Discord's prebuilt binaries (voice, overlay, game detection, RPC…) are not shipped or loaded; the console messages about missing modules are expected.
