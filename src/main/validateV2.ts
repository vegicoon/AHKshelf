import { statSync } from 'node:fs'
import { findAhkExes } from './ahkExes'
import { validateFile } from './checkV2'

// Ask AutoHotkey v2 to load a script WITHOUT running it (/Validate).
// Valid v2 code → true. v2 rejects it → false (so it's most likely v1).
// No v2 installed, or it took too long → null (still unknown).
// Tested: /Validate runs no code and grabs no hotkeys; it loads, checks, exits.
// Warnings are switched off here: a #Warn dialog would make /Validate wait forever.

const cache = new Map<string, boolean | null>() // key: path + file time, so edits re-check

export async function isValidV2(path: string): Promise<boolean | null> {
  const exe = findAhkExes().v2
  if (!exe) return null

  let key: string
  try {
    key = `${path}|${statSync(path).mtimeMs}`
  } catch {
    return null
  }
  if (cache.has(key)) return cache.get(key)!

  const raw = await validateFile(path, 'Off', undefined, 5000)
  const result = !raw || raw.exitCode === null ? null : raw.exitCode === 0

  cache.set(key, result)
  return result
}
