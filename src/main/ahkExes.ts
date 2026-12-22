import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { AhkExes, AhkFolder } from '../shared/types'

// The folder the user chose in Settings. Kept here so that finding the exes doesn't have to
// read settings.json every time. Everything that needs AutoHotkey goes through findAhkExes(),
// so the runner, the v2 check, the upgrade and the Claude connector all follow this choice.
let chosen: string | null = null

interface Found {
  exes: AhkExes
  folder: AhkFolder | null // the user's folder; null = none chosen
}
let last: Found | null = null // what the last look found

export function useAhkFolder(folder: string | null): void {
  chosen = folder
  last = null
}

/** Look on the disk now, so a newly installed version is picked up without restarting the app. */
export function lookForAhk(): Found {
  const exes = search()
  let folder: AhkFolder | null = null
  if (chosen) {
    const { v1, v2 } = findIn([chosen])
    folder = { path: chosen, works: !!(v1 || v2) }
  }
  return (last = { exes, folder })
}

/** What the last look found. For things that ask often: the user's folder can be on a slow drive. */
export function lastFoundAhk(): Found {
  return last ?? lookForAhk()
}

/** The AutoHotkey exes, looked up now. For running or checking a script. */
export function findAhkExes(): AhkExes {
  return lookForAhk().exes
}

// The user's folder comes first. What isn't in it is looked for in the usual places.
function search(): AhkExes {
  // AHK_SHELF_AHK_ROOT env var overrides where to look (for testing, e.g. "v1 not installed")
  if (process.env['AHK_SHELF_AHK_ROOT']) return findIn([process.env['AHK_SHELF_AHK_ROOT']])
  return findIn([
    chosen,
    process.env['ProgramFiles'] && join(process.env['ProgramFiles'], 'AutoHotkey'),
    process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'AutoHotkey'),
    process.env['LOCALAPPDATA'] && join(process.env['LOCALAPPDATA'], 'Programs', 'AutoHotkey')
  ])
}

/** Look in these folders, best one first. */
export function findIn(folders: (string | null | undefined)[]): AhkExes {
  const is64 = process.arch === 'x64' || process.arch === 'arm64'
  const roots = folders.filter((r): r is string => !!r && existsSync(r))

  // Folder names inside a folder, or none if Windows won't let us look
  const list = (folder: string) => {
    try {
      return readdirSync(folder)
    } catch {
      return []
    }
  }
  const first = (paths: string[]) => paths.find((p) => existsSync(p)) ?? null
  // v1 and v2 never share these file names, so the name tells the version
  const v2In = (folder: string) =>
    first((is64 ? ['AutoHotkey64.exe', 'AutoHotkey32.exe'] : ['AutoHotkey32.exe']).map((f) => join(folder, f)))
  const v1In = (folder: string) =>
    first((is64 ? ['AutoHotkeyU64.exe', 'AutoHotkeyU32.exe'] : ['AutoHotkeyU32.exe']).map((f) => join(folder, f)))

  let v2: string | null = null
  let v1: string | null = null
  for (const root of roots) {
    // v2 installer: <root>\v2\AutoHotkey64.exe. Unzipped copy: <root>\AutoHotkey64.exe
    v2 ??= v2In(join(root, 'v2')) ?? v2In(root)

    // v1 installed via the v2 installer: <root>\v1.1.37.02\AutoHotkeyU64.exe (newest folder wins)
    const v1Dirs = list(root)
      .filter((d) => /^v1\.\d/.test(d))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    for (const d of v1Dirs) v1 ??= v1In(join(root, d))
    // Old v1-only installer or unzipped copy: <root>\AutoHotkeyU64.exe
    v1 ??= v1In(root)
  }

  return { v1, v2 }
}
