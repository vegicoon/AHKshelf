import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api, ClaudeChange, RunnerState, UpdateState } from '../shared/types'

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
    save: (id, code, expected) => ipcRenderer.invoke('scripts:save', id, code, expected),
    create: (name, version) => ipcRenderer.invoke('scripts:create', name, version),
    openFolder: () => ipcRenderer.invoke('scripts:openFolder'),
    pickToImport: () => ipcRenderer.invoke('scripts:pickToImport'),
    checkImport: (paths) => ipcRenderer.invoke('scripts:checkImport', paths),
    import: (paths, onClash) => ipcRenderer.invoke('scripts:import', paths, onClash),
    pathForFile: (file) => webUtils.getPathForFile(file),
    delete: (id) => ipcRenderer.invoke('scripts:delete', id),
    setVersion: (id, version) => ipcRenderer.invoke('scripts:setVersion', id, version),
    setRunAtStartup: (id, on) => ipcRenderer.invoke('scripts:setRunAtStartup', id, on),
    previewUpgrade: (id) => ipcRenderer.invoke('upgrade:preview', id),
    applyUpgrade: (id, code, before) => ipcRenderer.invoke('upgrade:apply', id, code, before),
    checkV2: (code) => ipcRenderer.invoke('upgrade:check', code),
    saveDraft: (id, draft) => ipcRenderer.invoke('drafts:save', id, draft),
    readDraft: (id) => ipcRenderer.invoke('drafts:read', id),
    removeDraft: (id) => ipcRenderer.invoke('drafts:remove', id),
    listDrafts: () => ipcRenderer.invoke('drafts:list'),
    setUnsaved: (value) => ipcRenderer.invoke('editor:unsaved', value)
  },
  app: {
    getLaunchAtStartup: () => ipcRenderer.invoke('app:getLaunchAtStartup'),
    setLaunchAtStartup: (on) => ipcRenderer.invoke('app:setLaunchAtStartup', on),
    version: () => ipcRenderer.invoke('app:version'),
    openAhkWebsite: () => ipcRenderer.invoke('app:openAhkWebsite'),
    chooseAhkFolder: () => ipcRenderer.invoke('ahk:chooseFolder'),
    resetAhkFolder: () => ipcRenderer.invoke('ahk:resetFolder')
  },
  claude: {
    isAllowed: () => ipcRenderer.invoke('claude:isAllowed'),
    allow: (on) => ipcRenderer.invoke('claude:allow', on),
    add: () => ipcRenderer.invoke('claude:add'),
    onChange: (fn) => {
      const listener = (_e: Electron.IpcRendererEvent, change: ClaudeChange) => fn(change)
      ipcRenderer.on('claude:changed', listener)
      return () => ipcRenderer.removeListener('claude:changed', listener)
    }
  },
  update: {
    state: () => ipcRenderer.invoke('update:state'),
    download: () => ipcRenderer.invoke('update:download'),
    onChange: (fn) => {
      const listener = (_e: Electron.IpcRendererEvent, state: UpdateState) => fn(state)
      ipcRenderer.on('update:changed', listener)
      return () => ipcRenderer.removeListener('update:changed', listener)
    }
  },
  runner: {
    state: () => ipcRenderer.invoke('runner:state'),
    start: (id) => ipcRenderer.invoke('runner:start', id),
    stop: (id) => ipcRenderer.invoke('runner:stop', id),
    restart: (id) => ipcRenderer.invoke('runner:restart', id),
    onChange: (fn) => {
      const listener = (_e: Electron.IpcRendererEvent, state: RunnerState) => fn(state)
      ipcRenderer.on('runner:changed', listener)
      return () => ipcRenderer.removeListener('runner:changed', listener)
    }
  }
}

contextBridge.exposeInMainWorld('api', api)
