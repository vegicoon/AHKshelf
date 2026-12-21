import { app, BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateState } from '../shared/types'

// Auto-update from GitHub Releases (vegicoon/ahkCanvas, see electron-builder.yml "publish").
// Checks once at start (installed app only). Nothing downloads until the user clicks
// "Download and restart" in the notifications. Publishing a release is done by hand (see PROJECT_GUIDE.md).

let state: UpdateState = { status: 'idle' }

function setState(next: UpdateState): void {
  state = next
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('update:changed', state)
}

export function getUpdateState(): UpdateState {
  return state
}

export function startUpdateCheck(): void {
  if (!app.isPackaged) return // dev copy: nothing to update
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false

  autoUpdater.on('update-available', (info) => setState({ status: 'available', version: info.version }))
  autoUpdater.on('download-progress', (p) =>
    setState({ status: 'downloading', version: state.version, percent: Math.round(p.percent) })
  )
  autoUpdater.on('update-downloaded', (info) => {
    setState({ status: 'ready', version: info.version })
    // isSilent: no installer window; isForceRunAfter: open AHK Canvas again afterwards.
    // Quitting stops all scripts (before-quit); "Run at startup" scripts start again on reopen.
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 1500)
  })
  autoUpdater.on('error', (e) => {
    // A failed check (offline, no releases yet) stays quiet; a failed download is shown.
    if (state.status === 'downloading') setState({ status: 'error', version: state.version, message: e.message })
  })

  // Wait a bit so startup isn't slowed down
  setTimeout(() => autoUpdater.checkForUpdates().catch(() => undefined), 5000)
}

export async function downloadUpdate(): Promise<void> {
  if (state.status !== 'available' && state.status !== 'error') return
  setState({ status: 'downloading', version: state.version, percent: 0 })
  await autoUpdater.downloadUpdate()
}
