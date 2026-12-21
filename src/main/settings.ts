import { app } from 'electron'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Settings } from '../shared/types'

// settings.json lives in Electron's userData folder (%APPDATA%\ahk-canvas).
// AHK_CANVAS_SETTINGS env var overrides the file path (for testing).
function settingsPath(): string {
  return process.env['AHK_CANVAS_SETTINGS'] || join(app.getPath('userData'), 'settings.json')
}

const DEFAULTS: Settings = { scripts: {} }

export async function loadSettings(): Promise<Settings> {
  try {
    const data = JSON.parse(await readFile(settingsPath(), 'utf8')) as Partial<Settings>
    return { ...DEFAULTS, ...data, scripts: data.scripts ?? {} }
  } catch {
    return structuredClone(DEFAULTS) // no file yet, or unreadable
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  const path = settingsPath()
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, JSON.stringify(settings, null, 2), 'utf8')
}

/** Pick v1/v2 for a script, or null to go back to auto-detect. */
export async function setVersionOverride(id: string, version: 'v1' | 'v2' | null): Promise<void> {
  const settings = await loadSettings()
  const entry = { ...settings.scripts[id] }
  if (version) entry.versionOverride = version
  else delete entry.versionOverride
  if (Object.keys(entry).length) settings.scripts[id] = entry
  else delete settings.scripts[id]
  await saveSettings(settings)
}
