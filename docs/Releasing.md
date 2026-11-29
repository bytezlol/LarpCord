# Releasing

Installed copies of Larpcord update from this repository's **GitHub Releases**. A release must contain `LarpcordSetup.exe`, `LarpcordSetup.exe.blockmap` and `latest.yml`; electron-updater reads `latest.yml`, downloads the installer, and Discord's green update button appears for users.

## 1. Bump the version

Edit `version` in `package.json`. Keep the `1.0.9xxx` scheme (Discord's web app reads the desktop version, so it shouldn't go backwards): `1.0.9003` → `1.0.9004`.

Add the changes to [CHANGELOG.md](../CHANGELOG.md).

```bash
git commit -am "Release 1.0.9004"
git tag v1.0.9004
git push && git push --tags
```

## 2a. Publish with GitHub Actions (recommended)

Pushing a `v*` tag runs [`.github/workflows/release.yml`](../.github/workflows/release.yml): it builds the installer on Windows and uploads the three files to a GitHub release for that tag, using the repository's built-in `GITHUB_TOKEN`. Nothing to configure.

## 2b. Publish from your PC

Build with `npm run dist`, then create a release for the tag on GitHub (**Releases → Draft a new release**) and upload `dist/LarpcordSetup.exe`, `dist/LarpcordSetup.exe.blockmap` and `dist/latest.yml`. Publish it (not as a draft).

## 3. Check

- The release on GitHub has `LarpcordSetup.exe`, `LarpcordSetup.exe.blockmap` and `latest.yml`, and is **published** (not a draft).
- An older installed Larpcord shows the green update button within 30 minutes (or after a restart).

Users who install for the first time just download `LarpcordSetup.exe` from the release.
