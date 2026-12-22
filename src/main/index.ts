import { app, BrowserWindow, dialog, Menu } from 'electron'
import { join } from 'node:path'
import icon from '../../resources/icon.png?asset'
import { loadAhkFolder } from './chooseAhk'
import { registerIpc } from './ipc'
import { startClaude } from './claude'
import { startUpdateCheck } from './updater'
import { runnerChanged, stopAll } from './runner'
import { launchedAtLogin, startStartupScripts } from './startup'
import { createTray, tellHiddenToTray } from './tray'
import { hasUnsaved, setUnsaved } from './unsaved'
import { dropDrafts } from './drafts'
import { loadWindowState, rememberWindow } from './windowState'

let win: BrowserWindow | null = null
let quitting = false // true once the user really chose Quit

// Testing: AHK_SHELF_PROFILE gives a separate profile folder, so a test copy can run
// next to your normal AHK Shelf (the one-copy rule is per profile).
if (process.env['AHK_SHELF_PROFILE']) app.setPath('userData', process.env['AHK_SHELF_PROFILE'])

// Only one AHK Shelf at a time. Opening it again just shows the first one.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  app.whenReady().then(start)
}

function showWindow(): void {
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

function quit(): void {
  quitting = true
  app.quit()
}

/** Unsaved code in the editor? Ask first. True = go ahead and quit. */
function okToQuit(): boolean {
  if (!hasUnsaved()) return true
  showWindow()
  const choice = dialog.showMessageBoxSync({
    type: 'warning',
    title: 'AHK Shelf',
    message: 'You have unsaved changes.',
    detail: 'If you quit now, they are lost.',
    buttons: ['Go back', 'Quit without saving'],
    defaultId: 0,
    cancelId: 0
  })
  return choice === 1
}

function createWindow(): BrowserWindow {
  Menu.setApplicationMenu(null) // no File / Edit / View / Window bar
  const last = loadWindowState()
  const w = new BrowserWindow({
    width: 1100,
    height: 750,
    title: 'AHK Shelf',
    icon,
    show: false, // shown below once ready (or not at all if Windows started us)
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true, // keep on: UI can't touch Node directly
      nodeIntegration: false,
      sandbox: true // the page and preload get no Node access; everything goes through IPC
    }
  })

  if (last) w.setBounds({ x: last.x, y: last.y, width: last.width, height: last.height })
  // Maximizing also shows a window, so wait until it's really shown (it may start in the tray)
  if (last?.maximized) w.once('show', () => w.maximize())
  rememberWindow(w, last)

  // Started by Windows at login → stay in the tray. Opened by hand → show the window.
  w.once('ready-to-show', () => {
    if (!launchedAtLogin()) w.show()
  })

  // Closing the window hides it to the tray; scripts keep running. Quit is in the tray menu.
  w.on('close', (e) => {
    if (quitting) return
    e.preventDefault()
    w.hide()
    tellHiddenToTray(w)
  })

  // The page's own process crashed: load it again instead of leaving a blank window.
  // At most once per 10 seconds, so a page that keeps crashing can't loop.
  let lastCrash = 0
  w.webContents.on('render-process-gone', (_e, details) => {
    if (quitting || details.reason === 'clean-exit') return
    setUnsaved(false) // the editor is gone; its code was kept as a draft
    const again = Date.now() - lastCrash > 10_000
    lastCrash = Date.now()
    if (again) setTimeout(() => w.reload(), 500)
  })

  // In dev, load the Vite server (hot reload). In a build, load the built file.
  if (process.env['ELECTRON_RENDERER_URL']) {
    w.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    w.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return w
}

async function start(): Promise<void> {
  await loadAhkFolder() // before any script starts
  registerIpc()
  win = createWindow()
  createTray(showWindow, quit)
  startStartupScripts().catch((e) => console.error('Startup scripts:', e)) // scripts with "Run at startup" on
  startClaude((change) => {
    runnerChanged() // the tray menu lists scripts; a running one may now be "edited"
    win?.webContents.send('claude:changed', change)
  }).catch((e) => console.error('Claude connector:', e))
  startUpdateCheck() // installed app only
}

// Any quit (tray menu, update) stops every script we started: no orphaned AHK processes.
// At Windows shutdown this doesn't run, but then Windows closes the scripts itself,
// and unsaved code is kept as a draft (drafts.ts).
app.on('before-quit', (e) => {
  if (!okToQuit()) {
    e.preventDefault()
    quitting = false
    return
  }
  quitting = true
  stopAll()
  if (hasUnsaved()) {
    // "Quit without saving": remove the kept copy of the unsaved code first, then really quit
    e.preventDefault()
    setUnsaved(false)
    dropDrafts()
      .catch(() => undefined)
      .finally(() => app.quit())
  }
})
