import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { temp } from './tempApp'
import { hasAhk } from './realAhk'
import { allowClaude, handleClaude } from '../src/main/claude'
import { MAX_REQUEST, pipePath } from '../src/shared/claudePipe'

beforeEach(() => vi.stubEnv('AHK_SHELF_PIPE', `ahk-shelf-test-${randomUUID()}`)) // not the real app's
afterEach(() => allowClaude(false))

/** Send these pieces one after another; returns everything that comes back. */
function ask(...pieces: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = ''
    const socket = connect(pipePath())
    socket.setEncoding('utf8')
    socket.on('connect', async () => {
      for (const piece of pieces) {
        socket.write(piece)
        await new Promise((r) => setTimeout(r, 20))
      }
    })
    socket.on('data', (d: string) => (received += d))
    socket.on('error', (e: NodeJS.ErrnoException) => (e.code === 'ENOENT' ? reject(e) : undefined))
    socket.on('close', () => resolve(received))
  })
}

test('only answers while the switch is on', async () => {
  await expect(ask('{"action":"list"}\n')).rejects.toThrow('ENOENT')
  await allowClaude(true)
  expect(JSON.parse(await ask('{"action":"list"}\n'))).toMatchObject({ ok: true, result: { scripts: [] } })
  await allowClaude(false)
  await expect(ask('{"action":"list"}\n')).rejects.toThrow('ENOENT')
})

test('a request can come in pieces, and mistakes get a plain answer', async () => {
  await allowClaude(true)
  expect(JSON.parse(await ask('{"action":', '"list","args":{}}', '\n')).ok).toBe(true)
  expect(JSON.parse(await ask('{"action":"read","args":{"name":"nope"}}\n'))).toEqual({
    ok: false,
    error: 'There is no script with that name.'
  })
  expect(JSON.parse(await ask('not json\n')).ok).toBe(false)
})

test('a request that never ends is cut off', async () => {
  await allowClaude(true)
  expect(await ask('x'.repeat(MAX_REQUEST + 1))).toBe('')
})

describe.skipIf(!hasAhk)('checking the code first', () => {
  test.each([
    ['v1', 'MsgBoxx, hi', 'MsgBox, hi'],
    ['v2', 'MsgBox(', 'MsgBox("hi")']
  ])('%s code that AutoHotkey can not load is refused, and nothing runs', async (version, bad, good) => {
    const mark = join(temp.root, 'ran.txt')
    const start = `#Requires AutoHotkey ${version === 'v1' ? 'v1.1' : 'v2.0'}\n`
    const run = version === 'v1' ? `FileAppend, x, ${mark}\nExitApp\n` : `FileAppend "x", "${mark}"\nExitApp\n`
    await expect(handleClaude('create', { name: 'a', code: `${start}${run}${bad}\n` })).rejects.toThrow(/Nothing was saved.*\nLine 4: /)
    expect(existsSync(join(temp.scripts, 'a.ahk'))).toBe(false)
    expect(await handleClaude('create', { name: 'a', code: `${start}${run}${good}\n` })).toMatchObject({ checked: true, problems: [] })
    expect(existsSync(mark)).toBe(false)
  })
})
