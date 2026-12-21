import { app } from 'electron'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AhkVersion, Script, ScriptList, Settings } from '../shared/types'
import { detectVersion } from './detectVersion'
import { loadSettings } from './settings'

/**
 * Scripts live in a "scripts" folder inside the app's own folder.
 * - Dev (npm run dev): <project>\scripts
 * - Packaged app: next to AHK Canvas.exe (the app's own files are read-only)
 * AHK_CANVAS_SCRIPTS env var overrides it (handy for testing with sample scripts).
 */
export function getScriptsFolder(): string {
  if (process.env['AHK_CANVAS_SCRIPTS']) return process.env['AHK_CANVAS_SCRIPTS']
  const appFolder = app.isPackaged ? dirname(app.getPath('exe')) : app.getAppPath()
  return join(appFolder, 'scripts')
}

/** New scripts start with this. */
const NEW_SCRIPT_TEMPLATE = `; Describe what this script does here
#Requires AutoHotkey v2.0

`

/** Find the first comment line (";" style) to use as a short description. */
function firstComment(code: string): string {
  for (const raw of code.split(/\r?\n/).slice(0, 30)) {
    const line = raw.trim()
    if (line.startsWith(';')) {
      const text = line.replace(/^;+/, '').trim()
      if (text) return text.slice(0, 140)
    }
  }
  return ''
}

/**
 * Turn a script ID (its file name) into a full path.
 * Refuses anything that isn't a plain "name.ahk" so the UI can't reach other folders.
 */
export function scriptPath(id: string): string {
  if (!/^[^\\/:*?"<>|]+\.ahk$/i.test(id) || id.startsWith('.')) {
    throw new Error(`Not a valid script name: ${id}`)
  }
  return join(getScriptsFolder(), id)
}

/** List every .ahk file in the scripts folder (creates the folder if missing). */
export async function listScripts(): Promise<ScriptList> {
  const folder = getScriptsFolder()
  await mkdir(folder, { recursive: true })

  const settings = await loadSettings()
  const entries = await readdir(folder, { withFileTypes: true })
  const files = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.ahk'))

  const scripts: Script[] = await Promise.all(
    files.map(async (f) => {
      const path = join(folder, f.name)
      const [info, code] = await Promise.all([stat(path), readFile(path, 'utf8')])
      return {
        id: f.name,
        name: f.name.replace(/\.ahk$/i, ''),
        path,
        sizeBytes: info.size,
        modifiedAt: info.mtime.toISOString(),
        description: firstComment(code),
        ...versionInfo(f.name, code, settings)
      }
    })
  )

  scripts.sort((a, b) => a.name.localeCompare(b.name))
  return { folder, scripts }
}

/** The version to run with: the user's pick wins over detection. */
function versionInfo(id: string, code: string, settings: Settings) {
  const detectedVersion = detectVersion(code)
  const versionOverride = settings.scripts[id]?.versionOverride
  return { detectedVersion, versionOverride, version: (versionOverride ?? detectedVersion) as AhkVersion }
}

/** Version to run a script with (reads its code + settings fresh). */
export async function runVersion(id: string): Promise<AhkVersion> {
  return versionInfo(id, await readScript(id), await loadSettings()).version
}

/** Read one script's code. */
export async function readScript(id: string): Promise<string> {
  return readFile(scriptPath(id), 'utf8')
}

/** Save code back to the script's file. Only saves files that already exist. */
export async function saveScript(id: string, code: string): Promise<void> {
  const path = scriptPath(id)
  await stat(path) // throws if the file is gone
  await writeFile(path, code, 'utf8')
}

/** Make a new script file. Returns its ID. Fails if the name is taken. */
export async function createScript(name: string): Promise<string> {
  const clean = name.trim().replace(/\.ahk$/i, '')
  if (!clean) throw new Error('Please type a name.')
  const id = `${clean}.ahk`
  const path = scriptPath(id)
  await mkdir(getScriptsFolder(), { recursive: true })
  try {
    await writeFile(path, NEW_SCRIPT_TEMPLATE, { encoding: 'utf8', flag: 'wx' }) // wx = fail if exists
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`A script called "${clean}" already exists.`)
    }
    throw e
  }
  return id
}
