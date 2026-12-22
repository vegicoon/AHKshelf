import { shell } from 'electron'
import { constants } from 'node:fs'
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { getScriptsFolder, scriptPath } from './scripts'

// Copies of a script from before a big change, in scripts\backups.

/** What the backup was made for. It's part of the file name. */
export type BackupKind = 'v1-backup' | 'before-claude'

const KEEP_BACKUPS = 10

const nameStart = (id: string, kind: BackupKind) => `${id.replace(/\.ahk$/i, '')}.${kind}-`

/** Copy the script as it is now. Never replaces an earlier backup. Returns the backup's path. */
export async function backUp(id: string, kind: BackupKind): Promise<string> {
  const folder = join(getScriptsFolder(), 'backups')
  await mkdir(folder, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const base = join(folder, nameStart(id, kind) + stamp)
  let backup = `${base}.ahk`
  for (let n = 2; ; n++) {
    try {
      await copyFile(scriptPath(id), backup, constants.COPYFILE_EXCL)
      return backup
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      backup = `${base} (${n}).ahk`
    }
  }
}

/** Keep a script's 10 newest backups of this kind; older ones go to the Recycle Bin. */
export async function tidyBackups(id: string, kind: BackupKind): Promise<void> {
  const folder = join(getScriptsFolder(), 'backups')
  const start = nameStart(id, kind).toLowerCase()
  const mine = (await readdir(folder)).filter((f) => f.toLowerCase().startsWith(start) && /\.ahk$/i.test(f))
  mine.sort().reverse() // the date and time are in the name, so this is newest first
  for (const old of mine.slice(KEEP_BACKUPS)) await shell.trashItem(join(folder, old))
}
