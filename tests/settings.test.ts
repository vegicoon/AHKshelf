import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { temp } from './tempApp'
import { loadSettings, removeScriptSettings, setRunAtStartup, setVersionOverride } from '../src/main/settings'

test('many changes at once are all kept', async () => {
  const names = Array.from({ length: 8 }, (_, i) => `s${i}.ahk`)
  await Promise.all(names.map((n) => setRunAtStartup(n, true)))
  expect(Object.keys((await loadSettings()).scripts).sort()).toEqual(names)
})

test('settings that are back to normal are removed', async () => {
  await setVersionOverride('a.ahk', 'v1')
  await setRunAtStartup('a.ahk', true)
  expect((await loadSettings()).scripts).toEqual({ 'a.ahk': { versionOverride: 'v1', runAtStartup: true } })
  await setVersionOverride('a.ahk', null)
  await setRunAtStartup('a.ahk', false)
  expect((await loadSettings()).scripts).toEqual({})
  await setRunAtStartup('b.ahk', true)
  await removeScriptSettings('b.ahk')
  expect((await loadSettings()).scripts).toEqual({})
})

test('a damaged settings file is kept as a copy, not thrown away', async () => {
  writeFileSync(temp.settings, '{ "scripts": { "a.ahk"')
  expect(await loadSettings()).toEqual({ scripts: {} })
  expect(existsSync(`${temp.settings}.broken`)).toBe(false) // only reading changes nothing
  await setRunAtStartup('b.ahk', true)
  expect(readFileSync(`${temp.settings}.broken`, 'utf8')).toBe('{ "scripts": { "a.ahk"')
  expect(Object.keys((await loadSettings()).scripts)).toEqual(['b.ahk'])
})
