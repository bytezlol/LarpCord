<div align="center">
  <img src="logo/larpcord.svg" width="112" alt="Larpcord logo" />
  <h1>Larpcord</h1>
  <p><b>A customizable Windows desktop client built on the decompiled Discord desktop app.</b></p>
  <p>
    <a href="https://github.com/bytezlol/LarpCord/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/bytezlol/LarpCord?color=884CFF&label=release"></a>
    <a href="https://github.com/bytezlol/LarpCord/releases"><img alt="Downloads" src="https://img.shields.io/github/downloads/bytezlol/LarpCord/total?color=884CFF"></a>
    <a href="https://github.com/bytezlol/LarpCord/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/bytezlol/LarpCord/actions/workflows/ci.yml/badge.svg"></a>
    <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20x64-884CFF">
    <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-884CFF"></a>
  </p>
  <p>
    <a href="#download">Download</a> ·
    <a href="docs/Features.md">Features</a> ·
    <a href="docs/Building.md">Building</a> ·
    <a href="docs/Architecture.md">Architecture</a> ·
    <a href="docs/FAQ.md">FAQ</a>
  </p>
  <sub>Made by bytez</sub>
</div>

---

## About

Larpcord runs Discord's own desktop shell (the decompiled bootstrapper and desktop core) on a modern Electron, and adds a layer of client-side tools on top. It installs as its own app, with its own icon, taskbar entry, data folder and updates, next to (not instead of) the official Discord app.

Everything Larpcord changes is **client-side**: it rewrites what *your* window shows and never sends modified data to Discord.

## Features

| | |
| --- | --- |
| **Larpcord settings** | A *Larpcord* category in Discord's User Settings, styled like Discord's own pages and protected by a password |
| **Badges** | Show any profile badge on your own profile and in *Your badges*, with Discord's real hover cards and live updates |
| **Orbs & username** | Display a custom Orbs balance or username on your screen |
| **Deleted messages** | Keep messages that others delete visible, marked *(deleted)* |
| **Voice messages** | Record and send voice messages without Discord's native voice engine |
| **Size & performance** | Match your Discord's zoom / text size, GPU acceleration, optional uncapped FPS |
| **Updates** | Discord's green update button, fed by GitHub Releases |
| **Diagnostics** | Admin panel (`Ctrl+Shift+Y`) with IPC monitor, API recorder, console and tools |

See [docs/Features.md](docs/Features.md) for details.

## Download

1. Get **`LarpcordSetup.exe`** from the [latest release](https://github.com/bytezlol/LarpCord/releases/latest).
2. Run it. Larpcord installs to `%LOCALAPPDATA%\Programs\Larpcord` and starts; search **Larpcord** in Windows to open it later.
3. Log in with your Discord account.

> [!NOTE]
> The installer is not code-signed yet, so Windows SmartScreen may say *"Windows protected your PC"*. Choose **More info → Run anyway**.

Updates install themselves: when a new version is ready, the green download button appears in the title bar.

## Getting started (from source)

```bash
git clone https://github.com/bytezlol/LarpCord.git
cd LarpCord
npm install
npm start
```

Requirements: Windows 10/11 x64, Node.js 20+. Build the installer with `npm run dist`. See [docs/Building.md](docs/Building.md).

## Project structure

```
LarpCord/
├─ .github/            CI, release workflow, issue and PR templates
├─ assets/             app, tray and installer icons
├─ discord/
│  ├─ bootstrap/       decompiled Discord bootstrapper (app_bootstrap, splash)
│  └─ core/            decompiled Discord desktop core
├─ docs/               documentation
├─ logo/               Larpcord logo (SVG and PNG)
├─ scripts/            repository scripts (source checks)
├─ src/                Larpcord itself
│  ├─ main.js          launcher: app identity, data folder, window patches, splash
│  ├─ preload-shim.js  per-window preload: DiscordNative compatibility, page hooks
│  ├─ updater.js       GitHub Releases updates → Discord's update button
│  ├─ admin/           settings pages, admin panel, page hooks (badges, larp)
│  └─ modules/         stand-ins for Discord's native modules
├─ tools/              developer tools (icon generator)
└─ build-installer.ps1 one-command installer build
```

## Documentation

| Document | |
| --- | --- |
| [Features](docs/Features.md) | What every page and option does |
| [Installation](docs/Installation.md) | Installing, updating, uninstalling, data locations |
| [Building](docs/Building.md) | Running from source and building the installer |
| [Releasing](docs/Releasing.md) | Publishing a new version so users get the update |
| [Architecture](docs/Architecture.md) | How Larpcord hooks into the Discord shell |
| [FAQ](docs/FAQ.md) | Common questions and troubleshooting |

## Contributing

Pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md) first. Security issues: see [SECURITY.md](SECURITY.md).

## Disclaimer

Larpcord is an independent project and is **not affiliated with, endorsed by, or supported by Discord Inc.** "Discord" is a trademark of Discord Inc. The `discord/` folders contain decompiled Discord desktop code that remains the property of Discord Inc. and is **not** covered by this repository's license. Using modified clients is against Discord's Terms of Service; you use Larpcord at your own risk.

## License

Larpcord's own code (everything except `discord/`) is released under the [MIT License](LICENSE).
