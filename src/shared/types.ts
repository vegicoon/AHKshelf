// Types used by both main/preload and the React UI.

export type AhkVersion = 'v1' | 'v2' | 'unknown'

/** Per-script settings, saved in settings.json (key = script ID). */
export interface ScriptSettings {
  versionOverride?: 'v1' | 'v2' // user picked the version on the badge
  runAtStartup?: boolean // start this script whenever AHK Shelf opens
}

/** settings.json in Electron's userData folder. */
export interface Settings {
  scripts: Record<string, ScriptSettings>
  claude?: boolean // the Claude connector may add and change scripts
  ahkFolder?: string // where to look for AutoHotkey first (picked in Settings)
}

/** Claude added or changed a script through the connector. */
export interface ClaudeChange {
  id: string
  action: 'created' | 'updated'
}

/** One .ahk file in the scripts folder. The file name is its ID. */
export interface Script {
  id: string // file name, e.g. "CaseCycler.ahk"
  name: string // file name without ".ahk"
  path: string // full path on disk
  sizeBytes: number
  modifiedAt: string // ISO date
  description: string // first comment line, or "" if none
  version: AhkVersion // the one used to run it: user's pick if set, else detected
  detectedVersion: AhkVersion // what detectVersion.ts guessed from the code
  versionOverride?: 'v1' | 'v2' // set when the user picked on the badge
  checkedByAhk: boolean // rules couldn't tell, so AutoHotkey v2 checked the code (without running it)
  versionWarning?: string // e.g. the top line says v2 but the code looks like v1
  runAtStartup: boolean // started automatically when AHK Shelf opens
}

export interface ScriptList {
  folder: string // the scripts folder being read
  scripts: Script[]
}

/** Unsaved code from the editor, kept so a shutdown or crash can't lose it. */
export interface Draft {
  code: string // what was typed
  base: string // the saved code it started from
}

/** Result of converting a v1 script (nothing saved yet). */
export interface UpgradePreview {
  before: string // the v1 code now
  after: string // converted v2 code (lines with "; V1toV2:" are converter notes)
  notes: string // anything the converter printed
  removedReturns: number // leftover `return` lines that could never run, already taken out
  check: V2Check // what AutoHotkey v2 says about `after`
}

/** One thing AutoHotkey v2 reported while loading code. line = null when it's not in this script. */
export interface V2Problem {
  kind: 'error' | 'warning'
  line: number | null
  message: string
}

/** Result of loading code with AutoHotkey v2 /Validate (runs nothing). ran = false: v2 not installed. */
export interface V2Check {
  ran: boolean
  problems: V2Problem[]
}

/** Where the AutoHotkey exes are. null = not installed. */
export interface AhkExes {
  v1: string | null
  v2: string | null
}

/** The AutoHotkey folder picked in Settings. */
export interface AhkFolder {
  path: string
  works: boolean // false: AutoHotkey isn't in it (any more), so only the usual places are used
}

/** What's running right now. */
export interface RunnerState {
  running: string[] // script IDs that are on
  edited: string[] // running scripts whose file changed since they started (restart to apply)
  missing: string[] // running scripts whose file was renamed, moved or deleted outside the app
  errors: Record<string, string> // script ID → last error message
  exes: AhkExes
  ahkFolder: AhkFolder | null // null = none picked
}

