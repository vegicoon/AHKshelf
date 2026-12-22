import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import type { AhkVersion, RunnerState } from '../shared/types'
import { findAhkExes, lastFoundAhk } from './ahkExes'
import { resourcePath } from './resources'
import { runVersion, scriptPath } from './scripts'
import { endReloaded, endReloadedNow, findReloaded, isAlive } from './successor'

/** One running script. */
interface Run {
  pid: number
  fileTime: number // the file's "last modified" time when it started (to spot edits)
  stopping: boolean // we asked it to stop
  reloaded: boolean // it used Reload, so this is (or we're looking for) a process it started itself
  end: () => void // ends the process right away
  done: Promise<void> // settles once it's off the list
}
const running = new Map<string, Run>() // script ID → its process
// Clean-ups after a stop, in case the script reloaded at that very moment
const cleanups = new Map<string, Promise<void>>()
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
  const ahk = lastFoundAhk()
  return {
    running: [...running.keys()],
    // Running, but the file changed since it started → needs a restart
    edited: [...running].filter(([id, r]) => ![0, r.fileTime].includes(fileTime(id))).map(([id]) => id),
    missing: [...running.keys()].filter((id) => !existsSync(scriptPath(id))),
    errors: Object.fromEntries(errors),
    exes: ahk.exes,
    ahkFolder: ahk.folder
  }
}

/** Start a script with the AutoHotkey exe that matches its version. */
export function startScript(id: string): Promise<RunnerState> {
  return inLine(id, () => start(id))
}

async function start(id: string): Promise<RunnerState> {
  if (running.has(id)) return getRunnerState()
  await cleanups.get(id) // or it could end the copy we're about to start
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
    errors.set(id, `Could not start AutoHotkey: ${e.message}`)
    notify()
  })
  if (child.pid !== undefined) {
    const exited = new Promise<boolean>((resolve) => {
      child.on('exit', (code) => {
        // Show just the file name, not the whole path
        if (code && stderr.trim()) errors.set(id, stderr.split(path).join(id).trim().slice(0, 500))
        else if (code && !running.get(id)?.stopping) {
          errors.set(id, `It stopped by itself (exit code ${exitCode(code)}). It may have crashed.`)
        }
        resolve(code === 0 || code === null) // Reload ends the old process without an error code
      })
    })
    track(id, { pid: child.pid, fileTime: startedWith, reloaded: false, end: () => child.kill() }, exited)
  }
  notify()
  return getRunnerState()
}

/**
 * Put a process on the list until it ends. If it reloaded itself, carry on with the new process.
 * exited: settles when it ends, with false if it can't have been a reload.
 */
function track(id: string, info: Pick<Run, 'pid' | 'fileTime' | 'reloaded' | 'end'>, exited: Promise<boolean>): void {
  const path = scriptPath(id)
  const run: Run = { ...info, stopping: false, done: Promise.resolve() }
  const off = (): void => {
    running.delete(id)
    notify()
  }
  run.done = exited.then(async (maybeReload) => {
    if (quitting) return
    if (run.stopping) {
      cleanUp(id, path)
      return off()
    }
    if (!maybeReload) return off()
    // Stays on the list while we look, so a second copy can't be started in between
    run.reloaded = true
    const next = await findReloaded(path)
    if (quitting) return
    if (run.stopping) cleanUp(id, path)
    else if (next !== null) {
      track(id, { pid: next, fileTime: fileTime(id), reloaded: true, end: () => endProcess(next) }, untilGone(next))
      return notify()
    }
    off()
  })
  running.set(id, run)
}

/** End a copy that a reload may have started just as we stopped the script. */
function cleanUp(id: string, path: string): void {
  const job = endReloaded(path).then(() => {
    cleanups.delete(id)
  })
  cleanups.set(id, job)
}

/** Windows crash codes are only recognizable as hex, e.g. 0xC0000005. */
function exitCode(code: number): string {
  const n = code >>> 0
  return n > 0xffff ? `0x${n.toString(16).toUpperCase()}` : String(n)
}

function endProcess(pid: number): void {
  try {
    process.kill(pid)
  } catch {
    // already gone, or Windows won't allow it: stop() notices when it's still there
  }
}

/** For a process we didn't start ourselves: look every half second if it's still there. */
function untilGone(pid: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setInterval(() => {
      if (isAlive(pid)) return
      clearInterval(timer)
      resolve(true)
    }, 500)
  })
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
  const run = running.get(id)
  if (!run) return true
  run.stopping = true
  // Windows: ends the process right away. Only the script itself, not programs it opened:
  // those are the user's (a script may have opened their browser or Word).
  run.end()
  const stopped = await Promise.race([run.done.then(() => true), new Promise<false>((r) => setTimeout(() => r(false), 6000))])
  if (!stopped) run.stopping = false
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
  const check = new Set(cleanups.keys())
  for (const [id, run] of running) {
    run.end()
    if (run.reloaded) check.add(id)
  }
  running.clear()
  endReloadedNow([...check].map(scriptPath))
}
