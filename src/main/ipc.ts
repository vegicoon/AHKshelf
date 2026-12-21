import { BrowserWindow, ipcMain, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { getRunnerState, onRunnerChange, restartScript, runnerChanged, startScript, stopScript } from './runner'
import { createScript, getScriptsFolder, listScripts, readScript, saveScript } from './scripts'
import { setVersionOverride } from './settings'

// Every IPC channel lives here. Name them "area:action".
export function registerIpc(): void {
  ipcMain.handle('scripts:list', () => listScripts())
  ipcMain.handle('scripts:read', (_e, id: string) => readScript(id))
  ipcMain.handle('scripts:save', async (_e, id: string, code: string) => {
    await saveScript(id, code)
    runnerChanged() // a running script may now be "edited"
  })
  ipcMain.handle('scripts:create', (_e, name: string) => createScript(name))

  ipcMain.handle('scripts:openFolder', async () => {
    const folder = getScriptsFolder()
    await mkdir(folder, { recursive: true })
    await shell.openPath(folder)
  })

  ipcMain.handle('scripts:setVersion', (_e, id: string, version: 'v1' | 'v2' | null) =>
    setVersionOverride(id, version)
  )

  ipcMain.handle('runner:state', () => getRunnerState())
  ipcMain.handle('runner:start', (_e, id: string) => startScript(id))
  ipcMain.handle('runner:stop', (_e, id: string) => stopScript(id))
  ipcMain.handle('runner:restart', (_e, id: string) => restartScript(id))

  // Push runner changes (start, stop, script exited or crashed) to every window
  onRunnerChange(() => {
    const state = getRunnerState()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('runner:changed', state)
  })
}
