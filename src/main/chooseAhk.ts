import { dialog, type BrowserWindow, type OpenDialogOptions } from 'electron'
import { findIn, useAhkFolder } from './ahkExes'
import { loadSettings, saveAhkFolder } from './settings'

// The user can point to their own AutoHotkey folder in Settings (e.g. an unzipped copy).

/** At app start, before any script starts. */
export async function loadAhkFolder(): Promise<void> {
  const folder = (await loadSettings()).ahkFolder
  useAhkFolder(typeof folder === 'string' ? folder : null)
}

/** Let the user pick the folder. Throws a plain message if AutoHotkey isn't in it. */
export async function chooseAhkFolder(win: BrowserWindow | null): Promise<void> {
  const options: OpenDialogOptions = {
    title: 'Choose the folder AutoHotkey is in',
    buttonLabel: 'Choose',
    properties: ['openDirectory']
  }
  const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  const folder = r.filePaths[0]
  if (r.canceled || !folder) return
  const { v1, v2 } = findIn([folder])
  if (!v1 && !v2) {
    throw new Error("AutoHotkey isn't in that folder, so nothing was changed. Choose the folder with AutoHotkey64.exe (v2) or AutoHotkeyU64.exe (v1) in it.")
  }
  await saveAhkFolder(folder)
  useAhkFolder(folder)
}

/** Forget the folder and only look in the usual places. */
export async function resetAhkFolder(): Promise<void> {
  await saveAhkFolder(null)
  useAhkFolder(null)
}
