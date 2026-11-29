# Security Policy

## Supported versions

Only the latest release receives fixes. Installed copies update themselves; make sure yours is current (admin panel → Overview shows the version).

| Version | Supported |
| --- | --- |
| Latest release | ✅ |
| Older releases | ❌ |

## Reporting a vulnerability

Please **do not open a public issue** for security problems.

Use GitHub's private reporting instead: **Security → Report a vulnerability** on [bytezlol/LarpCord](https://github.com/bytezlol/LarpCord/security/advisories/new). Include steps to reproduce and the affected version. You'll get a reply as soon as possible; please give us time to release a fix before disclosing.

## Scope

In scope: code in `src/`, the installer, and the update mechanism (for example, anything that could leak a user's token, run code from an untrusted source, or bypass the Larpcord settings password).

Out of scope: Discord's own services and the decompiled Discord code (report those to [Discord](https://discord.com/security)).

## Good to know

- Larpcord never sends your token or settings anywhere except Discord itself.
- Updates are downloaded only from this repository's GitHub Releases.
- The Larpcord settings password is stored only as a SHA-256 hash.
