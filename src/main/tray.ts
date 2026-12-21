import { Menu, Tray, nativeImage, type BrowserWindow } from 'electron'
import icon from '../../resources/icon.png?asset'
import { getRunnerState, onRunnerChange, startScript, stopScript } from './runner'
import { listScripts } from './scripts'

// The icon by the clock. Left-click opens the window; right-click shows the menu:
// Open, each script with a tick (click to start/stop), Quit.

let tray: Tray | null = null

export function createTray(showWindow: () => void, quit: () => void): Tray {
  const image = nativeImage.createFromPath(icon).resize({ width: 16, height: 16 })
  tray = new Tray(image)
  tray.setToolTip('AHK Shelf')
  tray.on('click', showWindow)

  let latest = 0
  const rebuild = async () => {
    if (!tray) return
    const mine = ++latest
    const { scripts } = await listScripts().catch(() => ({ scripts: [] }))
    if (mine !== latest) return // a newer rebuild is on its way; don't replace it with old news
    const { running, missing } = getRunnerState()

    const scriptItems = scripts.length
      ? scripts.map((s) => ({
          label: `${s.name}  (${s.version === 'unknown' ? '?' : s.version})`,
          type: 'checkbox' as const,
          checked: running.includes(s.id),
          click: async () => {
            if (running.includes(s.id)) await stopScript(s.id)
            else await startScript(s.id)
          }
        }))
      : [{ label: 'No scripts yet', enabled: false }]

    // Still running, but the file was renamed or moved: there's no script left to list, only something to stop
    const missingItems = missing.map((id) => ({ label: `Stop ${id} (file moved)`, click: () => void stopScript(id) }))

    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open AHK Shelf', click: showWindow },
        { type: 'separator' },
        { label: 'Scripts', enabled: false },
        ...scriptItems,
        ...missingItems,
        { type: 'separator' },
        { label: 'Quit (stops all scripts)', click: quit }
      ])
    )
    tray.setToolTip(`AHK Shelf · ${running.length} script${running.length === 1 ? '' : 's'} running`)
  }

  onRunnerChange(rebuild)
  tray.on('right-click', rebuild) // refresh the list (scripts may have been added)
  rebuild()
  return tray
}

/** One-time "still running" bubble the first time the window is closed to the tray. */
let toldUser = false
export function tellHiddenToTray(_win: BrowserWindow): void {
  if (toldUser || !tray) return
  toldUser = true
  tray.displayBalloon({
    title: 'AHK Shelf is still running',
    content: 'Your scripts keep running. Click the tray icon to open it again, or right-click to quit.',
    iconType: 'info'
  })
}
