# Building

## Requirements

- Windows 10/11 x64
- [Node.js](https://nodejs.org/) 20 or newer (npm included)
- Git

## Run from source

```bash
git clone https://github.com/bytezlol/LarpCord.git
cd LarpCord
npm install
npm start
```

| Command | |
| --- | --- |
| `npm start` | Run Larpcord from source (data in `.explorer-data/`) |
| `npm run start:debug` | Same, with the main-process inspector on port 5858 (`chrome://inspect`) |
| `npm run check` | Syntax-check all Larpcord sources |
| `npm run dist` | Build `dist/LarpcordSetup.exe` |
| `npm run release` | Build and publish a GitHub release (needs `GH_TOKEN`, see [Releasing](Releasing.md)) |

Renderer DevTools: **Ctrl+Shift+I** in the Larpcord window.

### Test profile

Run a second instance with its own data, so experiments don't touch your main login:

```powershell
$env:EXPLORER_DATA_DIR = "$PWD\.explorer-data-test"; npx electron . --multi-instance
```

## Build the installer

```bash
npm run dist
```

Output in `dist/`:

| File | |
| --- | --- |
| `LarpcordSetup.exe` | One-click NSIS installer (~90 MB) |
| `LarpcordSetup.exe.blockmap` | Lets updates download only the changed parts |
| `latest.yml` | Update feed entry (version, size, SHA-512) |
| `win-unpacked/` | The packaged app, runnable without installing |

The build uses the locally installed Electron (`node_modules/electron/dist`), packs `src/`, `discord/bootstrap/` and `discord/core/` into `app.asar`, and embeds the GitHub update feed (`build.publish` in `package.json`).

## Icons

Icons live in `assets`. To make them in another colour:

```bash
npx electron tools/make-icon.js "#884CFF"
```

## Changing the Larpcord password

Only the SHA-256 of the password is stored (`PASSWORD_SHA256` at the top of `src/admin/panel.js`). Generate a new one with:

```bash
node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" "new password"
```
