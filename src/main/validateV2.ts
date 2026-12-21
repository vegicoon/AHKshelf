import { spawn } from 'node:child_process'
import { statSync } from 'node:fs'
import { findAhkExes } from './ahkExes'

// Ask AutoHotkey v2 to load a script WITHOUT running it (/Validate).
// Valid v2 code → true. v2 rejects it → false (so it's most likely v1).
// No v2 installed, or it took too long → null (still unknown).
// Tested: /Validate runs no code and grabs no hotkeys; it loads, checks, exits.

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

  const result = await new Promise<boolean | null>((resolve) => {
    const child = spawn(exe, ['/Validate', '/ErrorStdOut', path], { windowsHide: true })
    child.stdout?.resume()
    child.stderr?.resume()
    const timer = setTimeout(() => {
      child.kill()
      resolve(null)
    }, 5000)
    child.on('error', () => {
      clearTimeout(timer)
      resolve(null)
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      resolve(code === 0)
    })
  })

  cache.set(key, result)
  return result
}
