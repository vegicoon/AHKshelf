import { spawn, type ChildProcess } from 'node:child_process'
import { dirname } from 'node:path'
import type { RunnerState } from '../shared/types'
import { findAhkExes } from './ahkExes'
import { detectVersion } from './detectVersion'
import { readScript, scriptPath } from './scripts'

// Running scripts, tracked by script ID → the AutoHotkey process.
const running = new Map<string, ChildProcess>()
// Last error per script (e.g. a syntax error), shown on its card.
const errors = new Map<string, string>()

let notify: () => void = () => {}
/** Main process calls this so the UI hears about changes (e.g. a script exiting by itself). */
export function onRunnerChange(fn: () => void): void {
  notify = fn
}

export function getRunnerState(): RunnerState {
  return {
    running: [...running.keys()],
    errors: Object.fromEntries(errors),
    exes: findAhkExes()
  }
}

/** Start a script with the AutoHotkey exe that matches its version. */
export async function startScript(id: string): Promise<RunnerState> {
  if (running.has(id)) return getRunnerState()
  errors.delete(id)

  const path = scriptPath(id)
  const version = detectVersion(await readScript(id))
  const exes = findAhkExes()
  // Unknown version: try v2 for now (step 5 adds a picker)
  const exe = version === 'v1' ? exes.v1 : exes.v2

  if (!exe) {
    errors.set(id, version === 'v1' ? 'AutoHotkey v1 is not installed.' : 'AutoHotkey v2 is not installed.')
    notify()
    return getRunnerState()
  }

  // /ErrorStdOut: load errors go to us (shown on the card) instead of a pop-up
  const child = spawn(exe, ['/ErrorStdOut', path], { cwd: dirname(path), windowsHide: false })
  let stderr = ''
  child.stderr?.on('data', (d) => (stderr += d.toString()))
  child.stdout?.resume()

  child.on('error', (e) => {
    errors.set(id, `Could not start AutoHotkey: ${e.message}`)
  })
  child.on('exit', (code) => {
    if (running.get(id) === child) running.delete(id)
    // Show just the file name, not the whole path
    if (code && stderr.trim()) errors.set(id, stderr.split(path).join(id).trim().slice(0, 500))
    notify()
  })

  running.set(id, child)
  notify()
  return getRunnerState()
}

/** Stop a running script. */
export function stopScript(id: string): RunnerState {
  const child = running.get(id)
  running.delete(id)
  child?.kill() // Windows: ends the process right away
  notify()
  return getRunnerState()
}

/** Stop everything we started. Called when the app quits, so no scripts are left orphaned. */
export function stopAll(): void {
  for (const child of running.values()) child.kill()
  running.clear()
}
