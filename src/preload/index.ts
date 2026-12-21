import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

// The only door between the React UI and Electron.
// New IPC methods get added here (and in src/main/ipc.ts + src/shared/types.ts).
const api: Api = {
  versions: {
    electron: process.versions.electron,
    node: process.versions.node
  },
  scripts: {
    list: () => ipcRenderer.invoke('scripts:list'),
    read: (id) => ipcRenderer.invoke('scripts:read', id),
    save: (id, code) => ipcRenderer.invoke('scripts:save', id, code),
    create: (name) => ipcRenderer.invoke('scripts:create', name),
    openFolder: () => ipcRenderer.invoke('scripts:openFolder')
  }
}

contextBridge.exposeInMainWorld('api', api)
