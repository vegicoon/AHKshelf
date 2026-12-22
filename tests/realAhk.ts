import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, vi } from 'vitest'
import { temp } from './tempApp'
import { findIn } from '../src/main/ahkExes'

// For tests that really start AutoHotkey, on harmless scripts in the test's own empty folder.
// It uses the AutoHotkey on this PC, or the folder in AHK_FOR_TESTS (GitHub's check sets that).
// Not installed: these tests are skipped. On GitHub that's an error, so they can't go missing unnoticed.

const root = process.env['AHK_FOR_TESTS'] || join(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'AutoHotkey')
const found = findIn([root])
export const hasAhk = !!(found.v1 && found.v2)
if (!hasAhk && process.env['CI']) throw new Error(`AutoHotkey v1 and v2 aren't both in ${root}`)

// Not the real app, so say where the files that ship with it are
vi.mock('../src/main/resources', () => ({
  resourcePath: (...parts: string[]) => join(process.cwd(), 'resources', ...parts)
}))

beforeEach(() => {
  if (hasAhk) vi.stubEnv('AHK_SHELF_AHK_ROOT', root)
  mkdirSync(temp.scripts, { recursive: true })
})

export const put = (id: string, code: string) => writeFileSync(join(temp.scripts, id), code)
