import { execFile, execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { resourcePath } from './resources'

// When a script uses Reload, AutoHotkey starts a NEW process and the old one ends.
// We only started the old one, so this finds (or ends) the new one, through PowerShell.
// It only looks at processes that also have our no-tray-icon.ahk in their command line,
// so a copy that was opened outside AHK Shelf is never touched.

const FIND =
  `function Find-Reloaded { Get-CimInstance Win32_Process -Filter "Name LIKE 'AutoHotkey%'" | Where-Object { ` +
  `$c = $_.CommandLine; $c -and $c.Contains(' /restart ') -and ` +
  `$c.IndexOf($env:SHELF_MARK, [StringComparison]::OrdinalIgnoreCase) -ge 0 -and ` +
  `($env:SHELF_FILES.Split('|') | Where-Object { $c.EndsWith('"' + $_ + '"', [StringComparison]::OrdinalIgnoreCase) }) } }; `

const FIND_NEWEST =
  FIND + `Find-Reloaded | Sort-Object CreationDate -Descending | Select-Object -First 1 -ExpandProperty ProcessId`

// A few rounds, for a script that reloads again just as we end it
const END_ALL =
  FIND +
  `foreach ($i in 1..5) { $p = @(Find-Reloaded); if (-not $p) { break }; ` +
  `$p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 100 }`

const POWERSHELL = join(
  process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'
)

const args = (command: string): string[] => ['-NoProfile', '-NonInteractive', '-Command', command]

// Paths go in as environment variables, so odd characters in a file name can't break the command
// (several files are split by |, which can't be in a file name)
const options = (...scriptFiles: string[]) => ({
  windowsHide: true,
  timeout: 10_000,
  env: { ...process.env, SHELF_FILES: scriptFiles.join('|'), SHELF_MARK: resourcePath('no-tray-icon.ahk') }
})

/** The process ID of the reloaded copy of this script, or null. Takes about a second. */
export function findReloaded(scriptFile: string): Promise<number | null> {
  return new Promise((resolve) => {
    execFile(POWERSHELL, args(FIND_NEWEST), options(scriptFile), (error, stdout) =>
      resolve(error ? null : Number(String(stdout).trim()) || null)
    )
  })
}

/** End every reloaded copy of this script. */
export function endReloaded(scriptFile: string): Promise<void> {
  return new Promise((resolve) => {
    execFile(POWERSHELL, args(END_ALL), options(scriptFile), () => resolve())
  })
}

/** The same for several scripts at once, but waits. Only for when the app is closing. */
export function endReloadedNow(scriptFiles: string[]): void {
  if (!scriptFiles.length) return
  try {
    execFileSync(POWERSHELL, args(END_ALL), { ...options(...scriptFiles), stdio: 'ignore' })
  } catch {
    // nothing more we can do while closing
  }
}

/** Is this process still there? */
export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0) // 0 = only ask, don't end it
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM' // there, but not ours to touch
  }
}
