# Features

Everything below is **client-side**: it changes what your own Larpcord window shows. Other people keep seeing your real profile, badges, balance and username.

## Larpcord settings

Open **User Settings** (the gear next to your name). At the top of the sidebar is a **Larpcord** category, built from Discord's own sidebar elements so it looks like *Account* or *Data & Privacy*:

| Page | What it does |
| --- | --- |
| **Badges** | Pick any profile badge (staff, partner, HypeSquad, bug hunter, Nitro tiers up to Opal, boost levels, and more) |
| **Orbs** | Show any Orbs balance (can't be spent: Discord still has your real balance) |
| **Username** | Change your @username on your screen, with no length or character limits |
| **Deleted Messages** | Messages others delete stay visible, marked *(deleted)* in red. Kept in memory only |
| **Voice Messages** | Voice message options (see below) |

The pages open in the settings content area. The first time per window load you're asked for the **Larpcord password** in a dialog styled like Discord's *Add Account* window. **Back** returns to Discord's settings.

### Badges

- Selected badges replace real ones from the same group (HypeSquad house, bug hunter level, Nitro tier, boost level).
- Hover cards use Discord's current wording, e.g. *Earned 1/1/23. 6 years: Opal*.
- **Your badges** shows your picks as unlocked, with the chosen tier's icon and rarity. *Unlock everything* unlocks every badge there at its highest level.
- **Customize Your Badges** (Discord's badge editor) works: fake badges are kept out of what's sent to Discord, and your full order is saved locally.
- Changes apply **immediately**; no reload needed.

### Voice messages

Larpcord adds **Record Voice Message** even though Discord's native voice engine isn't loaded: audio is recorded through the browser microphone and packaged as Ogg Opus, like Discord's own recorder.

## Admin panel

Press **Ctrl+Shift+Y** (Esc closes). Diagnostics and tools, no password:

| Page | |
| --- | --- |
| Overview | Versions, data paths, uptime, memory |
| Native Modules | Which Discord native modules are provided, stubbed or missing |
| IPC Monitor | Live renderer ↔ main process messages |
| API Requests | Recorded API calls (shape only, no values), for finding endpoints |
| Console | Main-process output plus warnings/errors from the Discord window |
| App Settings | Edit the shell's `settings.json` live |
| Tools | Size, performance, DevTools, always on top, zoom, reload, restart, data folder, clear cache |

### Size

*Tools → Size (match your Discord)* sets Discord's own **Zoom level**, **Text size in chat** and **Space between message groups** (defaults 125 % / 18 px / 16 px). UI density is an account setting and syncs by itself.

### Performance

*Tools → Performance* (applied after a restart):

| Switch | Default | |
| --- | --- | --- |
| GPU acceleration | on | GPU rasterization, zero-copy, ignore the GPU blocklist |
| Uncap FPS | off | No frame limit / vsync; smoother on high-refresh screens, more CPU/GPU |
| No background throttling | on | Full speed while the window is behind others |

## App

- Own name, purple icon, taskbar entry and Start menu search result (**Larpcord**), separate from the official Discord app.
- Splash screen with a *Made by bytez* credit; window titles say Larpcord.
- Discord's *installation is corrupt* banner is hidden (it appears only because native modules aren't loaded).
- **Updates**: when a new release is out, it downloads in the background and Discord's green update button appears in the title bar. Click it to install and restart.

## Not available

Discord's native modules (voice and video calls, screen share audio, overlay, game detection, global keybinds, RPC, cloud sync) are not loaded, so those features don't work.
