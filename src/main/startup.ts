import { app } from 'electron'
import { dirname, join } from 'node:path'
import { startScript } from './runner'
import { listScripts } from './scripts'

// "Launch AHK Shelf at Windows startup" uses Windows' own login list
// (Electron's setLoginItemSettings). Windows is the source of truth, so the
// setting isn't copied into settings.json.

/** Flag added when Windows launches us at login. */
export const HIDDEN_FLAG = '--hidden'

// In dev (not packaged) Windows must run electron.exe WITH our project folder.
function loginItemOptions() {
  const args = app.isPackaged ? [HIDDEN_FLAG] : [app.getAppPath(), HIDDEN_FLAG]
  return { path: process.execPath, args }
}

export function getLaunchAtStartup(): boolean {
  return app.getLoginItemSettings(loginItemOptions()).openAtLogin
}

export function setLaunchAtStartup(on: boolean): boolean {
  app.setLoginItemSettings({ ...loginItemOptions(), openAtLogin: on })
  return getLaunchAtStartup()
}

/**
 * The app was called "AHK Canvas" up to 0.1.1, so Windows' login list may still have an entry
 * under the old name pointing at the old exe, which the update removed. If so, replace it
 * with a new one (keeps the setting on).
 */
export function moveOldStartupEntry(): void {
  if (!app.isPackaged) return
  const old = { path: join(dirname(process.execPath), 'AHK Canvas.exe'), args: [HIDDEN_FLAG] }
  const entries = app.getLoginItemSettings(old).launchItems // only entries that open the old exe
  if (!entries.length) return
  // Remove first: the old and new entry can share a name
  for (const e of entries) app.setLoginItemSettings({ ...old, name: e.name, openAtLogin: false })
  app.setLoginItemSettings({ ...loginItemOptions(), openAtLogin: true, enabled: entries.some((e) => e.enabled) })
}

/** True when this launch came from Windows startup (so start quietly). */
export function launchedAtLogin(): boolean {
  return process.argv.includes(HIDDEN_FLAG)
}

/** Start every script that has "Run at startup" on. Called once when the app opens. */
export async function startStartupScripts(): Promise<void> {
  const { scripts } = await listScripts()
  for (const s of scripts.filter((s) => s.runAtStartup)) {
    await startScript(s.id) // problems (e.g. v1 not installed) show on the card
  }
}
