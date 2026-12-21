# AHK Canvas — Project Guide

Living doc. Update it on every commit.
Read by: **Cline** (builder), **Copilot** (supervisor), **Claude** (advisor).
Style rule: short bullets. No walls of text.

---

## 30-Second Snapshot

| Item | Value |
|---|---|
| App | AHK Canvas |
| Purpose | One clean Windows app to hold, run and manage all your `.ahk` scripts |
| Status | Fresh rebuild. Step 3 done (create + edit) |
| Platform | Windows desktop (Electron) |
| UI | React + TypeScript + Vite + Tailwind v4 |
| Backend | None. Electron main process + IPC (no Express) |
| Script storage | Real `.ahk` files in `scripts/` inside the app folder (dev: project root; packaged: next to the exe). Env `AHK_CANVAS_SCRIPTS` overrides, for testing. Git-ignored |
| AHK versions | v1 and v2 (both supported, both labeled) |
| Package manager | npm |
| Dev command | `npm run dev` |
| Build tool | electron-vite (builds main, preload, renderer) |
| Build command | `npm run build` → `out/` (package: `npm run package`, step 9) |
| Typecheck | `npm run typecheck` |
| Node | 20.19+ or 22.12+ (Vite 8 needs it) |
| Branch | `rebuild` on github.com/vegicoon/ahkCanvas |

---

## Current Commit Update

- Date: 2026-12-20
- Commit/PR: `feat: create and edit scripts in a code editor` (not pushed)
- Build step (1-9): 3
- What changed (1-3 lines):
  - IPC `scripts:read`, `scripts:save`, `scripts:create` (names checked: plain `name.ahk` only)
  - Monaco editor runs offline (`src/renderer/src/monaco/`), simple AHK v1+v2 highlighting
  - New shared `ui/Dialog`; `ui/Button` has a `primary` variant
- User-visible impact:
  - Click a card to edit, Ctrl+S to save, **+ New script** to make one
- Known risk/regression:
  - Files are read/written as UTF-8. An old ANSI-encoded v1 script with accents may show odd characters
  - Renderer bundle is ~6 MB (Monaco). Fine for a desktop app

### Blockers/Questions

- Blocker:
  - None
- Question:
  - None
- Needed from next LLM/human:
  - Step 4: real on/off (start/stop AutoHotkey)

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
   ├─ saves settings.json (on/off, startup flags)
   └─ tray, start-with-Windows
```

- UI **never** touches files or processes directly.
- Main process does all the real work.

---

## v1 vs v2 Rules

### Detection (in this order)
1. Look for `#Requires AutoHotkey v2` → **v2**
2. Look for `#Requires AutoHotkey v1` → **v1**
3. No directive? Guess from syntax:
   - v1 hints: `MsgBox, text`, `%var%`, `:=` mixed with `=` assigns, `IfWinExist`
   - v2 hints: `MsgBox("text")`, function-call style everywhere, `=>`
4. Still unsure → mark **"?"** and let the user pick

### Running
- v2 scripts → AutoHotkey **v2** exe
- v1 scripts → AutoHotkey **v1** exe
- Exe paths are set in Settings (auto-detect common install paths first)

### Upgrade (v1 → v2)
- Uses the community **AHK-v2-script-converter** (github.com/mmikeww/AHK-v2-script-converter)
- Flow: convert → show **before/after diff** → user clicks Save or Cancel
- Never overwrite without the user confirming
- Keep a backup copy of the v1 file

---

## Build Plan

Each step is small and testable. Finish + commit one before the next.

- [x] **1. Bare window** — Electron + React app opens and shows "Hello"
- [x] **2. Script cards** — read `.ahk` files from the scripts folder, show as cards
- [x] **3. Create + edit** — code editor (Monaco), save back to the file
- [ ] **4. Real on/off** — start/stop AutoHotkey for a script
- [ ] **5. v1/v2 badges** — detection rules above, badge on each card
- [ ] **6. Start with Windows** — two separate switches:
  - **App:** Settings toggle "Launch AHK Canvas at Windows startup" (Electron `app.setLoginItemSettings`)
  - **Scripts:** "Run at startup" switch on each card, saved as `runAtStartup: true/false` in `settings.json`
  - When the app launches at login, it starts every script flagged "Run at startup"
  - Launched at login → start hidden (tray, step 7); launched by hand → show the window
- [ ] **7. System tray** — close hides to tray; tray menu to show/quit
- [ ] **8. v1 → v2 upgrade** — converter + before/after diff
- [ ] **9. Package it** — Windows installer

---

## Folder Map

- `electron.vite.config.ts` — build setup for all 3 parts
- `src/renderer/index.html` + `src/renderer/src/` — React entry (`main.tsx`, `App.tsx`)
- `scripts/` — the user's `.ahk` files (git-ignored except `.gitkeep`)
- `src/main/` — Electron main process
  - `index.ts` — app start, window, tray
  - `ipc.ts` — all IPC handlers in one place
  - `scripts.ts` — read/write/list `.ahk` files
  - `runner.ts` — start/stop AutoHotkey processes
  - `detectVersion.ts` — v1/v2 detection
  - `settings.ts` — load/save `settings.json`
- `src/preload/index.ts` — exposes `window.api` via contextBridge
- `src/renderer/` — React UI
  - `App.tsx` — main page
  - `components/` — ScriptCard, ScriptEditor, NewScriptDialog (later: VersionBadge, UpgradeDiff, Settings)
  - `monaco/` — offline Monaco setup + AHK syntax colors
  - `components/ui/` — shared Button, Dialog
- `src/shared/types.ts` — types used by both sides (Script, Settings)

---

## Coding Conventions (Do / Don't)

### Naming
- Do: PascalCase for components and types, camelCase for variables and functions
- Do: booleans are real `true`/`false` (no 0/1)
- Don't: invent new field names without updating `src/shared/types.ts`

### IPC
- Do: add every new channel to `ipc.ts` **and** `preload/index.ts` **and** the types
- Do: name channels `area:action` (e.g. `scripts:list`, `runner:start`)
- Don't: turn on `nodeIntegration` or turn off `contextIsolation`

### Components
- Do: keep page state in `App.tsx`, pass handlers down as props
- Do: reuse `components/ui/`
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
- **+ New script** → name dialog → new `.ahk` from a v2 template, opens in the editor

### Planned
- [ ] Delete (and rename) scripts
- [ ] Real on/off
- [ ] v1/v2 badges
- [ ] Launch AHK Canvas at Windows startup (app setting)
- [ ] "Run at startup" switch on each script card
- [ ] System tray
- [ ] v1 → v2 upgrade with diff
- [ ] Windows installer

---

## LLM Context (Always Know)

- No Express, no API server, no ports. Everything goes through IPC.
- Script **code** lives in `.ahk` files. Script **settings** (on/off, startup, version override) live in `settings.json` in Electron's `userData` folder.
- The file name is the script's ID.
- Running scripts are tracked by PID in the main process.
- Evie is a beginner: explain new concepts in 1-2 lines, small steps only.

---

## Common Pitfalls

- Killing the app must also stop the AHK processes it started (or decide to leave them running, on purpose).
- A script can be edited outside the app. Re-read files on focus or watch the folder.
- AHK v1 and v2 may both be installed. Always pick the exe by the detected version.
- The converter is itself an AHK v2 script. Check its README for how to run it from the command line.
- Packaging on Windows may need an admin terminal (code-sign tool extraction failed last time).
- Test with copies: set `AHK_CANVAS_SCRIPTS` to a temp folder so real scripts aren't touched.
- `monaco-editor` pins an old `dompurify`; `overrides` in package.json forces the patched one.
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
