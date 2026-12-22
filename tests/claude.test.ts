import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { temp } from './tempApp'
import { handleClaude } from '../src/main/claude'
import { loadSettings, setClaudeAllowed, setVersionOverride } from '../src/main/settings'

// AutoHotkey isn't found in tests, so code is saved without its check here.
const code = '; Says hi\n#Requires AutoHotkey v2.0\nF1::MsgBox("hi")\n'
const file = (name: string) => readFileSync(join(temp.scripts, name), 'utf8')
const read = (name: string) => handleClaude('read', { name }) as Promise<{ code: string; revision: string }>

test('adds a script, but never over an existing one', async () => {
  expect(await handleClaude('create', { name: 'Hello', code })).toMatchObject({ saved: 'Hello.ahk', version: 'v2', checked: false })
  expect(file('Hello.ahk')).toBe(code)
  await expect(handleClaude('create', { name: 'hello.ahk', code: '#Requires AutoHotkey v2.0' })).rejects.toThrow('already exists')
  expect(file('Hello.ahk')).toBe(code)
})

test('changes a script and keeps the old version', async () => {
  writeFileSync(join(temp.scripts, 'a.ahk'), code.replace(/\n/g, '\r\n'))
  await setVersionOverride('a.ahk', 'v1')
  const { revision } = await read('a')
  await handleClaude('update', { name: 'a', code: code + '; more\n', revision })
  expect(file('a.ahk')).toBe((code + '; more\n').replace(/\n/g, '\r\n')) // same line endings as before
  const [backup] = readdirSync(join(temp.scripts, 'backups'))
  expect(backup).toMatch(/^a\.before-claude-/)
  expect(file(join('backups', backup))).toBe(code.replace(/\n/g, '\r\n'))
  expect((await loadSettings()).scripts).toEqual({}) // the old v1 pick no longer fits
})

test('does not change a script that was edited in the meantime', async () => {
  writeFileSync(join(temp.scripts, 'a.ahk'), code)
  const { revision } = await read('a')
  writeFileSync(join(temp.scripts, 'a.ahk'), 'my own edit')
  await expect(handleClaude('update', { name: 'a', code, revision })).rejects.toThrow('changed since you read it')
  expect(file('a.ahk')).toBe('my own edit')
})

test.each([
  ['a path outside the folder', { name: '..\\evil', code }],
  ['no name', { code }],
  ['no code', { name: 'a' }],
  ['code of an unknown version', { name: 'a', code: '::btw::by the way' }]
])('refuses %s', async (_name, args) => {
  await expect(handleClaude('create', args)).rejects.toThrow()
  expect(readdirSync(temp.scripts)).toEqual([])
})

test('has no way to run or delete scripts', async () => {
  for (const action of ['start', 'run', 'delete']) {
    await expect(handleClaude(action as 'list', { name: 'a' })).rejects.toThrow("doesn't know this action")
  }
})

test('the switch keeps the script settings', async () => {
  await setVersionOverride('a.ahk', 'v1')
  await setClaudeAllowed(true)
  expect(await loadSettings()).toEqual({ claude: true, scripts: { 'a.ahk': { versionOverride: 'v1' } } })
  await setClaudeAllowed(false)
  expect((await loadSettings()).claude).toBeUndefined()
})
