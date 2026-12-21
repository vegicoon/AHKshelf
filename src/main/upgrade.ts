import { app } from 'electron'
import { spawn } from 'node:child_process'
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { UpgradePreview } from '../shared/types'
import { findAhkExes } from './ahkExes'
import { checkV2Code, removeUnreachableReturns } from './checkV2'
import { getScriptsFolder, readScript, saveScript, scriptPath } from './scripts'
import { setVersionOverride } from './settings'

// v1 → v2 upgrade using the community converter bundled in resources/converter
// (see its README for the pinned version). Flow: preview → user checks the diff →
// apply (backup first). Nothing is overwritten without the user clicking Save.

function converterFolder(): string {
  // Packaged app: step 10 (packaging) must copy resources/converter next to the app (extraResources)
  return app.isPackaged ? join(process.resourcesPath, 'converter') : join(app.getAppPath(), 'resources', 'converter')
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
  const out = join(tmpdir(), `ahk-canvas-upgrade-${Date.now()}.ahk`)
  const cli = join(converterFolder(), 'convert-cli.ahk')

  const stderr = await new Promise<string>((resolve, reject) => {
    // cwd = converter folder: it reads its Converter.ini from there (shipped, so it never needs to write)
    const child = spawn(exe, ['/ErrorStdOut', cli, scriptPath(id), out], { windowsHide: true, cwd: converterFolder() })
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
    await rm(out, { force: true })
  }
}

/** Save the upgraded code. Backs up the v1 original to scripts\backups first. Returns the backup path. */
export async function applyUpgrade(id: string, newCode: string): Promise<string> {
  const backups = join(getScriptsFolder(), 'backups')
  await mkdir(backups, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')
  const backup = join(backups, `${id.replace(/\.ahk$/i, '')}.v1-backup-${stamp}.ahk`)
  await copyFile(scriptPath(id), backup)

  await saveScript(id, newCode)
  await setVersionOverride(id, null) // it's v2 now; drop any old "v1" pick
  return backup
}
