# src/

Larpcord's own code. Everything that hooks the decompiled Discord shell lives here; the decompiled sources in `discord/` are never edited.

| Path | |
| --- | --- |
| `main.js` | Launcher (entry point in `package.json`) |
| `preload-shim.js` | Wraps every window's preload |
| `updater.js` | GitHub Releases updates → Discord's update button |
| `admin/panel.js`, `admin/panel.css` | Larpcord settings in User Settings, password dialog, admin panel |
| `admin/main-ipc.js` | Main-process backend for the panel |
| `admin/page-badges.js`, `admin/page-larp.js` | Hooks that run inside the discord.com page |
| `admin/badges.js` | Badge catalog |
| `modules/` | Stand-ins for Discord's native modules |
| `assets/` | Icons (`tools/make-icon.js` regenerates them) |

See [docs/Architecture.md](../docs/Architecture.md) for how it fits together.
