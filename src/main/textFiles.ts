import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { open, readFile, realpath, rename, rm } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

// Safe reading and writing of text files (scripts, settings.json).
// - Reading: older AHK scripts aren't always UTF-8, so work out the encoding first.
// - Writing: never leave a half-written file behind.

const BOM = '\uFEFF' // invisible mark at the start of a file that says "this is UTF-8 / UTF-16"

let ansi: TextDecoder | undefined

/** The PC's old-style ("ANSI") encoding, e.g. windows-1252. Used by older scripts without a BOM. */
function ansiDecoder(): TextDecoder {
  if (ansi) return ansi
  let label = 'windows-1252'
  try {
    const out = execFileSync(
      join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'reg.exe'),
      ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Nls\\CodePage', '/v', 'ACP'],
      { encoding: 'utf8', windowsHide: true, timeout: 5000 }
    )
    const page = out.match(/ACP\s+REG_SZ\s+(\d+)/)?.[1] ?? '1252'
    const eastAsian: Record<string, string> = { '932': 'shift_jis', '936': 'gbk', '949': 'euc-kr', '950': 'big5' }
    if (page !== '65001') label = eastAsian[page] ?? `windows-${page}` // 65001 = UTF-8, no help here
    ansi = new TextDecoder(label)
  } catch {
    ansi = new TextDecoder('windows-1252')
  }
  return ansi
}

const isUtf16 = (b: Buffer) => b[0] === 0xff && b[1] === 0xfe
const hasUtf8Bom = (b: Buffer) => b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf

/** Bytes → text, without the BOM. */
function decode(bytes: Buffer): string {
  if (isUtf16(bytes)) return bytes.subarray(2).toString('utf16le')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes) // fatal = throw if it isn't UTF-8
  } catch {
    return ansiDecoder().decode(bytes)
  }
}

export async function readText(path: string): Promise<string> {
  return decode(await readFile(path))
}

/** Bytes for a brand-new script: UTF-8, with a BOM if it has letters like é (see saveText). */
export function newFileBytes(text: string): Buffer {
  const clean = text.startsWith(BOM) ? text.slice(1) : text
  return Buffer.from((/[^\x00-\x7f]/.test(clean) ? BOM : '') + clean, 'utf8')
}

/**
 * Save script code over an existing file.
 * UTF-16 files stay UTF-16. Everything else becomes UTF-8, with a BOM if it had one or has
 * letters like é or “: without the BOM, AHK v1 shows those wrong. (v2 is fine either way.)
 */
export async function saveText(path: string, text: string): Promise<void> {
  const old = await readFile(path) // throws if the file is gone
  const clean = text.startsWith(BOM) ? text.slice(1) : text
  if (isUtf16(old)) return writeFileSafely(path, Buffer.from(BOM + clean, 'utf16le'))
  const needsBom = hasUtf8Bom(old) || /[^\x00-\x7f]/.test(clean)
  return writeFileSafely(path, Buffer.from((needsBom ? BOM : '') + clean, 'utf8'))
}

/**
 * Write a file so it's always either the old version or the new one, never half of it:
 * write a temp file next to it, then swap it in. If anything fails, the old file is untouched.
 */
export async function writeFileSafely(path: string, data: Buffer | string): Promise<void> {
  const target = await realpath(path).catch(() => path) // a link: replace the real file, not the link
  const temp = join(dirname(target), `.${basename(target)}.${randomUUID().slice(0, 8)}.tmp`)
  try {
    const file = await open(temp, 'wx')
    try {
      await file.writeFile(data)
      await file.sync() // really on the disk before we swap
    } finally {
      await file.close()
    }
    await swapIn(temp, target)
  } catch (e) {
    await rm(temp, { force: true }).catch(() => undefined)
    throw e
  }
}

/** Rename over the old file. Virus scanners and editors can hold it for a moment, so try for ~1.5 s. */
async function swapIn(temp: string, target: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await rename(temp, target)
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code ?? ''
      if (attempt >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(code)) throw e
      await new Promise((r) => setTimeout(r, attempt * 100))
    }
  }
}
