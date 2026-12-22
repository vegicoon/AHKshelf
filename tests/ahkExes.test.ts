import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { temp } from './tempApp'
import { findAhkExes, findIn, lastFoundAhk, useAhkFolder } from '../src/main/ahkExes'
import { loadSettings, saveAhkFolder, setRunAtStartup } from '../src/main/settings'

function fakeExe(...parts: string[]): string {
  const path = join(temp.root, ...parts)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, '')
  return path
}

beforeEach(() => {
  // Pretend usual places, so the result doesn't depend on this PC
  vi.stubEnv('AHK_SHELF_AHK_ROOT', '')
  vi.stubEnv('ProgramFiles', join(temp.root, 'pf'))
  vi.stubEnv('ProgramFiles(x86)', join(temp.root, 'pf86'))
  vi.stubEnv('LOCALAPPDATA', join(temp.root, 'local'))
})
afterEach(() => useAhkFolder(null))

test('the chosen folder comes first, and the usual places fill the gaps', () => {
  const v1 = fakeExe('pf', 'AutoHotkey', 'v1.1.37.02', 'AutoHotkeyU32.exe')
  const v2 = fakeExe('pf', 'AutoHotkey', 'v2', 'AutoHotkey32.exe')
  expect(findAhkExes()).toEqual({ v1, v2 })
  const mine = fakeExe('unzipped', 'AutoHotkey32.exe')
  useAhkFolder(dirname(mine))
  expect(findAhkExes()).toEqual({ v1, v2: mine })
  expect(lastFoundAhk().folder).toEqual({ path: dirname(mine), works: true })
})

test('a folder that went bad falls back to the usual places and says so', () => {
  const v2 = fakeExe('pf', 'AutoHotkey', 'v2', 'AutoHotkey32.exe')
  const mine = fakeExe('unzipped', 'AutoHotkey32.exe')
  useAhkFolder(dirname(mine))
  rmSync(dirname(mine), { recursive: true })
  expect(findAhkExes()).toEqual({ v1: null, v2 })
  expect(lastFoundAhk().folder?.works).toBe(false)
})

test('a folder without AutoHotkey gives nothing', () => {
  expect(findIn([temp.scripts])).toEqual({ v1: null, v2: null })
  expect(findIn([join(temp.root, 'not-there')])).toEqual({ v1: null, v2: null })
})

test('the last look is reused until the next look or another choice', () => {
  const mine = fakeExe('unzipped', 'AutoHotkey32.exe')
  useAhkFolder(dirname(mine))
  expect(lastFoundAhk().exes.v2).toBe(mine)
  rmSync(mine)
  expect(lastFoundAhk().exes.v2).toBe(mine) // no new look
  expect(findAhkExes().v2).toBe(null)
  expect(lastFoundAhk().exes.v2).toBe(null)
})

test('the test override wins over the chosen folder', () => {
  useAhkFolder(dirname(fakeExe('unzipped', 'AutoHotkey32.exe')))
  vi.stubEnv('AHK_SHELF_AHK_ROOT', join(temp.root, 'no-ahk'))
  expect(findAhkExes()).toEqual({ v1: null, v2: null })
})

test('the folder is saved next to the other settings, and removed on reset', async () => {
  await setRunAtStartup('a.ahk', true)
  await saveAhkFolder('D:\\ahk')
  expect((await loadSettings()).ahkFolder).toBe('D:\\ahk')
  await saveAhkFolder(null)
  expect(await loadSettings()).toEqual({ scripts: { 'a.ahk': { runAtStartup: true } } })
})
