import { app } from 'electron'
import { mkdir, readFile, rename } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { ScriptSettings, Settings } from '../shared/types'
import { writeFileSafely } from './textFiles'

// settings.json lives in Electron's userData folder (%APPDATA%\ahk-shelf).
// AHK_SHELF_SETTINGS env var overrides the file path (for testing).
function settingsPath(): string {
  return process.env['AHK_SHELF_SETTINGS'] || join(app.getPath('userData'), 'settings.json')
}

const DEFAULTS: Settings = { scripts: {} }

function parse(json: string): Settings {
  const data = JSON.parse(json) as Partial<Settings> | null
  return { ...DEFAULTS, ...data, scripts: { ...data?.scripts } }
}

/** For reading only. Falls back to defaults if there's no file yet or it can't be read. */
export async function loadSettings(): Promise<Settings> {
  try {
    return parse(await readFile(settingsPath(), 'utf8'))
  } catch {
    return structuredClone(DEFAULTS)
  }
}

/** For changing. Stricter than loadSettings: a file we can't read must not be replaced by empty settings. */
async function loadForChange(path: string): Promise<Settings> {
  let json: string
  try {
    json = await readFile(path, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(DEFAULTS) // no file yet
    throw e // e.g. locked by another program: try again later, change nothing
  }
  try {
    return parse(json)
  } catch {
    await rename(path, `${path}.broken`) // damaged: keep a copy, then start fresh
    return structuredClone(DEFAULTS)
  }
}

// Changes wait in line: each one loads, changes and saves before the next one starts.
// Otherwise two quick changes both start from the same old file and one gets lost.
let lastChange: Promise<unknown> = Promise.resolve()

function changeSettings(change: (settings: Settings) => void): Promise<void> {
  const result = lastChange.then(async () => {
    const path = settingsPath()
    await mkdir(dirname(path), { recursive: true })
    const settings = await loadForChange(path)
    change(settings)
    await writeFileSafely(path, JSON.stringify(settings, null, 2))
  })
  lastChange = result.catch(() => undefined) // one failure doesn't block the next change
  return result
}

/** Change one script's settings. Empty entries are removed to keep the file tidy. */
function updateScriptSettings(id: string, change: (entry: ScriptSettings) => void): Promise<void> {
  return changeSettings((settings) => {
    const entry: ScriptSettings = { ...settings.scripts[id] }
    change(entry)
    if (Object.keys(entry).length) settings.scripts[id] = entry
    else delete settings.scripts[id]
  })
}

/** Pick v1/v2 for a script, or null to go back to auto-detect. */
export function setVersionOverride(id: string, version: 'v1' | 'v2' | null): Promise<void> {
  return updateScriptSettings(id, (e) => {
    if (version) e.versionOverride = version
    else delete e.versionOverride
  })
}

/** Turn "Run at startup" on/off for a script. */
export function setRunAtStartup(id: string, on: boolean): Promise<void> {
  return updateScriptSettings(id, (e) => {
    if (on) e.runAtStartup = true
    else delete e.runAtStartup
  })
}

/** Turn the Claude connector on/off. */
export function setClaudeAllowed(on: boolean): Promise<void> {
  return changeSettings((settings) => {
    if (on) settings.claude = true
    else delete settings.claude
  })
}

/** Remember the AutoHotkey folder the user picked, or null for only the usual places. */
export function saveAhkFolder(folder: string | null): Promise<void> {
  return changeSettings((settings) => {
    if (folder) settings.ahkFolder = folder
    else delete settings.ahkFolder
  })
}

/** Forget everything about a script (used when it's deleted). */
export async function removeScriptSettings(id: string): Promise<void> {
  await changeSettings((settings) => {
    delete settings.scripts[id]
  })
}
