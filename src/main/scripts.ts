import { app } from 'electron'
import type { Stats } from 'node:fs'
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { AhkVersion, Script, ScriptList, Settings } from '../shared/types'
import { detectVersion, guessFromSyntax } from './detectVersion'
import { loadSettings } from './settings'
import { newFileBytes, readText, saveText } from './textFiles'
import { isValidV2 } from './validateV2'

/**
 * Scripts live in a "scripts" folder inside the app's own folder.
 * - Dev (npm run dev): <project>\scripts
 * - Packaged app: next to AHK Shelf.exe (the app's own files are read-only)
 * AHK_SHELF_SCRIPTS env var overrides it (handy for testing with sample scripts).
 */
export function getScriptsFolder(): string {
  if (process.env['AHK_SHELF_SCRIPTS']) return process.env['AHK_SHELF_SCRIPTS']
  const appFolder = app.isPackaged ? dirname(app.getPath('exe')) : app.getAppPath()
  return join(appFolder, 'scripts')
}

/** New scripts start with this. */
const newScriptCode = (version: 'v1' | 'v2'): string => `; Describe what this script does here
#Requires AutoHotkey ${version === 'v1' ? 'v1.1' : 'v2.0'}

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
      const runAtStartup = !!settings.scripts[f.name]?.runAtStartup
      let info: Stats
      let code: string
      try {
        ;[info, code] = await Promise.all([stat(path), readText(path)])
      } catch {
        // One file Windows won't open must not hide all the others
        return unreadable(f.name, path, runAtStartup)
      }
      return {
        id: f.name,
        name: f.name.replace(/\.ahk$/i, ''),
        path,
        sizeBytes: info.size,
        modifiedAt: info.mtime.toISOString(),
        description: firstComment(code),
        ...(await versionInfo(f.name, path, code, settings)),
        runAtStartup
      }
    })
  )

  scripts.sort((a, b) => a.name.localeCompare(b.name))
  return { folder, scripts }
}

/** Card for a file that's there but can't be opened (locked, or no permission). */
function unreadable(id: string, path: string, runAtStartup: boolean): Script {
  return {
    id,
    name: id.replace(/\.ahk$/i, ''),
    path,
    sizeBytes: 0,
    modifiedAt: new Date(0).toISOString(),
    description: "Windows can't open this file right now. Press Refresh to try again.",
    version: 'unknown',
    detectedVersion: 'unknown',
    checkedByAhk: false,
    runAtStartup
  }
}

/**
 * The version to run with: the user's pick wins over detection.
 * If the rules can't tell (and the user hasn't picked), ask AutoHotkey v2 to check
 * the code without running it: v2 accepts it → v2, otherwise → v1.
 */
async function versionInfo(id: string, path: string, code: string, settings: Settings) {
  const versionOverride = settings.scripts[id]?.versionOverride
  let detectedVersion: AhkVersion = detectVersion(code)
  let checkedByAhk = false
  if (detectedVersion === 'unknown' && !versionOverride) {
    const valid = await isValidV2(path)
    if (valid !== null) {
      detectedVersion = valid ? 'v2' : 'v1'
      checkedByAhk = true
    }
  }
  // The top line says v2 (e.g. left over from the New script template) but the code looks like v1:
  // ask AutoHotkey v2 to load it. If it can't, say so on the card instead of quietly trusting the line.
  let versionWarning: string | undefined
  if (detectedVersion === 'v2' && !versionOverride && guessFromSyntax(code) === 'v1' && (await isValidV2(path)) === false) {
    versionWarning =
      'The top line says v2, but this looks like v1 code and AutoHotkey v2 can\'t load it. ' +
      'If it is v1, change the first line to "#Requires AutoHotkey v1.1" (or delete it).'
  }
  return {
    detectedVersion,
    versionOverride,
    checkedByAhk,
    versionWarning,
    version: (versionOverride ?? detectedVersion) as AhkVersion
  }
}

/** Version to run a script with (reads its code + settings fresh). */
export async function runVersion(id: string): Promise<AhkVersion> {
  return (await versionInfo(id, scriptPath(id), await readScript(id), await loadSettings())).version
}

/** Read one script's code. */
export async function readScript(id: string): Promise<string> {
  return readText(scriptPath(id))
}

/**
 * Save code back to the script's file. Only saves files that already exist.
 * expected: the code as it was when it was opened. If the file is different by now (e.g. edited
 * in Notepad), nothing is saved and this returns false. null = save anyway.
 */
export async function saveScript(id: string, code: string, expected: string | null): Promise<boolean> {
  const path = scriptPath(id)
  if (expected !== null) {
    const now = await readText(path)
    if (now !== expected && now !== code) return false
  }
  await saveText(path, code)
  return true
}

/** Make a new script with the starter code. Returns its ID. Fails if the name is taken. */
export function createScript(name: string, version: 'v1' | 'v2'): Promise<string> {
  return addScript(name, newScriptCode(version))
}

// Windows keeps these names for itself, also with something after a dot (CON.ahk).
// Windows 11 allows them, but older versions can't open such a file.
const WINDOWS_NAMES = /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(\.|$)/i

/** Make a new script file with this code. Returns its ID. Fails if the name is taken. */
export async function addScript(name: string, code: string): Promise<string> {
  const clean = name.trim().replace(/\.ahk$/i, '')
  if (!clean) throw new Error('Please type a name.')
  if (WINDOWS_NAMES.test(clean)) throw new Error(`Windows keeps the name "${clean}" for itself. Please pick another one.`)
  const id = `${clean}.ahk`
  const path = scriptPath(id)
  await mkdir(getScriptsFolder(), { recursive: true })
  try {
    await writeFile(path, newFileBytes(code), { flag: 'wx' }) // wx = fail if exists
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new Error(`A script called "${clean}" already exists.`)
    }
    throw e
  }
  return id
}
