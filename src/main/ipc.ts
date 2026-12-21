import { ipcMain, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { getScriptsFolder, listScripts } from './scripts'

// Every IPC channel lives here. Name them "area:action".
export function registerIpc(): void {
  ipcMain.handle('scripts:list', () => listScripts())

  ipcMain.handle('scripts:openFolder', async () => {
    const folder = getScriptsFolder()
    await mkdir(folder, { recursive: true })
    await shell.openPath(folder)
  })
}
