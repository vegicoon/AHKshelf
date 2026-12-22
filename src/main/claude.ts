import { createHash } from 'node:crypto'
import { createServer, type Server, type Socket } from 'node:net'
import { MAX_REQUEST, pipePath, type ClaudeReply, type ClaudeRequest } from '../shared/claudePipe'
import type { ClaudeChange } from '../shared/types'
import { findAhkExes } from './ahkExes'
import { backUp, tidyBackups } from './backups'
import { checkV1Code, checkV2Code } from './checkV2'
import { detectVersion } from './detectVersion'
import { getRunnerState } from './runner'
import { addScript, getScriptsFolder, listScripts, readScript, saveScript } from './scripts'
import { loadSettings, setClaudeAllowed, setVersionOverride } from './settings'

// Lets the Claude connector (connector/server.ts) work with the scripts while the app is open.
// Off until the user turns it on in Settings.
// On purpose, Claude can NOT start, stop or delete scripts or turn on "Run at startup":
// new code only runs after the user flips the switch themselves.

let server: Server | null = null
let changed: (change: ClaudeChange) => void = () => undefined

const text = (args: Record<string, unknown>, key: string): string => {
  const value = args[key]
  if (typeof value !== 'string' || !value.trim()) throw new Error(`"${key}" is missing.`)
  return value
}

const toId = (name: string) => (/\.ahk$/i.test(name.trim()) ? name.trim() : `${name.trim()}.ahk`)

/** Changes when the code changes, so an update can't be based on an old version of the script. */
const revisionOf = (code: string) => createHash('sha256').update(code).digest('hex').slice(0, 16)

/** Work out the version and let AutoHotkey load the code (without running it). */
async function check(code: string) {
  const version = detectVersion(code)
  if (version === 'unknown') {
    throw new Error('Can\'t tell if this is v1 or v2. Add a line "#Requires AutoHotkey v2.0" (or v1.1) at the top.')
  }
  const { ran, problems } = await (version === 'v1' ? checkV1Code : checkV2Code)(code, getScriptsFolder())
  let note: string | undefined
  if (!ran) note = `AutoHotkey ${version} is not installed or took too long, so this was not checked.`
  else if (version === 'v1') note = "The v1 check doesn't notice a missing } or a Goto/Gosub to a missing label. Look for those yourself."
  return { version, checked: ran, problems, note }
}

/** Same as check, but stops here if AutoHotkey can't load the code. */
async function checkBeforeSaving(code: string) {
  const result = await check(code)
  const errors = result.problems.filter((p) => p.kind === 'error')
  if (result.checked && errors.length) {
    const list = errors.map((p) => (p.line ? `Line ${p.line}: ${p.message}` : p.message)).join('\n')
    throw new Error(`Nothing was saved, because AutoHotkey can't load this code:\n${list}`)
  }
  return result
}

/** Do one thing Claude asked for. Throws an Error with a plain message if it can't. */
export async function handleClaude(action: ClaudeRequest['action'], args: Record<string, unknown>): Promise<unknown> {
  switch (action) {
    case 'list': {
      const { scripts } = await listScripts()
      const { running } = getRunnerState()
      const exes = findAhkExes()
      return {
        installed: { v1: !!exes.v1, v2: !!exes.v2 },
        scripts: scripts.map((s) => ({
          name: s.name,
          version: s.version,
          description: s.description,
          running: running.includes(s.id)
        }))
      }
    }
    case 'read': {
      const code = await readScript(toId(text(args, 'name')))
      return { code, revision: revisionOf(code) }
    }
    case 'check':
      return check(text(args, 'code'))
    case 'create': {
      const name = text(args, 'name')
      const code = text(args, 'code')
      const result = await checkBeforeSaving(code)
      const id = await addScript(name, code)
      changed({ id, action: 'created' })
      return { saved: id, ...result }
    }
    case 'update': {
      const id = toId(text(args, 'name'))
      const before = await readScript(id)
      const stale = new Error('The script changed since you read it, so nothing was saved. Read it again first.')
      if (revisionOf(before) !== text(args, 'revision')) throw stale
      // Keep the file's own line endings
      const code = text(args, 'code').replace(/\r?\n/g, before.includes('\r\n') ? '\r\n' : '\n')
      const result = await checkBeforeSaving(code)
      await backUp(id, 'before-claude')
      if (!(await saveScript(id, code, before))) throw stale
      await tidyBackups(id, 'before-claude').catch(() => undefined) // the save itself worked
      // An old v1/v2 pick that no longer fits the new code would run it with the wrong AutoHotkey
      const pick = (await loadSettings()).scripts[id]?.versionOverride
      if (pick && pick !== result.version) await setVersionOverride(id, null)
      changed({ id, action: 'updated' })
      return { saved: id, revision: revisionOf(code), running: getRunnerState().running.includes(id), ...result }
    }
    default:
      throw new Error('AHK Shelf doesn\'t know this action. Update AHK Shelf and its connector.')
  }
}

async function answer(line: string): Promise<ClaudeReply> {
  try {
    const { action, args } = JSON.parse(line) as ClaudeRequest
    return { ok: true, result: await handleClaude(action, args ?? {}) }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return { ok: false, error: 'There is no script with that name.' }
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

function onConnection(socket: Socket): void {
  let received = ''
  let done = false
  socket.setEncoding('utf8')
  socket.setTimeout(60_000, () => socket.destroy())
  socket.on('error', () => socket.destroy()) // the connector went away
  socket.on('data', (data: string) => {
    if (done) return
    received += data
    const end = received.indexOf('\n')
    if (end < 0) {
      if (received.length > MAX_REQUEST) socket.destroy()
      return
    }
    done = true
    void answer(received.slice(0, end)).then((reply) => socket.end(`${JSON.stringify(reply)}\n`))
  })
}

function listen(): Promise<void> {
  if (server) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = createServer(onConnection)
    s.once('error', reject)
    s.listen(pipePath(), () => {
      s.off('error', reject)
      s.on('error', (e) => console.error('Claude connector:', e))
      server = s
      resolve()
    })
  })
}

/** At app start: listen only if the user turned it on. onChange: Claude added or changed a script. */
export async function startClaude(onChange: (change: ClaudeChange) => void): Promise<void> {
  changed = onChange
  if ((await loadSettings()).claude) await listen()
}

export async function isClaudeAllowed(): Promise<boolean> {
  return !!(await loadSettings()).claude
}

/** The switch in Settings. */
export async function allowClaude(on: boolean): Promise<void> {
  if (on) await listen()
  else {
    server?.close()
    server = null
  }
  await setClaudeAllowed(on)
}
