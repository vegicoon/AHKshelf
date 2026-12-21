import { app } from 'electron'
import { startScript } from './runner'
import { listScripts } from './scripts'

// "Launch AHK Canvas at Windows startup" uses Windows' own login list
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
