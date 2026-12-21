import { app } from 'electron'
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import type { Draft } from '../shared/types'
import { scriptPath } from './scripts'
import { writeFileSafely } from './textFiles'

// Unsaved code from the editor, kept on disk while you type. If Windows shuts down or the app
// crashes, the editor picks it up again. One file per script, in the "drafts" folder next to settings.json.

const folder = (): string => join(app.getPath('userData'), 'drafts')

function draftPath(id: string): string {
  scriptPath(id) // throws if it isn't a plain "name.ahk"
  return join(folder(), `${id}.json`)
}

let stopped = false // the user chose "Quit without saving"

// One at a time, so a late save can't bring back a draft that was just removed
let last: Promise<unknown> = Promise.resolve()
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const result = last.then(job)
  last = result.catch(() => undefined)
  return result
}

export function saveDraft(id: string, draft: Draft): Promise<void> {
  return inLine(async () => {
    if (stopped) return
    await mkdir(folder(), { recursive: true })
    await writeFileSafely(draftPath(id), JSON.stringify(draft))
  })
}

export function removeDraft(id: string): Promise<void> {
  return inLine(() => rm(draftPath(id), { force: true }))
}

/** The unsaved code from last time, or null. */
export function readDraft(id: string): Promise<Draft | null> {
  return inLine(async () => {
    try {
      const d = JSON.parse(await readFile(draftPath(id), 'utf8')) as Partial<Draft>
      if (typeof d.code !== 'string' || typeof d.base !== 'string') return null
      return { code: d.code, base: d.base }
    } catch {
      return null
    }
  })
}

/** IDs of all scripts with unsaved code from last time. */
export async function listDrafts(): Promise<string[]> {
  const files = await readdir(folder()).catch(() => [])
  return files.filter((f) => /\.ahk\.json$/i.test(f)).map((f) => f.slice(0, -'.json'.length))
}

/** "Quit without saving": throw them all away, and write no new ones. */
export async function dropDrafts(): Promise<void> {
  stopped = true
  await inLine(() => rm(folder(), { recursive: true, force: true }))
}
