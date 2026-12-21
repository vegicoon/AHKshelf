import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { registerIpc } from './ipc'
import { stopAll } from './runner'
import { launchedAtLogin, startStartupScripts } from './startup'

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    title: 'AHK Canvas',
    show: false, // shown below once ready (or minimized if Windows started us)
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true, // keep on: UI can't touch Node directly
      nodeIntegration: false,
      sandbox: false
    }
  })

  win.once('ready-to-show', () => {
    // Started by Windows at login → stay out of the way (step 7 moves this to the tray)
    if (launchedAtLogin()) {
      win.showInactive()
      win.minimize()
    }
    else win.show()
  })

  // In dev, load the Vite server (hot reload). In a build, load the built file.
  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  registerIpc()
  createWindow()
  startStartupScripts() // scripts with "Run at startup" on
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quitting the app stops every script it started (decision: no orphaned AHK processes).
app.on('before-quit', () => stopAll())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
