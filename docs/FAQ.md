# FAQ

### Can other people see my badges, Orbs or username?
No. Larpcord only changes what your own window shows. Discord's servers and everyone else see your real account.

### Does Larpcord replace the official Discord app?
No. It installs separately (`%LOCALAPPDATA%\Programs\Larpcord`), has its own data folder and taskbar entry, and doesn't touch Discord's files or startup entry.

### Can I get banned?
Modified clients are against Discord's Terms of Service. Larpcord doesn't send modified data to Discord, but you use it at your own risk.

### Voice and video calls don't work
Discord's native voice engine (and overlay, game detection, RPC, cloud sync) isn't loaded. Text, servers, DMs, settings and voice messages work.

### "Windows protected your PC" when installing
The installer isn't code-signed. Click **More info → Run anyway**.

### I forgot the Larpcord settings password
The password is set by whoever built your copy (see [Building](Building.md#changing-the-larpcord-password)). Only its hash is stored, so it can't be read back.

### The Larpcord category doesn't show in User Settings
Discord may have changed its settings layout. Open the admin panel (**Ctrl+Shift+Y**) → **Console** and look for a line starting with `[larpcord] settings sidebar model`, then open a [bug report](https://github.com/bytezlol/LarpCord/issues/new?template=bug_report.yml) with it. That line contains only element structure, no personal data.

### The "installation is corrupt" banner
Larpcord hides it. It only appears because the native modules aren't loaded.

### How do I reset everything?
Quit Larpcord and delete `%APPDATA%\Larpcord` (installed) or `.explorer-data` (from source). You'll be logged out.

### Where are the logs?
`%APPDATA%\Larpcord\discord\explorer-console.log`, or the admin panel's **Console** page.
