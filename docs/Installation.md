# Installation

## Install

1. Download **`LarpcordSetup.exe`** from the [latest release](https://github.com/bytezlol/LarpCord/releases/latest).
2. Run it. The one-click installer:
   - installs to `%LOCALAPPDATA%\Programs\Larpcord` (no admin rights needed)
   - adds **Larpcord** shortcuts to the Start menu and desktop
   - starts Larpcord
3. Log in with your Discord account.

> [!NOTE]
> The installer isn't code-signed, so Windows SmartScreen may show *"Windows protected your PC"*. Click **More info → Run anyway**.

Larpcord runs next to the official Discord app; it doesn't replace or modify it.

## Updates

Larpcord checks GitHub Releases every 30 minutes. When a new version has downloaded, Discord's green **download** button appears in the title bar; click it to install and restart. If you ignore it, the update installs the next time you quit Larpcord.

## Uninstall

**Windows Settings → Apps → Installed apps → Larpcord → Uninstall.**

Your data (login, settings) stays in `%APPDATA%\Larpcord`; delete that folder to remove everything.

## Data locations

| | Installed | From source |
| --- | --- | --- |
| App | `%LOCALAPPDATA%\Programs\Larpcord` | the repository |
| Data (login, cache) | `%APPDATA%\Larpcord\discord` | `.explorer-data\discord` |
| Larpcord settings | `…\discord\explorer-badges.json` | same |
| Performance switches | `%APPDATA%\Larpcord\explorer-perf.json` | `.explorer-data\explorer-perf.json` |
| Console log | `…\discord\explorer-console.log` | same |

## Start with Windows

Discord's **Open Discord** option (User Settings → Windows Settings) registers Larpcord under `HKCU\…\Run\Larpcord`. It never touches the official Discord app's startup entry.
