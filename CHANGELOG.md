# Changelog

All notable changes to Larpcord are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [1.0.9004] - 2026-11-29

### Removed
- **Voice Messages** page in the Larpcord settings (the fake voice message length). It wasn't client-side: it changed what Discord stores for everyone. Recording voice messages still works.

## [1.0.9003] - 2026-11-29

First public build.

### Added
- **Larpcord** category in Discord's User Settings (Badges, Orbs, Username, Deleted Messages, Voice Messages), built from Discord's own sidebar elements and shown in the settings content area.
- Password prompt for the Larpcord settings, styled like Discord's *Add Account* dialog.
- Client-side badges with Discord's current hover-card wording, tier icons in *Your badges*, and live updates without reloading.
- Client-side Orbs balance and username, deleted-message logger, voice message recording.
- Size controls (zoom, chat text size, message spacing) and performance switches (GPU acceleration, uncapped FPS, no background throttling).
- Admin panel (`Ctrl+Shift+Y`) with overview, native module status, IPC monitor, API recorder, console and tools.
- Own app identity: Larpcord name, purple icon, taskbar entry, Start menu search, splash screen credit.
- One-click Windows installer (`LarpcordSetup.exe`) and automatic updates through GitHub Releases, using Discord's green update button.

[Unreleased]: https://github.com/bytezlol/LarpCord/compare/v1.0.9004...HEAD
[1.0.9004]: https://github.com/bytezlol/LarpCord/compare/v1.0.9003...v1.0.9004
[1.0.9003]: https://github.com/bytezlol/LarpCord/releases/tag/v1.0.9003
