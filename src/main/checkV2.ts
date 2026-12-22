import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { V2Check, V2Problem } from '../shared/types'
import { findAhkExes } from './ahkExes'

// Load a script with AutoHotkey v2 WITHOUT running it (/Validate) and collect what it says.
// A small wrapper file sets "#Warn All, StdOut" (or Off) and then #Includes the script:
//  - warnings go to stdout instead of popping a dialog (a dialog would hang /Validate)
//  - errors go to stderr (/ErrorStdOut)
//  - the temp files sit in the script's own folder, so its #Includes and A_ScriptDir work like when it runs
//    (they end in .tmp, so they never show up as scripts)
// Messages look like: C:\path\file.ahk (4) : ==> Warning: This line will never execute...

export interface RawCheck {
  exitCode: number | null // 0 = loads fine, null = timed out / couldn't run
  stdout: string
  stderr: string
}

/**
 * Run /Validate on a file through the wrapper. warn: StdOut = report warnings, Off = ignore them.
 */
export async function validateFile(
  path: string,
  warn: 'StdOut' | 'Off',
  timeoutMs = 10_000
): Promise<RawCheck | null> {
  const exe = findAhkExes().v2
  if (!exe) return null

  const folder = dirname(path)
  const wrapper = join(folder, `.ahk-shelf-check-${randomUUID()}.tmp`)
  // Only the file name (same folder). " ;" would start a comment even inside quotes, so escape it
  const name = basename(path).replace(/;/g, '`;')
  await writeFile(wrapper, `#Warn All, ${warn}\n#Include "${name}"\n`, 'utf8')
  try {
    return await load(exe, ['/Validate', '/ErrorStdOut', wrapper], folder, timeoutMs)
  } finally {
    await rm(wrapper, { force: true })
  }
}

/** Start AutoHotkey with switches that only load a file, and wait for what it says. */
function load(exe: string, args: string[], cwd: string, timeoutMs: number): Promise<RawCheck> {
  return new Promise((resolve) => {
    const child = spawn(exe, args, { windowsHide: true, cwd })
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (d) => (stdout += d.toString()))
    child.stderr?.on('data', (d) => (stderr += d.toString()))
    const timer = setTimeout(() => {
      child.kill()
      resolve({ exitCode: null, stdout, stderr })
    }, timeoutMs)
    child.on('error', () => {
      clearTimeout(timer)
      resolve({ exitCode: null, stdout, stderr })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ exitCode: code, stdout, stderr })
    })
  })
}

/** Turn AHK's messages into a list. Extra lines ("Specifically: ...") join the message before them. */
function parseProblems(text: string, kind: V2Problem['kind'], file: string): V2Problem[] {
  const out: V2Problem[] = []
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^(.*?) \((\d+)\) : ==> (.*)$/)
    if (m) {
      const sameFile = m[1].toLowerCase() === file.toLowerCase()
      out.push({
        kind,
        line: sameFile ? Number(m[2]) : null,
        message: m[3].replace(/^Warning:\s*/, '') + (sameFile ? '' : ` (in ${m[1]})`)
      })
    } else if (line.trim() && out.length) {
      out[out.length - 1].message += ` ${line.trim()}`
    }
  }
  return out
}

/**
 * Check v2 code that isn't saved yet. It goes in a temp file in `folder` (the scripts folder),
 * with the same line numbers as the editor.
 */
export async function checkV2Code(code: string, folder: string): Promise<V2Check> {
  if (!findAhkExes().v2) return { ran: false, problems: [] }

  const file = join(folder, `.ahk-shelf-code-${randomUUID()}.tmp`)
  await writeFile(file, code, 'utf8')
  try {
    const raw = await validateFile(file, 'StdOut')
    if (!raw || raw.exitCode === null) {
      return { ran: false, problems: [{ kind: 'error', line: null, message: 'The AutoHotkey v2 check took too long.' }] }
    }
    const problems = [...parseProblems(raw.stderr, 'error', file), ...parseProblems(raw.stdout, 'warning', file)]
    if (raw.exitCode !== 0 && !problems.some((p) => p.kind === 'error')) {
      problems.unshift({ kind: 'error', line: null, message: 'AutoHotkey v2 could not load this code.' })
    }
    return { ran: true, problems }
  } finally {
    await rm(file, { force: true })
  }
}

/**
 * Check v1 code that isn't saved yet, also WITHOUT running it. v1 has no /Validate, but /iLib loads
 * a script, lists the library files it uses (we send that list to NUL) and exits.
 * It finds less than the v2 check: a missing } or a Goto to a missing label isn't noticed.
 */
export async function checkV1Code(code: string, folder: string): Promise<V2Check> {
  const exe = findAhkExes().v1
  if (!exe) return { ran: false, problems: [] }

  const file = join(folder, `.ahk-shelf-code-${randomUUID()}.tmp`)
  await writeFile(file, `\uFEFF${code}`, 'utf8') // BOM: without it v1 misreads letters like é
  try {
    const raw = await load(exe, ['/iLib', 'NUL', '/ErrorStdOut', file], folder, 10_000)
    if (raw.exitCode === null) return { ran: false, problems: [] }
    const problems = parseProblems(raw.stderr, 'error', file)
    if (raw.exitCode !== 0 && !problems.length) {
      problems.push({ kind: 'error', line: null, message: 'AutoHotkey v1 could not load this code.' })
    }
    return { ran: true, problems }
  } finally {
    await rm(file, { force: true })
  }
}

/**
 * The converter can leave a `return` that can never run (e.g. after the v1 auto-execute
 * `return` it adds another at the end). v2 warns about that every time the script starts.
 * Ask AHK which lines are unreachable and drop the ones that are just `return`.
 */
export async function removeUnreachableReturns(code: string, folder: string): Promise<{ code: string; removed: number }> {
  const eol = code.includes('\r\n') ? '\r\n' : '\n'
  let removed = 0
  for (let round = 0; round < 5; round++) {
    const check = await checkV2Code(code, folder)
    const lines = code.split(/\r?\n/)
    const drop = new Set(
      check.problems
        .filter((p) => p.kind === 'warning' && p.line && /never execute/i.test(p.message))
        .map((p) => p.line! - 1)
        .filter((i) => /^\s*return\s*(;.*)?$/i.test(lines[i] ?? ''))
    )
    if (!drop.size) break
    code = lines.filter((_, i) => !drop.has(i)).join(eol)
    removed += drop.size
  }
  return { code, removed }
}
