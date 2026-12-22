# AHK Shelf — Project Guide

Living doc. Update it on every commit.
Read by: **Cline** (builder), **Copilot** (supervisor), **Claude** (advisor).
Style rule: short bullets. No walls of text.

---

## 30-Second Snapshot

| Item | Value |
|---|---|
| App | AHK Shelf |
| Purpose | One clean Windows app to hold, run and manage all your `.ahk` scripts |
| Status | Steps 1–10 done. Version 0.3.2 is published on GitHub (22 Dec 2026) |
| Platform | Windows desktop (Electron) |
| UI | React + TypeScript + Vite + Tailwind v4 |
| Backend | None. Electron main process + IPC (no Express) |
| Script storage | Real `.ahk` files in `scripts/` inside the app folder (dev: project root; packaged: next to the exe). Env `AHK_SHELF_SCRIPTS` overrides, for testing. Git-ignored |
| AHK versions | v1 and v2 (both supported, both labeled) |
| Package manager | npm |
| Dev command | `npm run dev` |
| Build tool | electron-vite (builds main, preload, renderer) |
| Build command | `npm run build` → `out/`; installer: `npm run package` → `dist\AHK-Shelf-Setup-<version>.exe`; release: `npm run release` |
| Typecheck | `npm run typecheck` |
| Tests | `npm test` (Vitest, in `tests/`). GitHub runs types, tests and build at every push |
| Node | 20.19+ or 22.12+ (Vite 8 needs it) |
| Branch | `main` on github.com/vegicoon/ahkShelf (called `rebuild` until 22 Dec 2026) |

---

## Current Commit Update

- Date: 2026-12-22
- Commit/PR: `docs: 0.3.2 is published, and the branch is now main`
- Build step (1-10): after step 10 (code review fixes)
- What changed (1-3 lines):
  - 0.3.2 is published, and the branch `rebuild` is now `main`. New in 0.3.2: v1 code from Claude is checked too, new scripts can't get names Windows keeps for itself (CON, NUL...), more tests
- User-visible impact:
  - Claude finds more of its own mistakes in v1 scripts
- Known risk/regression:
  - The sandbox can only be tested by running the app: GitHub's check doesn't open a window. After an Electron update or a preload change, test by hand: open and save a script, drop in an `.ahk` file, switch a script on and off

### Blockers/Questions

- Blocker:
  - None
- Question:
  - None
- Needed from next LLM/human:
  - Evie decides on: signing the installer

---

## The Concept

- See every script as a **card**
- **Create and edit** scripts in a code editor
- **Flip on/off** (it really starts and stops AutoHotkey)
- Choose which scripts **start with Windows**
- Lives in the **system tray**
- Each card shows a **v1 or v2 badge**
- **Upgrade** button turns a v1 script into v2, with a before/after check

---

## How It Works (Big Picture)

```
React UI (renderer)
   │  window.api.xyz()        ← only door, set up in preload
   ▼
preload.ts (contextBridge)
   │  ipcRenderer.invoke()
   ▼
Electron main process
   ├─ reads/writes .ahk files in the scripts folder
   ├─ starts/stops AutoHotkey.exe (child_process)
   ├─ saves settings.json (startup flags, v1/v2 picks)
   ├─ tray, start-with-Windows
   └─ claude.ts: named pipe (only when switched on in Settings)
         ▲
connector/server.ts, started by the Claude desktop app
```

- UI **never** touches files or processes directly.
- Main process does all the real work.

---

## v1 vs v2 Rules

### Detection (in this order)
1. Look for `#Requires AutoHotkey v2` → **v2**
2. Look for `#Requires AutoHotkey v1` → **v1**
   - Also with operators: `>=2.0` → v2, `>=1.1 <2.0` → v1. A `#Requires` inside a comment doesn't count
