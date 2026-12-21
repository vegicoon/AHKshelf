import { ipcMain, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { createScript, getScriptsFolder, listScripts, readScript, saveScript } from './scripts'

// Every IPC channel lives here. Name them "area:action".
export function registerIpc(): void {
  ipcMain.handle('scripts:list', () => listScripts())
  ipcMain.handle('scripts:read', (_e, id: string) => readScript(id))
  ipcMain.handle('scripts:save', (_e, id: string, code: string) => saveScript(id, code))
  ipcMain.handle('scripts:create', (_e, name: string) => createScript(name))

  ipcMain.handle('scripts:openFolder', async () => {
    const folder = getScriptsFolder()
    await mkdir(folder, { recursive: true })
    await shell.openPath(folder)
  })
}
