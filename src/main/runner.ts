import { spawn, type ChildProcess } from 'node:child_process'
import { statSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AhkVersion, RunnerState } from '../shared/types'
import { findAhkExes } from './ahkExes'
import { resourcePath } from './resources'
import { runVersion, scriptPath } from './scripts'

// Running scripts, tracked by script ID → the AutoHotkey process
// and the file's "last modified" time when it started (to spot edits).
const running = new Map<string, { child: ChildProcess; fileTime: number }>()
// Last error per script (e.g. a syntax error), shown on its card.
const errors = new Map<string, string>()

// Jobs per script wait in line, so two quick clicks can't start the same script twice.
const lines = new Map<string, Promise<unknown>>()
function inLine<T>(id: string, job: () => Promise<T>): Promise<T> {
  const result = (lines.get(id) ?? Promise.resolve()).then(job)
  lines.set(id, result.catch(() => undefined)) // one failure doesn't block the next job
  return result
}

// Set when the app quits: from then on nothing new may start.
let quitting = false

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
    edited: [...running].filter(([id, r]) => ![0, r.fileTime].includes(fileTime(id))).map(([id]) => id),
    errors: Object.fromEntries(errors),
    exes: findAhkExes()
  }
}

/** Start a script with the AutoHotkey exe that matches its version. */
export function startScript(id: string): Promise<RunnerState> {
  return inLine(id, () => start(id))
}

async function start(id: string): Promise<RunnerState> {
  if (running.has(id)) return getRunnerState()
  errors.delete(id)

  let path: string
  let version: AhkVersion
  try {
    path = scriptPath(id)
    version = await runVersion(id)
  } catch (e) {
    errors.set(id, `Could not open the script: ${(e as Error).message}`)
    notify()
    return getRunnerState()
  }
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
  // /include no-tray-icon.ahk: adds #NoTrayIcon without touching the script (AHK Shelf has its own tray icon)
  const noTray = resourcePath('no-tray-icon.ahk')
  if (quitting) return getRunnerState() // the app was closed while we were getting ready
  const startedWith = fileTime(id)
  let child: ChildProcess
  try {
    child = spawn(exe, ['/ErrorStdOut', '/include', noTray, path], { cwd: dirname(path), windowsHide: false })
  } catch (e) {
    errors.set(id, `Could not start AutoHotkey: ${(e as Error).message}`)
    notify()
    return getRunnerState()
  }
  let stderr = ''
  child.stderr?.on('data', (d) => (stderr += d.toString()))
  child.stdout?.resume()

  child.on('error', (e) => {
    if (child.pid !== undefined) return // it did start; this is a failed stop, see stop()
    if (running.get(id)?.child === child) running.delete(id)
    errors.set(id, `Could not start AutoHotkey: ${e.message}`)
    notify()
  })
  child.on('exit', (code) => {
    if (running.get(id)?.child === child) running.delete(id)
    // Show just the file name, not the whole path
    if (code && stderr.trim()) errors.set(id, stderr.split(path).join(id).trim().slice(0, 500))
    notify()
  })

  running.set(id, { child, fileTime: startedWith })
  notify()
  return getRunnerState()
}

/** Stop a running script. Waits until the process is really gone. */
export function stopScript(id: string): Promise<RunnerState> {
  return inLine(id, async () => {
    await stop(id)
    return getRunnerState()
  })
}

/** Returns false if Windows couldn't end it. Then it stays "on", because it really is still running. */
async function stop(id: string): Promise<boolean> {
  const child = running.get(id)?.child
  if (!child) return true
  const gone = new Promise<true>((r) => child.once('exit', () => r(true))) // start() takes it off the list
  // Windows: ends the process right away. Only the script itself, not programs it opened:
  // those are the user's (a script may have opened their browser or Word).
  child.kill()
  const stopped = await Promise.race([gone, new Promise<false>((r) => setTimeout(() => r(false), 3000))])
  if (!stopped) errors.set(id, "Windows couldn't stop this script, so it's still running. Try again, or end it in Task Manager.")
  notify()
  return stopped
}

/** Stop then start again, so the latest saved code is used. */
export function restartScript(id: string): Promise<RunnerState> {
  return inLine(id, async () => ((await stop(id)) ? start(id) : getRunnerState()))
}

/** Forget a deleted script's last error, so a new script with the same name starts clean. */
export function forgetError(id: string): void {
  errors.delete(id)
}

/** Stop everything we started. Called when the app quits, so no scripts are left orphaned. */
export function stopAll(): void {
  quitting = true
  for (const { child } of running.values()) child.kill()
  running.clear()
}