3. No directive? Guess from syntax (comments, quoted text and hotstring text don't count):
   - v1 hints: `MsgBox, text`, `%var%`, `:=` mixed with `=` assigns, `IfWinExist`
   - v2 hints: `MsgBox("text")`, function-call style everywhere, `=>`
4. Still unsure → ask AutoHotkey v2 to check it **without running it** (`AutoHotkey64.exe /Validate /ErrorStdOut file`, `src/main/validateV2.ts`)
   - exit 0 → **v2**, error → **v1** (cached per file + modified time)
   - Tested: /Validate runs no code and grabs no hotkeys
5. No v2 installed (so no check) → mark **"?"** and let the user pick (switch is disabled until they do)
6. The user's pick (badge dropdown) always wins; saved as `versionOverride` in `settings.json`
7. Safety check: `#Requires v2` but the syntax looks v1 **and** v2 `/Validate` fails → card shows a warning (`versionWarning`). Common cause: v1 code pasted under the New script template's `#Requires` line

### Running
- v2 scripts → AutoHotkey **v2** exe
- v1 scripts → AutoHotkey **v1** exe
- Exe paths auto-detected again on every Refresh, window focus and script start (`src/main/ahkExes.ts`):
  - v2: `Program Files\AutoHotkey\v2\AutoHotkey64.exe`
  - v1: newest `Program Files\AutoHotkey\v1.x\AutoHotkeyU64.exe`, or old-style `AutoHotkey\AutoHotkeyU64.exe`
  - Env `AHK_SHELF_AHK_ROOT` overrides the search folder (testing)
  - Also looked for in `Program Files (x86)` and `%LOCALAPPDATA%\Programs`.
  - **Settings → Choose folder…** (`ahkFolder` in `settings.json`) is searched first; what isn't in it comes from the usual places. It lives inside `findAhkExes()`, so the runner, v2 check, upgrade and connector all follow it. A folder without AutoHotkey is refused; if it goes bad later, the usual places are used and the app says so

### Upgrade (v1 → v2)
- Uses the community **AHK-v2-script-converter** (github.com/mmikeww/AHK-v2-script-converter, Unlicense)
- Bundled copy, pinned commit, only the files needed: `resources/converter/` (see its README to update)
- Our wrapper `resources/converter/convert-cli.ahk` runs it with AHK v2, no windows (`gQCV2_Test := false` hides its progress GUI)
- `src/main/upgrade.ts`: preview in a temp file (nothing saved) → apply = backup + save + clear any v1 pick; adds `#Requires AutoHotkey v2.0` if missing
- Flow: convert → show **before/after diff** → user clicks Save or Cancel
- Never overwrite without the user confirming
- Keep a backup copy of the v1 file: `scripts\backups\<name>.v1-backup-<date-time>.ahk` (10 newest per script; older ones go to the Recycle Bin)

---

## Build Plan

Each step is small and testable. Finish + commit one before the next.

- [x] **1. Bare window** — Electron + React app opens and shows "Hello"
- [x] **2. Script cards** — read `.ahk` files from the scripts folder, show as cards
- [x] **3. Create + edit** — code editor (Monaco), save back to the file
- [x] **4. Real on/off** — start/stop AutoHotkey for a script
- [x] **5. v1/v2 badges** — detection rules above, badge on each card
- [x] **6. Start with Windows** — two separate switches:
  - **App:** Settings toggle "Launch AHK Shelf at Windows startup" (Electron `app.setLoginItemSettings`)
  - **Scripts:** "Run at startup" switch on each card, saved as `runAtStartup: true/false` in `settings.json`
  - When the app launches at login, it starts every script flagged "Run at startup"
  - Launched at login (`--hidden` flag) → tray only, no window; launched by hand → show the window
  - "Run at startup" scripts start every time the app opens (by hand or at login). This is also how on/off is "remembered"
- [x] **7. System tray** — close hides to tray; tray menu to show/quit
- [x] **8. v1 → v2 upgrade** — converter + before/after diff
  - Extras done with it: v2 check before saving (removes unreachable `return`s), Delete button (confirm → Recycle Bin), warning when a v2 line sits on v1 code
- [x] **9. QoL + extra features** — Evie's list (2026-12-21):
  - [x] **9.1 Closing the app stops scripts** — already works: tray Quit stops all scripts; ✕ hides to tray and keeps them running. Evie: "its fine as is" (no change)
  - [x] **9.2 Remove the menu bar** — `Menu.setApplicationMenu(null)` in `index.ts`
  - [x] **9.3 Hide AutoHotkey's own tray icons** — runner starts AHK with `/include resources/no-tray-icon.ahk` (`#NoTrayIcon`), works in v1 + v2, scripts untouched
  - [x] **9.4 Design flavor** — dark purple glass look from her reference: sidebar (New script, filters All / Running / Run at startup, Tools, AHK status), glass cards, pill buttons, dark Monaco theme `ahk-dark`. All colors live in `index.css` (`.glass`, `.card`, `.btn-*`, `.box-*`, ...)
  - [x] **9.5 Notifications button** — bell in the header with an unread count; every notice pops up briefly (toast) and lands in the bell list (created, saved, deleted, upgraded, script errors). `src/renderer/src/notifications.tsx` (`useNotify().notify(kind, text)`)
  - [x] **9.6 Refresh feedback** — Refresh button says "Refreshed: N scripts found." (the quiet focus refresh stays quiet)
  - [x] **9.7 Add existing scripts** — sidebar **Add existing scripts…** (file dialog, many .ahk) or drop .ahk files on the window → copied into `scripts` (originals untouched). Name taken → asks **Rename** (`Name (2).ahk`) or **Skip**; never overwrites (`COPYFILE_EXCL`). 🔔 says how many. `src/main/importScripts.ts`
- [x] **10. Package it** — Windows installer + auto-update
  - electron-builder NSIS, `electron-builder.yml`: short wizard that asks where to install, **per-user** (default `%LOCALAPPDATA%\Programs\ahk-shelf`) → no admin, scripts folder writable; unsigned
  - `build/installer.nsh` (`customRemoveFiles`): uninstall **and update** keep `<install>\scripts` (default would delete the whole folder)
  - "Where to install" page (own page in `build/installer.nsh`): makes an `ahk-shelf` folder inside the picked one; refuses folders with other files in them or without write access; installing to a new place copies `scripts` (originals stay) and fixes the Start-with-Windows entry
  - `extraResources`: `converter/`, `no-tray-icon.ahk`; `files` includes `resources/icon.png`
  - Start-with-Windows entry points at the installed exe (`"…\AHK Shelf.exe" --hidden`); a real uninstall removes it, an update keeps it
  - AutoHotkey missing → error notice once per launch with **Open autohotkey.com** (main page only) + sidebar link
  - `src/main/updater.ts` (electron-updater, GitHub Releases): checks 5 s after start and every 6 hours (installed only) → 🔔 "Update available" + **Download and restart** → silent install, reopens
  - Tested end to end: install, scripts next to exe, Run entry, real update 0.1.0 → 0.1.1 (local test server), uninstall keeps scripts

---

## Publishing a Release (auto-update)

Installed copies check GitHub Releases of `vegicoon/ahkShelf` at start and every 6 hours. To ship a new version:

1. Bump `"version"` in `package.json` (e.g. `0.1.0` → `0.1.1`), commit, push.
2. One time: make a GitHub token (Settings → Developer settings → Fine-grained token, repo `ahkShelf`, **Contents: Read and write**). Never commit it.
3. In PowerShell in the project folder, set the token without typing it. Run this, copy the token on GitHub while it waits, then press Enter:
   `$null = Read-Host "Copy the token, then press Enter"; $env:GH_TOKEN = Get-Clipboard`
4. `npm run release`
   - Builds the installer and uploads `AHK-Shelf-Setup-<version>.exe`, `.blockmap` and `latest.yml` to one **draft** release, then checks that all three are there.
   - Close PowerShell afterwards, so it forgets the token. Never paste the token in a chat or screenshot.
5. On GitHub → Releases → open the draft → **Publish release**. Installed apps see it at their next check.
- First install for anyone: download `AHK-Shelf-Setup-<version>.exe` from the Releases page.
- Don't delete `latest.yml` from a release: the updater reads it.
- Don't upload with `electron-builder --publish always`: the installer and `.blockmap` start at the same moment and each makes its own draft (happened with 0.1.1 and 0.2.3).

---

## Folder Map

- `electron.vite.config.ts` — build setup for all 3 parts
- `electron-builder.yml` — installer settings (NSIS, per-user, publish to GitHub)
- `README.md`, `LICENSE` (MIT), `docs/screenshot.png` — what people see on GitHub. The screenshot uses made-up scripts and shows no private folders
- `tests/` — tests. Ones that touch files import `tempApp.ts` first: it gives each test its own empty folder and blocks the real ones. Ones that start real AutoHotkey import `realAhk.ts` too: they're skipped without AutoHotkey v1 and v2, but not on GitHub, where the check downloads both
- `.github/workflows/check.yml` — the check GitHub runs at every push. It never publishes. Its actions are pinned to exact commits; `.github/dependabot.yml` makes GitHub open a pull request when there are newer ones
- `connector/` — the Claude connector: `server.ts` (the MCP tools and what Claude is told about writing scripts) + `manifest.json`. It only passes requests to the running app
- `tools/connector.mjs` — `npm run connector`: packs it into `resources/claude/AHK-Shelf-for-Claude.mcpb` (git-ignored, made at every build)
- `tools/release.mjs` — `npm run release`: build, upload as one draft, check
- `build/installer.nsh` — "where to install" page + uninstall/update keeps the scripts folder
- `src/renderer/index.html` + `src/renderer/src/` — React entry (`main.tsx`, `App.tsx`)
  - `errorText.ts` — turns a caught error into plain text for the user
  - `notifications.tsx` — notify() + toasts + bell (all notices go through here)
- `resources/icon.png` — app + tray icon
- `resources/converter/` — bundled v1 → v2 converter (pinned, Unlicense)
- `resources/no-tray-icon.ahk` — `/include`d into every script we start, hides AHK's tray icon
- `scripts/` — the user's `.ahk` files (git-ignored except `.gitkeep`)
- `src/main/` — Electron main process
  - `index.ts` — app start, window, close-to-tray, single instance
  - `windowState.ts` — remembers the window size and place (`window.json` in userData)
  - `tray.ts` — tray icon + menu
  - `ipc.ts` — all IPC handlers in one place
  - `scripts.ts` — read/write/list `.ahk` files
  - `textFiles.ts` — read any encoding, save safely (temp file + rename). Scripts and settings go through here
  - `drafts.ts` — keeps the editor's unsaved code in `userData\drafts`, until it's saved or dropped
  - `unsaved.ts` — is there unsaved code in the window? Quit and update check it
  - `runner.ts` — start/stop AutoHotkey processes
  - `successor.ts` — find or end the new process a script starts when it uses `Reload`
  - `ahkExes.ts` — find the v1/v2 AutoHotkey exes
  - `chooseAhk.ts` — the AutoHotkey folder picked in Settings
  - `detectVersion.ts` — v1/v2 detection
  - `validateV2.ts` — load-only v2 check for scripts the rules can't place
  - `settings.ts` — load/save `settings.json`
  - `upgrade.ts` — v1 → v2 convert preview + apply with backup
  - `backups.ts` — copies in `scripts\backups` (before an upgrade, before a change by Claude), 10 newest of each kind
  - `claude.ts` — answers the Claude connector
  - `addToClaude.ts` — the **Add to Claude** button: opens the connector file in the Claude app
  - `resources.ts` — `resourcePath()` for files in /resources (dev + packaged)
  - `updater.ts` — auto-update (check at start, download on click, restart)
  - `importScripts.ts` — copy existing .ahk files into the scripts folder (never overwrites)
  - `checkV2.ts` — load code with v2 `/Validate` and collect errors + warnings
  - `startup.ts` — Windows login item + start "Run at startup" scripts
- `src/preload/index.ts` — exposes `window.api` via contextBridge
- `src/renderer/` — React UI
  - `App.tsx` — main page
  - `components/` — ScriptCard, ScriptEditor, NewScriptDialog, VersionBadge, SettingsDialog, UpgradeDiff, ErrorScreen (shown when a screen crashes)
  - `monaco/` — offline Monaco setup + AHK syntax colors
  - `components/ui/` — shared Button, Dialog, Toggle
- `src/shared/types.ts` — types used by both sides (Script, Settings)
- `src/shared/claudePipe.ts` — pipe name + message format, used by the app and the connector (never by the UI)

---

## Coding Conventions (Do / Don't)

### Naming
- Do: PascalCase for components and types, camelCase for variables and functions
- Do: booleans are real `true`/`false` (no 0/1)
- Don't: invent new field names without updating `src/shared/types.ts`

### IPC
- Do: add every new channel to `ipc.ts` **and** `preload/index.ts` **and** the types
- Do: name channels `area:action` (e.g. `scripts:list`, `runner:start`)
- Don't: turn on `nodeIntegration` or turn off `contextIsolation` or `sandbox` (the preload can only import from `electron`, no Node modules)

### Components
- Do: keep page state in `App.tsx`, pass handlers down as props
- Do: reuse `components/ui/`
- Do: wrap calls to `window.api` in `attempt()` (App.tsx), so a failure is shown
- Don't: copy-paste button/dialog code

### Feature Add Flow
1. Add the logic in `src/main/`
2. Add the IPC handler + preload method + type
3. Wire the UI in `src/renderer/`
4. Test with `npm run dev`, then commit

---

## Features

### Working Now
- App window opens with `npm run dev`
- Script cards: name, first `;` comment as description, last edited, size
- Refresh button, Open scripts folder button, auto re-read on window focus
- Click a card → Monaco code editor with AHK colors; Save button + Ctrl+S; warns on unsaved Back
- Script also changed in another program → saving asks which version to keep
- Unsaved editor code is kept through a shutdown or crash; the bell offers to open it again
- **+ New script** → name dialog → pick v2 or v1 → new `.ahk` with the matching `#Requires` line, opens in the editor
- On/off switch per card starts/stops AutoHotkey with the matching exe (v1 or v2)
- Load errors (e.g. syntax) and error exit codes show on the card; "v1/v2 not installed" disables the switch
- Quitting the app stops every script it started
- Running script renamed or moved outside the app → a box above the cards (and the tray menu) lets you stop it
- Running script edited (in the app or outside) → card warns "Edited since it started" + **Restart** button
- v1 / v2 / ? badge on each card. It's a dropdown: pick v1 or v2 (shows ✎), or back to auto
- "?" scripts can't start until you pick a version
- "Run at startup" checkbox on each card: starts that script whenever the app opens (the card says so if the app itself doesn't start with Windows)
- **Add existing scripts…** or drop `.ahk` files on the window → copied in, never overwrites
- Bell with all notices; update notice with **Download and restart**
- Window remembers its size and place
- **Settings** dialog: "Launch AHK Shelf at Windows startup" toggle, "Let Claude write scripts" switch with an **Add to Claude** button, and which AHK exes were found, with **Choose folder…**
- **Claude connector**: the user tells the Claude desktop app what they want, Claude writes the script and adds it. Code that AutoHotkey can't load is refused, v2 (`/Validate`) and v1 (`/iLib NUL`, finds less). Neither runs the code. Changing a script keeps a backup, and is refused if the file changed since Claude read it
- Tray icon: click = open; right-click = Open, each script with a tick (click to start/stop), Quit
- Closing the window hides it to the tray (one-time bubble says so); scripts keep running
- Only one copy of the app runs; opening it again shows the existing window
- Each card has **Delete…** → "are you sure?" pop-up → stops it if running, moves the file to the **Recycle Bin**, forgets its settings
- v1 cards have **Upgrade to v2…** → side-by-side diff (right side editable) → **Save as v2** or **Cancel**; v1 original backed up to `scripts\backups` first
- The upgrade screen runs the AutoHotkey v2 check (runs no code) and lists errors/warnings with line links; it re-checks as you edit. Leftover unreachable `return` lines are taken out automatically

### Planned
- [ ] Rename scripts
- [ ] Evie decides: linting, signing the installer
- [ ] Keep edits on the upgrade screen through a shutdown (the editor already does)

---

## LLM Context (Always Know)

- No Express, no API server, no ports. Everything goes through IPC. The one exception is the Claude connector's named pipe.
- The Claude connector can't start, stop or delete scripts or turn on "Run at startup", on purpose: new code only runs when the user switches it on. Don't add that without asking Evie.
- Script **code** lives in `.ahk` files. Script **settings** (run at startup, version override) live in `settings.json` in Electron's `userData` folder.
- The file name is the script's ID.
- Running scripts are tracked by process (`runner.ts`), also after a `Reload`.
- Evie is a beginner: explain new concepts in 1-2 lines, small steps only.

---

## Common Pitfalls

- **Signing and updates.** The installer isn't signed, so don't set `publisherName`: electron-updater then refuses every unsigned update, ours too.
- **electron-builder 27 / electron-updater 7** (still alpha on 2026-12-22, ours stays on 26 / 6) changes this. Read its [migration pages](https://www.electron.build/docs/migration/v27-breaking-changes/) first, and test an update with a test copy of the app:
  - `npm run release` will need an update key (`electron-builder create-update-key`, free). Then a stolen GitHub token alone can't push a fake update to copies that have the key. Keep the private key safe, off GitHub, with a backup
  - No `publisherName` makes updates fail, unless `win.verifyUpdateCodeSignature: false` is set. Unsigned, we need that line
  - With a signing service like SignPath, the installer is signed on their side, so `npm run release` on the PC is no longer enough
- GitHub's Windows machines don't have AutoHotkey. `check.yml` downloads v1 and v2 for the tests, and the tests fail there if either is missing.
- `resources/converter/` is third-party code that runs on the user's PC when they click **Upgrade to v2…**. Read what changed before you update its pinned commit.
- The Claude app from the Microsoft Store doesn't open `.mcpb` files on a double-click, so **Add to Claude** in Settings starts Claude with the file (`addToClaude.ts`). If Claude isn't found, it shows the file in File Explorer to drag in.
- The connector can't move to Claude's Plugins page as a plugin: a plugin's local connector doesn't work in Claude's normal chat, only in Cowork and Claude Code (Claude docs, 2026-12-22). As an extension it works in chat, and it's still listed under "Your plugins".
- Files that a program started by the Store version of Claude writes under AppData can end up in Claude's private copy. That's why the connector asks the app to save, and never writes files itself.
- The `.mcpb` zip must not contain folder entries (Claude's unpacker fails on them), and the connector must not use `console.log` (stdout is the line to Claude).
- Installed connectors don't update with the app. After changing `connector/`, click **Add to Claude** again.

- **Renamed from "AHK Canvas" to "AHK Shelf"** (2026-12-21, after 0.1.1), everything: app ID, package name, settings + install folders, repo, project folder. Windows sees it as a new app: 0.1.1 can't update to it, so uninstall the old one and copy scripts + `settings.json` over. Don't change the app ID, package name or repo again without a plan.
- **Installer deletes its folder** on uninstall and on every auto-update unless `build/installer.nsh` keeps `scripts`. Never remove that macro. During the update the scripts sit in `<install folder>.scripts-keep`; never delete that folder, it can be the only copy.
- Don't turn on electron-builder's `allowToChangeInstallationDirectory`: it can install into a folder with other files, and uninstall/update deletes that whole folder. Our own page guards against it.
- Test installers with their own appId, productName and package name (`-c.appId=… -c.productName=… -c.extraMetadata.name=…`), so the real install isn't touched.
- Installed app scripts live in `<install folder>\scripts`, by default `%LOCALAPPDATA%\Programs\ahk-shelf\scripts` (not the repo's `scripts/`). Use **Open scripts folder** to copy scripts in.
- Dev copy and installed copy share `%APPDATA%\ahk-shelf` (same package name): same `settings.json`, and only one can run at a time (single-instance lock). Test installs with `AHK_SHELF_SETTINGS` + `AHK_SHELF_PROFILE`.
- Renderer packages (react, monaco) are **devDependencies**: vite bundles them. Only main-process packages (electron-updater) go in `dependencies`, or the installer grows.
- Building an installer into a very long output path made makensis fail; build into `dist/` (git-ignored).

- Decided: quitting the app (tray **Quit**, or an update) stops the AHK processes it started (`before-quit` → `stopAll`). At Windows shutdown `before-quit` doesn't run; Windows closes the scripts itself. Left that way on purpose: Windows lets a script's `OnExit` code run first, our stop wouldn't. Closing the window does NOT quit.
- Script encodings: older scripts may be ANSI or UTF-16. Always read with `readText` and save with `saveText` (`textFiles.ts`), never `readFile(…, 'utf8')`. Saving keeps UTF-16; the rest becomes UTF-8, with a BOM if the code has letters like é (AHK v1 needs the BOM).
- Change settings only through `changeSettings` in `settings.ts` (one at a time). Load + save by hand loses changes.
- Stopping a script ends only the script, never programs it opened (no `taskkill /T`): that would close the user's browser or Word.
- `Reload` makes AutoHotkey start a new process and end the old one. `successor.ts` finds it by `/restart`, the script path and our `no-tray-icon.ahk` in the command line, so copies opened outside the app are never touched.
- Scripts are started with `/ErrorStdOut` so load errors come back as text instead of a pop-up.
- Edited-while-running is spotted by comparing the file's modified time to the time it was started (`runner.ts`).
- A script can be edited outside the app. Re-read files on focus. `saveScript` needs the code as it was opened (`expected`) and saves nothing if the file is different by now.
- AHK v1 and v2 may both be installed. Always pick the exe by the detected version.
- The converter is itself an AHK v2 script. Check its README for how to run it from the command line.
- Packaging on Windows may need an admin terminal (code-sign tool extraction failed last time).
- Testing the Windows startup toggle edits `HKCU\...\CurrentVersion\Run`: note the value first and put it back after a test. Test copies share the entry name with the real app (`electron.app.<productName>`), so a test can overwrite the real one.
- `/Validate` on a script with a `#Warn` problem pops a warning box and waits forever. Always validate through `checkV2.ts` (wrapper sets `#Warn All, StdOut` or `Off`).
- The converter can leave an unreachable `return` at the end (after the v1 auto-execute `return`); v2 warns on every start. `removeUnreachableReturns` drops it.
- A running dev copy blocks test copies (one-copy rule): set `AHK_SHELF_PROFILE` to a temp folder for tests.
- Test with copies: set `AHK_SHELF_SCRIPTS` to a temp folder so real scripts aren't touched.
- `overrides` in package.json forces patched versions: `dompurify` (monaco-editor pins an old one) and `semver` (electron-updater and electron-builder pin an old one).
- Vitest stays on version 4 for now: version 5 needs Node 22.
- `npm audit --omit=dev` = what ships in the app; keep that at 0. The other warnings are in electron-builder's own tools (`tar`, `plist`, `minimatch`): build time only, and fixed versions need Node 22 or are untested with it. Don't run `npm audit fix --force`: it installs an old electron-builder and electron-updater.
- `scripts/*.ahk` are the user's own files: git-ignored, never delete them.
- `dist`/`dist_electron`/`out` build folders go in `.gitignore` (a 154MB exe once broke a push).
- If `npm run dev` says "Electron uninstall", the Electron download was skipped. Run `npm install` again (the `postinstall` script downloads it).

---

## Update Checklist (Per Commit)

- [ ] Snapshot still accurate
- [ ] Build Plan step ticked
- [ ] Features section updated
- [ ] Pitfalls/context updated if behavior changed
- [ ] Current Commit Update filled in
- [ ] Commit message uses conventional style (`feat:`, `fix:`, `docs:`, `chore:`)
