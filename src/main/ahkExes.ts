import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { AhkExes } from '../shared/types'

// Find the AutoHotkey exes. Called fresh every time, so a newly installed version
// is picked up without restarting the app. (Settings can override paths later.)
export function findAhkExes(): AhkExes {
  const is64 = process.arch === 'x64' || process.arch === 'arm64'
  // AHK_SHELF_AHK_ROOT env var overrides where to look (for testing, e.g. "v1 not installed")
  const roots = (
    process.env['AHK_SHELF_AHK_ROOT']
      ? [process.env['AHK_SHELF_AHK_ROOT']]
      : [
          process.env['ProgramFiles'] && join(process.env['ProgramFiles'], 'AutoHotkey'),
          process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'AutoHotkey'),
          process.env['LOCALAPPDATA'] && join(process.env['LOCALAPPDATA'], 'Programs', 'AutoHotkey')
        ]
  ).filter((r): r is string => !!r && existsSync(r))

  // Folder names inside a folder, or none if Windows won't let us look
  const list = (folder: string) => {
    try {
      return readdirSync(folder)
    } catch {
      return []
    }
  }
  const first = (paths: string[]) => paths.find((p) => existsSync(p)) ?? null

  let v2: string | null = null
  let v1: string | null = null
  for (const root of roots) {
    // v2 installer: <root>\v2\AutoHotkey64.exe
    v2 ??= first(
      is64
        ? [join(root, 'v2', 'AutoHotkey64.exe'), join(root, 'v2', 'AutoHotkey32.exe')]
        : [join(root, 'v2', 'AutoHotkey32.exe')]
    )

    // v1 installed via the v2 installer: <root>\v1.1.37.02\AutoHotkeyU64.exe (newest folder wins)
    const v1Dirs = list(root)
      .filter((d) => /^v1\.\d/.test(d))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    for (const d of v1Dirs) {
      v1 ??= first(
        is64 ? [join(root, d, 'AutoHotkeyU64.exe'), join(root, d, 'AutoHotkeyU32.exe')] : [join(root, d, 'AutoHotkeyU32.exe')]
      )
    }
    // Old v1-only installer: <root>\AutoHotkeyU64.exe (v2 never uses this name)
    v1 ??= first(is64 ? [join(root, 'AutoHotkeyU64.exe'), join(root, 'AutoHotkeyU32.exe')] : [join(root, 'AutoHotkeyU32.exe')])
  }

  return { v1, v2 }
}
