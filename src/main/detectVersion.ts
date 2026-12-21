import type { AhkVersion } from '../shared/types'

// Decide if a script is AHK v1 or v2. Rules are in PROJECT_GUIDE.md ("v1 vs v2 Rules").
export function detectVersion(code: string): AhkVersion {
  // 1 + 2: an explicit #Requires line wins
  const req = code.match(/^\s*#Requires\s+AutoHotkey\s+v?(\d)/im)
  if (req) return req[1] === '2' ? 'v2' : req[1] === '1' ? 'v1' : 'unknown'
  return guessFromSyntax(code)
}

/** 3 + 4: guess from syntax only (ignores #Requires). */
export function guessFromSyntax(code: string): AhkVersion {
  // Comments are removed first so they don't count.
  const lines = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/\r?\n/)
    .map((l) => l.replace(/(^|\s);.*$/, '').trim())
    .filter(Boolean)

  let v1 = 0
  let v2 = 0
  for (const line of lines) {
    const stmt = line.replace(/^[^\s]*::\s*/, '') // drop a leading hotkey like "F8::"
    if (/^#NoEnv\b|^#Persistent\b|^SetBatchLines\b/i.test(stmt)) v1 += 2
    if (/^If(WinExist|WinActive|WinNotExist|Equal|NotEqual|InString|Exist)\b/i.test(stmt)) v1 += 2
    if (/^[A-Za-z]+\s*,/.test(stmt)) v1 += 1 // command style: MsgBox, Hi   Run, "x"
    if (/%\w+%/.test(stmt)) v1 += 1 // %var%
    if (/^[A-Za-z_]\w*\(.*\)\s*$/.test(stmt)) v2 += 1 // function-call style: MsgBox("Hi")
    if (/=>/.test(stmt)) v2 += 2
    if (/::\s*\{\s*$/.test(line)) v2 += 1 // hotkey with a { block on the same line
  }

  if (v1 > v2) return 'v1'
  if (v2 > v1) return 'v2'
  return 'unknown' // 4: still unsure
}
