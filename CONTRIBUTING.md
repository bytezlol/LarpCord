# Contributing to Larpcord

Thanks for helping out! This guide covers how to report problems, suggest features and send changes.

## Reporting bugs

Open a [bug report](https://github.com/bytezlol/LarpCord/issues/new?template=bug_report.yml). Include:

- your Larpcord version (admin panel → Overview, or the installer you used)
- what you did, what you expected and what happened
- the relevant lines from the console log: `%APPDATA%\Larpcord\discord\explorer-console.log` (installed) or `.explorer-data\discord\explorer-console.log` (from source)

**Never post your Discord token, password, or a full log without checking it first.**

## Suggesting features

Open a [feature request](https://github.com/bytezlol/LarpCord/issues/new?template=feature_request.yml) and describe the problem it solves.

## Development setup

```bash
git clone https://github.com/bytezlol/LarpCord.git
cd LarpCord
npm install
npm start
```

Use a separate test profile so you don't touch your main login:

```powershell
$env:EXPLORER_DATA_DIR = "$PWD\.explorer-data-test"; npx electron . --multi-instance
```

## Pull requests

1. Fork the repo and create a branch from `main` (`feature/...` or `fix/...`).
2. Keep changes focused; one topic per pull request.
3. Run `npm run check` before pushing (CI runs it too).
4. Describe what changed and how you tested it, with screenshots for UI changes.
5. Update the docs in `docs/` when behaviour changes.

### Code guidelines

- Larpcord code lives in `src/`. Do **not** edit the decompiled sources in `discord/`; hook them from `src/` instead.
- Everything must stay client-side: never send modified data to Discord's servers.
- Plain CommonJS, 2-space indentation, single quotes, semicolons.
- Page hooks (`src/admin/page-*.js`) are serialised into the page: keep them self-contained (no closures over Node modules).
- Wrap anything that touches Discord's internals in `try/catch` so a Discord update can't break the app.

### Commit messages

Short imperative subject (≤ 72 chars), e.g. `Fix badge hover card for Nitro tiers`, optionally followed by a body explaining *why*.

## Releases

Maintainers publish releases; see [docs/Releasing.md](docs/Releasing.md).
