import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { temp } from './tempApp'
import { importScripts } from '../src/main/importScripts'
import { createScript, listScripts, readScript, saveScript, scriptPath } from '../src/main/scripts'

const put = (name: string, data: string | Buffer) => writeFileSync(join(temp.scripts, name), data)
const bytes = (name: string) => readFileSync(join(temp.scripts, name))

test.each(['..\\evil.ahk', '../evil.ahk', 'C:\\evil.ahk', 'sub\\a.ahk', 'notes.txt', '.ahk', ''])(
  'refuses a name that could reach another folder: "%s"',
  (name) => {
    expect(() => scriptPath(name)).toThrow('Not a valid script name')
  }
)

test('makes a new script, but never over an old one', async () => {
  expect(await createScript('Hello', 'v2')).toBe('Hello.ahk')
  expect(await readScript('Hello.ahk')).toContain('#Requires AutoHotkey v2.0')
  await saveScript('Hello.ahk', 'mine', null)
  await expect(createScript('hello', 'v1')).rejects.toThrow('already exists')
  expect(await readScript('Hello.ahk')).toBe('mine')
})

test('lists only .ahk files, with the first comment as description', async () => {
  put('b.ahk', '#Requires AutoHotkey v2.0\n; Says hi\nMsgBox("hi")')
  put('A.ahk', '#Requires AutoHotkey v1.1\n')
  put('notes.txt', 'x')
  const { scripts } = await listScripts()
  expect(scripts.map((s) => [s.name, s.version, s.description])).toEqual([
    ['A', 'v1', ''],
    ['b', 'v2', 'Says hi']
  ])
})

test('does not save over a change made in another program', async () => {
  put('a.ahk', 'old')
  put('a.ahk', 'changed in Notepad')
  expect(await saveScript('a.ahk', 'mine', 'old')).toBe(false)
  expect(await readScript('a.ahk')).toBe('changed in Notepad')
  expect(await saveScript('a.ahk', 'mine', null)).toBe(true) // null = save anyway
  expect(await readScript('a.ahk')).toBe('mine')
})

test('saving a deleted script fails instead of bringing it back', async () => {
  await expect(saveScript('gone.ahk', 'x', null)).rejects.toThrow()
  expect(readdirSync(temp.scripts)).toEqual([])
})

const text = 'MsgBox, caf\u00e9'

test('keeps UTF-16 files UTF-16', async () => {
  put('a.ahk', Buffer.from('\uFEFF' + text, 'utf16le'))
  expect(await readScript('a.ahk')).toBe(text)
  await saveScript('a.ahk', text + '!', text)
  expect(bytes('a.ahk')).toEqual(Buffer.from('\uFEFF' + text + '!', 'utf16le'))
})

test('saves special letters with the mark AutoHotkey v1 needs', async () => {
  put('a.ahk', Buffer.from(text)) // UTF-8 without the mark
  await saveScript('a.ahk', text, text)
  expect(bytes('a.ahk')).toEqual(Buffer.from('\uFEFF' + text))
  put('plain.ahk', 'MsgBox, hi')
  await saveScript('plain.ahk', 'MsgBox, bye', null)
  expect(bytes('plain.ahk').toString()).toBe('MsgBox, bye') // plain text gets no mark
})

test('leaves no temp files behind', async () => {
  put('a.ahk', 'x')
  for (let i = 0; i < 5; i++) await saveScript('a.ahk', `x${i}`, null)
  expect(readdirSync(temp.scripts)).toEqual(['a.ahk'])
})

test('adding existing scripts copies them and never overwrites', async () => {
  const other = join(temp.root, 'other')
  mkdirSync(other)
  writeFileSync(join(other, 'a.ahk'), 'new')
  writeFileSync(join(other, 'notes.txt'), 'x')
  put('a.ahk', 'old')
  const picked = [join(other, 'a.ahk'), join(other, 'notes.txt'), join(temp.scripts, 'a.ahk')]

  expect((await importScripts(picked, 'skip')).imported).toEqual([])
  const result = await importScripts(picked, 'rename')
  expect(result.imported).toEqual(['a (2).ahk'])
  expect(result.skipped).toHaveLength(2)
  expect([await readScript('a.ahk'), await readScript('a (2).ahk')]).toEqual(['old', 'new'])
  expect(readFileSync(join(other, 'a.ahk'), 'utf8')).toBe('new') // the original stays
})

test.each(['CON', 'nul.ahk', 'Con .AHK', 'prn', 'Aux.test', 'com1', 'LPT9'])('new scripts can not be called %s', async (name) => {
  await expect(createScript(name, 'v2')).rejects.toThrow('for itself')
  expect(readdirSync(temp.scripts)).toEqual([])
})

test('names that only look like those, or have a space at the end, are fine', async () => {
  put('my script .ahk', 'x')
  expect(await readScript('my script .ahk')).toBe('x')
  for (const name of ['Console', 'com10', 'my con']) expect(await createScript(name, 'v2')).toBe(`${name}.ahk`)
})
