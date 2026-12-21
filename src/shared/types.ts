// Types used by both main/preload and the React UI.

export type AhkVersion = 'v1' | 'v2' | 'unknown'

/** One .ahk file in the scripts folder. The file name is its ID. */
export interface Script {
  id: string // file name, e.g. "CaseCycler.ahk"
  name: string // file name without ".ahk"
  path: string // full path on disk
  sizeBytes: number
  modifiedAt: string // ISO date
  description: string // first comment line, or "" if none
  version: AhkVersion // detected from the code (see detectVersion.ts)
}

export interface ScriptList {
  folder: string // the scripts folder being read
  scripts: Script[]
}

/** Where the AutoHotkey exes are. null = not installed. */
export interface AhkExes {
  v1: string | null
  v2: string | null
}

/** What's running right now. */
export interface RunnerState {
  running: string[] // script IDs that are on
  edited: string[] // running scripts whose file changed since they started (restart to apply)
  errors: Record<string, string> // script ID → last error message
  exes: AhkExes
}

export interface Api {
  versions: {
    electron: string
    node: string
  }
  scripts: {
    list: () => Promise<ScriptList> // IPC: scripts:list
    read: (id: string) => Promise<string> // IPC: scripts:read → the file's code
    save: (id: string, code: string) => Promise<void> // IPC: scripts:save
    create: (name: string) => Promise<string> // IPC: scripts:create → new script's id
    openFolder: () => Promise<void> // IPC: scripts:openFolder
  }
  runner: {
    state: () => Promise<RunnerState> // IPC: runner:state
    start: (id: string) => Promise<RunnerState> // IPC: runner:start
    stop: (id: string) => Promise<RunnerState> // IPC: runner:stop
    restart: (id: string) => Promise<RunnerState> // IPC: runner:restart (stop, then start with the new code)
    onChange: (fn: (state: RunnerState) => void) => () => void // event: runner:changed. Returns "unsubscribe"
  }
}
