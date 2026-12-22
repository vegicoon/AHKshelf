import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, onTestFinished, test, vi } from 'vitest'
import { temp } from './tempApp'
import { hasAhk, put } from './realAhk'
import { endReloadedNow } from '../src/main/successor'
import { getRunnerState, restartScript, startScript, stopAll, stopScript } from '../src/main/runner'

const WAIT = { timeout: 15_000, interval: 100 }

// Each start adds a line to log.txt, so the tests can see what really ran
const log = () => join(temp.root, 'log.txt')
const lines = () => (existsSync(log()) ? readFileSync(log(), 'utf8').trim().split(/\r?\n/) : [])
const v2 = (word: string, more = '') =>
  `#Requires AutoHotkey v2.0\nPersistent\nFileAppend "${word}\`n", "${log()}"\n${more}`
const v1 = (word: string, more = '') =>
  `#Requires AutoHotkey v1.1\n#Persistent\nFileAppend, ${word}\`n, ${log()}\n${more}`

afterEach(async () => {
  for (const id of getRunnerState().running) await stopScript(id)
})

describe.skipIf(!hasAhk)('running scripts', { timeout: 40_000 }, () => {
  test.each([
    ['v1', v1],
    ['v2', v2]
  ])('starts and stops a %s script', async (_version, code) => {
    put('a b é.ahk', code('hi'))
    expect((await startScript('a b é.ahk')).running).toEqual(['a b é.ahk'])
    await vi.waitFor(() => expect(lines()).toEqual(['hi']), WAIT)
    expect((await stopScript('a b é.ahk')).running).toEqual([])
    expect(getRunnerState().errors).toEqual({})
  })

  test('two quick clicks start it once', async () => {
    put('a.ahk', v2('hi'))
    await Promise.all([startScript('a.ahk'), startScript('a.ahk')])
    await vi.waitFor(() => expect(lines()).toEqual(['hi']), WAIT)
    await new Promise((r) => setTimeout(r, 500))
    expect(lines()).toEqual(['hi'])
  })

  test('restart runs the new code', async () => {
    put('a.ahk', v2('old'))
    await startScript('a.ahk')
    await vi.waitFor(() => expect(lines()).toEqual(['old']), WAIT)
    put('a.ahk', v2('new'))
    expect((await restartScript('a.ahk')).running).toEqual(['a.ahk'])
    await vi.waitFor(() => expect(lines()).toEqual(['old', 'new']), WAIT)
  })

  test('a script that ends by itself turns off, and broken code says why', async () => {
    put('done.ahk', '#Requires AutoHotkey v2.0\nExitApp\n')
    put('bad.ahk', '#Requires AutoHotkey v2.0\nMsgBox(\n')
    await startScript('done.ahk')
    await startScript('bad.ahk')
    await vi.waitFor(() => expect(getRunnerState().running).toEqual([]), WAIT)
    expect(getRunnerState().errors['bad.ahk']).toContain('bad.ahk (2)')
    expect(getRunnerState().errors['done.ahk']).toBeUndefined()
  })

  // Reload ends the process we started and opens a new one
  test.each([
    ['v1', v1, (first: string) => `if !FileExist("${first}")\n{\nFileAppend, x, ${first}\nReload\n}\n`],
    ['v2', v2, (first: string) => `if !FileExist("${first}") {\nFileAppend "x", "${first}"\nReload\n}\n`]
  ])('keeps hold of a %s script that reloads itself', async (_version, code, reload) => {
    const script = join(temp.scripts, 'a.ahk')
    onTestFinished(() => endReloadedNow([script])) // if the app lost it, don't leave it running
    put('a.ahk', code('hi', reload(join(temp.root, 'first.txt'))))
    await startScript('a.ahk')
    await vi.waitFor(() => expect(lines()).toEqual(['hi', 'hi']), WAIT)
    await new Promise((r) => setTimeout(r, 3000)) // time to find the new process
    expect(getRunnerState().running).toEqual(['a.ahk'])
    expect((await stopScript('a.ahk')).running).toEqual([])
    rmSync(log())
    await new Promise((r) => setTimeout(r, 500))
    expect(lines()).toEqual([]) // no copy left that reloads or writes
  })

  // Last: after this nothing can start any more, like when the app quits
  test('closing the app stops everything', async () => {
    const tick = `SetTimer () => FileAppend("tick\`n", "${join(temp.root, 'tick.txt')}"), 50\n`
    put('a.ahk', v2('hi', tick))
    await startScript('a.ahk')
    await vi.waitFor(() => expect(existsSync(join(temp.root, 'tick.txt'))).toBe(true), WAIT)
    stopAll()
    await new Promise((r) => setTimeout(r, 500))
    rmSync(join(temp.root, 'tick.txt'))
    await new Promise((r) => setTimeout(r, 500))
    expect(existsSync(join(temp.root, 'tick.txt'))).toBe(false)
    expect((await startScript('a.ahk')).running).toEqual([])
  })
})
