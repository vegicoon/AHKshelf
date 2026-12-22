import { expect, test } from 'vitest'
import { detectVersion } from '../src/main/detectVersion'

// The rules are in PROJECT_GUIDE.md ("v1 vs v2 Rules")
test.each([
  // An explicit #Requires line wins
  ['v2', '#Requires says v2', '#Requires AutoHotkey v2.0\nMsgBox, Hi'],
  ['v1', '#Requires says v1', '#Requires AutoHotkey v1.1\nMsgBox("Hi")'],
  ['v1', '#Requires with a range', '#Requires AutoHotkey >=1.1.33 <2.0\nx=1'],
  ['v2', '#Requires with an operator', '#Requires AutoHotkey >=2.0\nx:=1'],
  ['unknown', '#Requires a version we do not know', '#Requires AutoHotkey v3.0\nMsgBox("x")'],
  // Comments don't count
  ['v2', 'v1 #Requires inside a comment', '/*\n#Requires AutoHotkey v1.1\n*/\nMsgBox("hi")\nf(x) => x'],
  ['v1', 'v2 #Requires inside a comment', '/*\n#Requires AutoHotkey v2.0\n*/\n#NoEnv\nMsgBox, hi'],
  // Text in quotes doesn't count
  ['v2', 'comment marks inside quotes', 'x := "a/*b"\nMsgBox("hi")\ny := "*/"\nMsgBox("yo")'],
  ['v2', 'semicolon inside quotes', 'MsgBox("a ; b")\nMsgBox("c ; d")'],
  ['v2', 'percent signs inside quotes', 'MsgBox(Format("{1}", "100%done%"))'],
  // Guessing from the code
  ['v1', 'v1 commands', '^j::\nSend, My text\nreturn'],
  ['v2', 'v2 function calls', '^j::MsgBox("x")\n^k::MsgBox("y")'],
  ['v2', 'hotstring text is not code', '::hi::Hello, you\n^j::MsgBox("x")'],
  // Not enough to go on: the app asks AutoHotkey itself
  ['unknown', 'only hotstrings', '::btw::by the way\n::omw::on my way'],
  ['unknown', 'empty file', '']
])('%s: %s', (version, _name, code) => {
  expect(detectVersion(code)).toBe(version)
})
