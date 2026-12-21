import { app } from 'electron'
import { mkdir, readdir, readFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Script, ScriptList } from '../shared/types'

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

/** List every .ahk file in the scripts folder (creates the folder if missing). */
export async function listScripts(): Promise<ScriptList> {
  const folder = getScriptsFolder()
  await mkdir(folder, { recursive: true })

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
        description: firstComment(code)
      }
    })
  )

  scripts.sort((a, b) => a.name.localeCompare(b.name))
  return { folder, scripts }
}