export interface Api {
  versions: {
    electron: string
    node: string
  }
  scripts: {
    list: () => Promise<ScriptList> // IPC: scripts:list
    read: (id: string) => Promise<string> // IPC: scripts:read → the file's code
    // IPC: scripts:save → false (nothing saved) if the file no longer matches `expected`. null = save anyway
    save: (id: string, code: string, expected: string | null) => Promise<boolean>
    create: (name: string, version: 'v1' | 'v2') => Promise<string> // IPC: scripts:create → new script's id
    openFolder: () => Promise<void> // IPC: scripts:openFolder
    pickToImport: () => Promise<string[]> // IPC: scripts:pickToImport (file dialog, .ahk, many) → paths
    checkImport: (paths: string[]) => Promise<ImportCheck> // IPC: scripts:checkImport
    import: (paths: string[], onClash: 'rename' | 'skip') => Promise<ImportResult> // IPC: scripts:import (copies, never overwrites)
    pathForFile: (file: File) => string // dropped file → its path (Electron webUtils, no IPC)
    delete: (id: string) => Promise<void> // IPC: scripts:delete (stops it, Recycle Bin, forgets its settings)
    setVersion: (id: string, version: 'v1' | 'v2' | null) => Promise<void> // IPC: scripts:setVersion (null = back to auto)
    setRunAtStartup: (id: string, on: boolean) => Promise<void> // IPC: scripts:setRunAtStartup
    previewUpgrade: (id: string) => Promise<UpgradePreview> // IPC: upgrade:preview (saves nothing)
    applyUpgrade: (id: string, code: string, before: string) => Promise<string> // IPC: upgrade:apply → backup file path
    checkV2: (code: string) => Promise<V2Check> // IPC: upgrade:check (loads the code with v2, runs nothing)
    saveDraft: (id: string, draft: Draft) => Promise<void> // IPC: drafts:save (kept until saved or dropped)
    readDraft: (id: string) => Promise<Draft | null> // IPC: drafts:read
    removeDraft: (id: string) => Promise<void> // IPC: drafts:remove
    listDrafts: () => Promise<string[]> // IPC: drafts:list → script IDs with unsaved code from last time
    setUnsaved: (value: boolean) => Promise<void> // IPC: editor:unsaved (quit and update wait for it)
  }
  app: {
    getLaunchAtStartup: () => Promise<boolean> // IPC: app:getLaunchAtStartup
    setLaunchAtStartup: (on: boolean) => Promise<boolean> // IPC: app:setLaunchAtStartup → the real new value
    version: () => Promise<string> // IPC: app:version
    openAhkWebsite: () => Promise<void> // IPC: app:openAhkWebsite (https://www.autohotkey.com)
    chooseAhkFolder: () => Promise<void> // IPC: ahk:chooseFolder (folder picker)
    resetAhkFolder: () => Promise<void> // IPC: ahk:resetFolder (only the usual places)
  }
  claude: {
    isAllowed: () => Promise<boolean> // IPC: claude:isAllowed
    allow: (on: boolean) => Promise<void> // IPC: claude:allow (the switch in Settings)
    add: () => Promise<boolean> // IPC: claude:add (opens Claude's Install window; false = Claude not found, file shown in File Explorer)
    onChange: (fn: (change: ClaudeChange) => void) => () => void // event: claude:changed; returns unsubscribe
  }
  update: {
    state: () => Promise<UpdateState> // IPC: update:state
    download: () => Promise<void> // IPC: update:download (then it restarts by itself)
    onChange: (fn: (state: UpdateState) => void) => () => void // event: update:changed; returns unsubscribe
  }
  runner: {
    state: () => Promise<RunnerState> // IPC: runner:state
    start: (id: string) => Promise<RunnerState> // IPC: runner:start
    stop: (id: string) => Promise<RunnerState> // IPC: runner:stop
    restart: (id: string) => Promise<RunnerState> // IPC: runner:restart (stop, then start with the new code)
    onChange: (fn: (state: RunnerState) => void) => () => void // event: runner:changed. Returns "unsubscribe"
  }
}

/** Auto-update progress (installed app only). */
export interface UpdateState {
  status: 'idle' | 'available' | 'downloading' | 'ready' | 'error'
  version?: string // the new version
  percent?: number // while downloading
  waiting?: boolean // ready, but waiting for unsaved code
  message?: string // when status = error
}

/** Files picked for "Add existing scripts", sorted before copying. */
export interface ImportCheck {
  ok: { path: string; name: string }[] // can be copied as they are
  clashes: { path: string; name: string }[] // a script with that name already exists
  invalid: { name: string; reason: string }[] // won't be copied
}

export interface ImportResult {
  imported: string[] // new script ids
  renamed: { from: string; to: string }[] // clashes copied under a new name
  skipped: string[] // "name (reason)"
}
