import type { AhkVersion } from '../shared/types'

// Decide if a script is AHK v1 or v2. Rules are in PROJECT_GUIDE.md ("v1 vs v2 Rules").
export function detectVersion(code: string): AhkVersion {
  const lines = codeLines(code)
  // 1 + 2: an explicit #Requires line wins
  for (const line of lines) {
    const req = line.match(/^#Requires\s+AutoHotkey\s+(.*)$/i)
    if (req) return requiredVersion(req[1])
  }
  return guess(lines)
}

/** 3 + 4: guess from syntax only (ignores #Requires). */
export function guessFromSyntax(code: string): AhkVersion {
  return guess(codeLines(code))
}

/** "v2.0" → v2, ">=1.1.33 <2.0" → v1, "<2.0" → v1, "v3" → unknown. Bitness ("64-bit") is skipped. */
function requiredVersion(text: string): AhkVersion {
  const m = text.match(/(?:^|\s)([<>=]*)\s*v?(\d+)(?!\d|-bit)/i)
  if (!m) return 'unknown'
  if (m[2] === '1' || (m[2] === '2' && m[1] === '<')) return 'v1'
  return m[2] === '2' ? 'v2' : 'unknown'
}

/** The lines that are real code: no comments, no blank lines, and quoted text emptied so it doesn't count. */
function codeLines(code: string): string[] {
  const out: string[] = []
  let inComment = false
  for (const raw of code.split(/\r?\n/)) {
    const trimmed = raw.trim()
    // AHK block comments only start at the beginning of a line, so "C:\x/*.txt" isn't one
    if (inComment || trimmed.startsWith('/*')) {
      inComment = !(trimmed.startsWith('*/') || trimmed.endsWith('*/'))
      continue
    }
    const line = raw
      .replace(/"[^"]*"/g, '""')
      .replace(/(^|[\s(,:=[])'[^']*'(?=$|[\s),.\]])/g, "$1''") // v2 also has 'text'; leave apostrophes like don't alone
      .replace(/(^|\s);.*$/, '')
      .trim()
    if (line) out.push(line)
  }
  return out
}

function guess(lines: string[]): AhkVersion {
  let v1 = 0
  let v2 = 0
  for (const line of lines) {
    // Hotstring ("::btw::by the way"): what follows is plain text, unless it has the X (execute) option
    const hotstring = line.match(/^:([^:]*):.+?::(.*)$/)
    if (hotstring && !/x/i.test(hotstring[1]) && hotstring[2].trim() !== '{') continue

    const stmt = hotstring ? hotstring[2].trim() : line.replace(/^[^\s]*::\s*/, '') // drop a leading hotkey like "F8::"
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
