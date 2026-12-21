import { spawn, type ChildProcess } from 'node:child_process'
import { statSync } from 'node:fs'
import { dirname } from 'node:path'
import type { RunnerState } from '../shared/types'
import { findAhkExes } from './ahkExes'
import { resourcePath } from './resources'
import { runVersion, scriptPath } from './scripts'

// Running scripts, tracked by script ID → the AutoHotkey process
// and the file's "last modified" time when it started (to spot edits).
const running = new Map<string, { child: ChildProcess; fileTime: number }>()
// Last error per script (e.g. a syntax error), shown on its card.
const errors = new Map<string, string>()

// Who wants to hear about changes (the window, the tray menu)
const listeners: (() => void)[] = []
const notify = () => listeners.forEach((fn) => fn())
/** Get told about changes (start, stop, a script exiting by itself, an edit). */
export function onRunnerChange(fn: () => void): void {
  listeners.push(fn)
}

/** File's last-modified time, or 0 if it can't be read. */
function fileTime(id: string): number {
  try {
    return statSync(scriptPath(id)).mtimeMs
  } catch {
    return 0
  }
}

/** Let the UI know something changed (e.g. a script was saved). */
export function runnerChanged(): void {
  notify()
}

export function getRunnerState(): RunnerState {
  return {
    running: [...running.keys()],
    // Running, but the file changed since it started → needs a restart
    edited: [...running].filter(([id, r]) => fileTime(id) > r.fileTime).map(([id]) => id),
    errors: Object.fromEntries(errors),
    exes: findAhkExes()
  }
}

/** Start a script with the AutoHotkey exe that matches its version. */
export async function startScript(id: string): Promise<RunnerState> {
  if (running.has(id)) return getRunnerState()
  errors.delete(id)

  const path = scriptPath(id)
  const version = await runVersion(id)
  if (version === 'unknown') {
    errors.set(id, "Can't tell if this is v1 or v2. Pick one on the ? badge.")
    notify()
    return getRunnerState()
  }
  const exes = findAhkExes()
  const exe = version === 'v1' ? exes.v1 : exes.v2

  if (!exe) {
    errors.set(id, version === 'v1' ? 'AutoHotkey v1 is not installed.' : 'AutoHotkey v2 is not installed.')
    notify()
    return getRunnerState()
  }

  // /ErrorStdOut: load errors go to us (shown on the card) instead of a pop-up
  // /include no-tray-icon.ahk: adds #NoTrayIcon without touching the script (AHK Canvas has its own tray icon)
  const noTray = resourcePath('no-tray-icon.ahk')
  const child = spawn(exe, ['/ErrorStdOut', '/include', noTray, path], { cwd: dirname(path), windowsHide: false })
  let stderr = ''
  child.stderr?.on('data', (d) => (stderr += d.toString()))
  child.stdout?.resume()

  child.on('error', (e) => {
    errors.set(id, `Could not start AutoHotkey: ${e.message}`)
  })
  child.on('exit', (code) => {
    if (running.get(id)?.child === child) running.delete(id)
    // Show just the file name, not the whole path
    if (code && stderr.trim()) errors.set(id, stderr.split(path).join(id).trim().slice(0, 500))
    notify()
  })

  running.set(id, { child, fileTime: fileTime(id) })
  notify()
  return getRunnerState()
}

/** Stop a running script. Waits until the process is really gone. */
export async function stopScript(id: string): Promise<RunnerState> {
  const child = running.get(id)?.child
  running.delete(id)
  if (child && child.exitCode === null) {
    const gone = new Promise((r) => child.once('exit', r))
    child.kill() // Windows: ends the process right away
    await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))])
  }
  notify()
  return getRunnerState()
}

/** Stop then start again, so the latest saved code is used. */
export async function restartScript(id: string): Promise<RunnerState> {
  await stopScript(id)
  return startScript(id)
}

/** Stop everything we started. Called when the app quits, so no scripts are left orphaned. */
export function stopAll(): void {
  for (const { child } of running.values()) child.kill()
  running.clear()
}
