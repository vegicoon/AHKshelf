import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, vi } from 'vitest'

// Import this first in a test that touches files. Every test gets its own empty folder,
// so nothing here can reach real scripts or settings.

// A test that forgets an env var must fail, not find a real folder
vi.mock('electron', () => ({
  app: {
    get isPackaged(): boolean {
      throw new Error('Tests must not use the real app folders')
    },
    getPath: () => {
      throw new Error('Tests must not use the real app folders')
    }
  }
}))

export const temp = { root: '', scripts: '', settings: '' }

beforeEach(() => {
  // The full path: on GitHub, Windows gives a short one (C:\Users\RUNNER~1), and AutoHotkey reports the full one
  temp.root = realpathSync.native(mkdtempSync(join(tmpdir(), 'ahk-shelf-test-')))
  temp.scripts = join(temp.root, 'scripts')
  temp.settings = join(temp.root, 'settings.json')
  mkdirSync(temp.scripts)
  mkdirSync(join(temp.root, 'no-ahk'))
  vi.stubEnv('AHK_SHELF_SCRIPTS', temp.scripts)
  vi.stubEnv('AHK_SHELF_SETTINGS', temp.settings)
  vi.stubEnv('AHK_SHELF_AHK_ROOT', join(temp.root, 'no-ahk')) // same result with or without AutoHotkey installed
})

afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(temp.root, { recursive: true, force: true })
})
