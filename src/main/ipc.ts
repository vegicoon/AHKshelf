import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { mkdir } from 'node:fs/promises'
import { forgetError, getRunnerState, onRunnerChange, restartScript, runnerChanged, startScript, stopScript } from './runner'
import { createScript, getScriptsFolder, listScripts, readScript, saveScript, scriptPath } from './scripts'
import { removeScriptSettings, setRunAtStartup, setVersionOverride } from './settings'
import { getLaunchAtStartup, setLaunchAtStartup } from './startup'
import { allowClaude, isClaudeAllowed } from './claude'
import { chooseAhkFolder, resetAhkFolder } from './chooseAhk'
import { lookForAhk } from './ahkExes'
import { addToClaude } from './addToClaude'
import { checkV2Code } from './checkV2'
import { checkImport, importScripts } from './importScripts'
import { downloadUpdate, getUpdateState } from './updater'
import { setUnsaved } from './unsaved'
import { listDrafts, readDraft, removeDraft, saveDraft } from './drafts'
import { applyUpgrade, previewUpgrade } from './upgrade'
import type { Draft } from '../shared/types'

// Every IPC channel lives here. Name them "area:action".
export function registerIpc(): void {
  ipcMain.handle('scripts:list', () => listScripts())
  ipcMain.handle('scripts:read', (_e, id: string) => readScript(id))
  ipcMain.handle('scripts:save', async (_e, id: string, code: string, expected: string | null) => {
    const saved = await saveScript(id, code, expected)
    runnerChanged() // a running script may now be "edited"
    return saved
  })
  ipcMain.handle('scripts:create', (_e, name: string, version: 'v1' | 'v2') =>
    createScript(name, version === 'v1' ? 'v1' : 'v2')
  )

  // Delete = stop it if running, move the file to the Recycle Bin (so it can be restored),
  // and forget its settings (v1/v2 pick, Run at startup).
  ipcMain.handle('scripts:delete', async (_e, id: string) => {
    const path = scriptPath(id) // also checks the id is a plain "name.ahk"
    if ((await stopScript(id)).running.includes(id)) throw new Error("It's still running and couldn't be stopped.")
    await shell.trashItem(path)
    await removeScriptSettings(id)
    await removeDraft(id)
    forgetError(id)
    runnerChanged()
  })

  ipcMain.handle('scripts:pickToImport', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Add existing scripts',
      buttonLabel: 'Add',
      filters: [{ name: 'AutoHotkey scripts', extensions: ['ahk'] }],
      properties: ['openFile', 'multiSelections']
    }
    const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.handle('scripts:checkImport', (_e, paths: string[]) => checkImport(paths.map(String)))
  ipcMain.handle('scripts:import', async (_e, paths: string[], onClash: 'rename' | 'skip') => {
    const result = await importScripts(paths.map(String), onClash === 'rename' ? 'rename' : 'skip')
    runnerChanged()
    return result
  })

  ipcMain.handle('scripts:openFolder', async () => {
    const folder = getScriptsFolder()
    await mkdir(folder, { recursive: true })
    const problem = await shell.openPath(folder) // "" = it worked
    if (problem) throw new Error(problem)
  })

  ipcMain.handle('scripts:setVersion', (_e, id: string, version: 'v1' | 'v2' | null) =>
    setVersionOverride(id, version)
  )

  ipcMain.handle('scripts:setRunAtStartup', (_e, id: string, on: boolean) => setRunAtStartup(id, on))

  ipcMain.handle('upgrade:preview', (_e, id: string) => previewUpgrade(id))
  ipcMain.handle('upgrade:check', (_e, code: string) => checkV2Code(String(code), getScriptsFolder()))
  ipcMain.handle('upgrade:apply', async (_e, id: string, code: string, before: string) => {
    const backup = await applyUpgrade(id, code, before)
    runnerChanged() // a running script may now be "edited"
    return backup
  })

  ipcMain.handle('app:getLaunchAtStartup', () => getLaunchAtStartup())
  ipcMain.handle('app:setLaunchAtStartup', (_e, on: boolean) => setLaunchAtStartup(on))
  ipcMain.handle('app:version', () => app.getVersion())
  // Fixed address only: the page can't ask us to open anything else
  ipcMain.handle('app:openAhkWebsite', () => shell.openExternal('https://www.autohotkey.com'))

  ipcMain.handle('ahk:chooseFolder', async (e) => {
    await chooseAhkFolder(BrowserWindow.fromWebContents(e.sender))
    runnerChanged()
  })
  ipcMain.handle('ahk:resetFolder', async () => {
    await resetAhkFolder()
    runnerChanged()
  })

  ipcMain.handle('claude:isAllowed', () => isClaudeAllowed())
  ipcMain.handle('claude:allow', (_e, on: boolean) => allowClaude(on === true))
  ipcMain.handle('claude:add', () => addToClaude())

  ipcMain.handle('update:state', () => getUpdateState())
  ipcMain.handle('update:download', () => downloadUpdate())

  ipcMain.handle('drafts:save', (_e, id: string, draft: Draft) =>
    saveDraft(id, { code: String(draft.code), base: String(draft.base) })
  )
  ipcMain.handle('drafts:read', (_e, id: string) => readDraft(id))
  ipcMain.handle('drafts:remove', (_e, id: string) => removeDraft(id))
  ipcMain.handle('drafts:list', () => listDrafts())

  ipcMain.handle('editor:unsaved', (_e, value: boolean) => setUnsaved(value === true))

  ipcMain.handle('runner:state', () => {
    lookForAhk() // the page asks this when it opens, on Refresh and when you come back to the window
    return getRunnerState()
  })
  ipcMain.handle('runner:start', (_e, id: string) => startScript(id))
  ipcMain.handle('runner:stop', (_e, id: string) => stopScript(id))
  ipcMain.handle('runner:restart', (_e, id: string) => restartScript(id))

  // Push runner changes (start, stop, script exited or crashed) to every window
  onRunnerChange(() => {
    const state = getRunnerState()
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('runner:changed', state)
  })
}
