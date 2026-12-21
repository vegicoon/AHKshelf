import { constants } from 'node:fs'
import { copyFile, mkdir, stat } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import type { ImportCheck, ImportResult } from '../shared/types'
import { getScriptsFolder, scriptPath } from './scripts'

// "Add existing scripts" (step 9.7): copy .ahk files the user already has into the scripts folder.
// The originals are never changed or moved. Nothing is ever overwritten.

function isInScriptsFolder(path: string): boolean {
  return resolve(path).toLowerCase().startsWith(resolve(getScriptsFolder()).toLowerCase() + '\\')
}

/** Look at the picked files first, so the UI can ask about name clashes. */
export async function checkImport(paths: string[]): Promise<ImportCheck> {
  const check: ImportCheck = { ok: [], clashes: [], invalid: [] }
  const seen = new Set<string>() // two picked files can have the same name (from different folders)
  for (const path of paths) {
    const name = basename(path)
    if (extname(name).toLowerCase() !== '.ahk') {
      check.invalid.push({ name, reason: 'not an .ahk file' })
      continue
    }
    if (isInScriptsFolder(path)) {
      check.invalid.push({ name, reason: 'already in the scripts folder' })
      continue
    }
    try {
      if (!(await stat(path)).isFile()) throw new Error()
      scriptPath(name) // name must be a plain "name.ahk"
    } catch {
      check.invalid.push({ name, reason: "can't be read or has an unusual name" })
      continue
    }
    const taken =
      seen.has(name.toLowerCase()) ||
      (await stat(scriptPath(name)).then(
        () => true,
        () => false
      ))
    seen.add(name.toLowerCase())
    ;(taken ? check.clashes : check.ok).push({ path, name })
  }
  return check
}

/** "Venice.ahk" → "Venice (2).ahk", "Venice (3).ahk", ... the first free name. */
async function freeName(name: string): Promise<string> {
  const base = name.replace(/\.ahk$/i, '')
  for (let n = 2; ; n++) {
    const candidate = `${base} (${n}).ahk`
    const taken = await stat(scriptPath(candidate)).then(
      () => true,
      () => false
    )
    if (!taken) return candidate
  }
}

/** Copy the files. onClash: what to do when a script with that name already exists. */
export async function importScripts(paths: string[], onClash: 'rename' | 'skip'): Promise<ImportResult> {
  await mkdir(getScriptsFolder(), { recursive: true })
  const check = await checkImport(paths)
  const result: ImportResult = { imported: [], renamed: [], skipped: check.invalid.map((i) => `${i.name} (${i.reason})`) }

  const copyNew = async (from: string, name: string) => {
    // COPYFILE_EXCL: fail instead of overwriting, even if a file appeared in the meantime
    await copyFile(from, join(getScriptsFolder(), name), constants.COPYFILE_EXCL)
  }

  for (const f of check.ok) {
    try {
      await copyNew(f.path, f.name)
      result.imported.push(f.name)
    } catch {
      result.skipped.push(`${f.name} (couldn't copy it)`)
    }
  }
  for (const f of check.clashes) {
    if (onClash === 'skip') {
      result.skipped.push(`${f.name} (a script with that name exists)`)
      continue
    }
    try {
      const name = await freeName(f.name)
      await copyNew(f.path, name)
      result.imported.push(name)
      result.renamed.push({ from: f.name, to: name })
    } catch {
      result.skipped.push(`${f.name} (couldn't copy it)`)
    }
  }
  return result
}
