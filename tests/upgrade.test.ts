import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { temp } from './tempApp'
import { hasAhk, put } from './realAhk'
import { loadSettings, setVersionOverride } from '../src/main/settings'
import { applyUpgrade, previewUpgrade } from '../src/main/upgrade'

const file = (name: string) => readFileSync(join(temp.scripts, name), 'utf8')
const old = '; Says hé\r\n#NoEnv\r\nF9::\r\nMsgBox, Hello\r\nreturn\r\n'

describe.skipIf(!hasAhk)('v1 to v2', { timeout: 60_000 }, () => {
  test('the preview converts the code and changes nothing', async () => {
    put('a.ahk', old)
    const { before, after, check } = await previewUpgrade('a.ahk')
    expect(before).toBe(old)
    expect(after).toContain('#Requires AutoHotkey v2')
    expect(after).toContain('MsgBox("Hello")')
    expect(after).toContain('; Says hé\r\n') // letters and line endings survive
    expect(check).toEqual({ ran: true, problems: [] }) // v2 loads the result
    expect(file('a.ahk')).toBe(old)
    expect(readdirSync(temp.scripts)).toEqual(['a.ahk'])
  })
})

test('saving keeps a copy of the v1 code', async () => {
  put('a.ahk', old)
  await setVersionOverride('a.ahk', 'v1')
  await applyUpgrade('a.ahk', 'new', old)
  expect(file('a.ahk')).toBe('new')
  const [backup] = readdirSync(join(temp.scripts, 'backups'))
  expect(backup).toMatch(/^a\.v1-backup-/)
  expect(file(join('backups', backup))).toBe(old)
  expect((await loadSettings()).scripts).toEqual({}) // no longer marked v1
})

test("doesn't save over a script that changed in the meantime", async () => {
  put('a.ahk', 'my own edit')
  await expect(applyUpgrade('a.ahk', 'new', old)).rejects.toThrow('changed in another program')
  expect(file('a.ahk')).toBe('my own edit')
  expect(readdirSync(temp.scripts)).toEqual(['a.ahk'])
})
