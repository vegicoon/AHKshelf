import { shell } from 'electron'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { UpgradePreview } from '../shared/types'
import { findAhkExes } from './ahkExes'
import { resourcePath } from './resources'
import { checkV2Code, removeUnreachableReturns } from './checkV2'
import { getScriptsFolder, readScript, saveScript, scriptPath } from './scripts'
import { setVersionOverride } from './settings'

// v1 → v2 upgrade using the community converter bundled in resources/converter
// (see its README for the pinned version). Flow: preview → user checks the diff →
// apply (backup first). Nothing is overwritten without the user clicking Save.

const CHANGED =
  'This script was changed in another program, so nothing was saved. Press Cancel, then open the upgrade again.'

function converterFolder(): string {
  return resourcePath('converter')
}

/** Make sure the converted code says it's v2, so the badge and runner agree. */
function addRequiresV2(code: string): string {
  return /^\s*#Requires\s+AutoHotkey\s+v?2/im.test(code) ? code : `#Requires AutoHotkey v2.0\n${code}`
}

/** Convert a script to v2 in a temp file and return before/after. Doesn't touch the script. */
export async function previewUpgrade(id: string): Promise<UpgradePreview> {
  const exe = findAhkExes().v2
  if (!exe) throw new Error('AutoHotkey v2 is needed to run the converter, and it is not installed.')

  const before = await readScript(id)
  const temp = join(tmpdir(), `ahk-shelf-upgrade-${randomUUID()}`)
  const input = `${temp}-v1.ahk`
  const out = `${temp}-v2.ahk`
  const cli = join(converterFolder(), 'convert-cli.ahk')

  // Give the converter a UTF-8 copy with a BOM, so letters like é survive whatever the script's encoding
  await writeFile(input, `\uFEFF${before}`, 'utf8')
  const convert = new Promise<string>((resolve, reject) => {
    // cwd = converter folder: it reads its Converter.ini from there (shipped, so it never needs to write)
    const child = spawn(exe, ['/ErrorStdOut', cli, input, out], { windowsHide: true, cwd: converterFolder() })
    let err = ''
    child.stderr?.on('data', (d) => (err += d.toString()))
    child.stdout?.resume()
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('The converter took too long (over 60 seconds) and was stopped.'))
    }, 60_000)
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve(err)
      else reject(new Error(`The converter failed.\n${err.trim()}`.trim()))
    })
  })

  try {
    const stderr = await convert
    let after = await readFile(out, 'utf8')
    after = after.replace(/^﻿/, '') // converter writes a BOM; keep it out of the editor
    // Keep the file's line endings the same as before
    after = addRequiresV2(after.replace(/\r?\n/g, before.includes('\r\n') ? '\r\n' : '\n'))
    // Clean up what v2 would warn about every start, then show anything left before saving
    const folder = getScriptsFolder()
    const cleaned = await removeUnreachableReturns(after, folder)
    const check = await checkV2Code(cleaned.code, folder)
    return { before, after: cleaned.code, notes: stderr.trim(), removedReturns: cleaned.removed, check }
  } finally {
    await rm(input, { force: true })
    await rm(out, { force: true })
  }
}

/**
 * Save the upgraded code. Backs up the v1 original to scripts\backups first. Returns the backup path.
 * before: the v1 code the upgrade was made from. If the file changed since, nothing is saved.
 */
export async function applyUpgrade(id: string, newCode: string, before: string): Promise<string> {
  if ((await readScript(id)) !== before) {
    throw new Error(CHANGED)
  }
  const backups = join(getScriptsFolder(), 'backups')
  await mkdir(backups, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const base = join(backups, `${id.replace(/\.ahk$/i, '')}.v1-backup-${stamp}`)
  let backup = `${base}.ahk`
  for (let n = 2; ; n++) {
    try {
      await copyFile(scriptPath(id), backup, constants.COPYFILE_EXCL) // never replace an earlier backup
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      backup = `${base} (${n}).ahk`
    }
  }

  if (!(await saveScript(id, newCode, before))) throw new Error(CHANGED)
  await setVersionOverride(id, null) // it's v2 now; drop any old "v1" pick
  await tidyBackups(backups, id).catch(() => undefined) // the upgrade itself worked; tidying can wait
  return backup
}

const KEEP_BACKUPS = 10

/** Keep a script's 10 newest backups; older ones go to the Recycle Bin. */
async function tidyBackups(folder: string, id: string): Promise<void> {
  const start = `${id.replace(/\.ahk$/i, '')}.v1-backup-`.toLowerCase()
  const mine = (await readdir(folder)).filter((f) => f.toLowerCase().startsWith(start) && /\.ahk$/i.test(f))
  mine.sort().reverse() // the date and time are in the name, so this is newest first
  for (const old of mine.slice(KEEP_BACKUPS)) await shell.trashItem(join(folder, old))
}
