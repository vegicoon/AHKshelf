import type * as Monaco from 'monaco-editor/editor/editor.api'

// Basic AutoHotkey highlighting for both v1 and v2. Not perfect, just readable.
export function registerAhkLanguage(monaco: typeof Monaco): void {
  monaco.languages.register({ id: 'ahk', extensions: ['.ahk'] })

  monaco.languages.setLanguageConfiguration('ahk', {
    comments: { lineComment: ';', blockComment: ['/*', '*/'] },
    brackets: [
      ['{', '}'],
      ['[', ']'],
      ['(', ')']
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '(', close: ')' },
      { open: '"', close: '"' }
    ]
  })

  monaco.languages.setMonarchTokensProvider('ahk', {
    ignoreCase: true,
    keywords: [
      'if', 'else', 'return', 'loop', 'while', 'until', 'for', 'in', 'break', 'continue',
      'goto', 'gosub', 'global', 'local', 'static', 'class', 'extends', 'new', 'try',
      'catch', 'finally', 'throw', 'switch', 'case', 'default', 'and', 'or', 'not',
      'is', 'true', 'false', 'this', 'super', 'exitapp', 'reload'
    ],
    tokenizer: {
      root: [
        [/^\s*;.*$/, 'comment'],
        [/\s;.*$/, 'comment'],
        [/^\s*\/\*/, 'comment', '@blockComment'], // AutoHotkey only starts one at the beginning of a line
        [/^\s*#\w+/, 'keyword.directive'],
        // Hotstrings, e.g.  ::btw::by the way   or   :*:omw::   (before hotkeys, which also match the first ::)
        // The text it types is colored like a string, unless it's code ({ or an X option)
        [/^(\s*:[^:\s]*:.+?::)(\s*\{\s*)$/, ['type.hotkey', 'delimiter']],
        [/^\s*:[^:\s]*x[^:\s]*:.+?::/, 'type.hotkey'],
        [/^(\s*:[^:\s]*:.+?::)(.*)$/, ['type.hotkey', 'string']],
        // Hotkeys, e.g.  ^+u::   or   a & b::
        [/^\s*[^\s;:]+( & [^\s;:]+)?::/, 'type.hotkey'],
        [/%\w+%/, 'variable'],
        [/"([^"]|"")*"/, 'string'],
        [/'([^']|'')*'/, 'string'],
        [/\b0x[0-9a-f]+\b/, 'number'],
        [/\b\d+(\.\d+)?\b/, 'number'],
        [/[a-z_]\w*(?=\()/, 'function'],
        [/[a-z_]\w*/, { cases: { '@keywords': 'keyword', '@default': 'identifier' } }],
        [/:=|\.=|\+=|-=|\*=|\/=|=>|==|!=|<=|>=|&&|\|\|/, 'operator']
      ],
      blockComment: [
        [/\*\//, 'comment', '@pop'],
        [/./, 'comment']
      ]
    }
  })

  monaco.editor.defineTheme('ahk-light', {
    base: 'vs',
    inherit: true,
    rules: [
      { token: 'keyword.directive', foreground: '7c3aed' },
      { token: 'type.hotkey', foreground: 'c2410c', fontStyle: 'bold' },
      { token: 'function', foreground: '0369a1' },
      { token: 'variable', foreground: 'b45309' }
    ],
    colors: {}
  })

  // Dark theme that matches the app (step 9.4)
  monaco.editor.defineTheme('ahk-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '7c7394', fontStyle: 'italic' },
      { token: 'keyword.directive', foreground: 'c4b5fd' },
      { token: 'keyword', foreground: 'f0abfc' },
      { token: 'type.hotkey', foreground: 'fbbf24', fontStyle: 'bold' },
      { token: 'function', foreground: '7dd3fc' },
      { token: 'variable', foreground: 'fdba74' },
      { token: 'string', foreground: '86efac' },
      { token: 'number', foreground: 'f9a8d4' }
    ],
    colors: {
      'editor.background': '#140e22',
      'editor.lineHighlightBackground': '#ffffff0a',
      'editorLineNumber.foreground': '#5b5270',
      'editorLineNumber.activeForeground': '#c4b5fd',
      'editorGutter.background': '#140e22',
      'editor.selectionBackground': '#a78bfa40',
      'editorCursor.foreground': '#e9d5ff',
      'diffEditor.insertedTextBackground': '#34d39926',
      'diffEditor.removedTextBackground': '#f8717126',
      'diffEditor.insertedLineBackground': '#34d39914',
      'diffEditor.removedLineBackground': '#f8717114'
    }
  })
}
