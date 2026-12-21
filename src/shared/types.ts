// Types used by both main/preload and the React UI.

/** One .ahk file in the scripts folder. The file name is its ID. */
export interface Script {
  id: string // file name, e.g. "CaseCycler.ahk"
  name: string // file name without ".ahk"
  path: string // full path on disk
  sizeBytes: number
  modifiedAt: string // ISO date
  description: string // first comment line, or "" if none
}

export interface ScriptList {
  folder: string // the scripts folder being read
  scripts: Script[]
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
}
