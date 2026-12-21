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
        [/\/\*/, 'comment', '@blockComment'],
        [/^\s*#\w+/, 'keyword.directive'],
        // Hotkeys and hotstrings, e.g.  ^+u::   or   ::btw::
        [/^\s*[^\s;:]*::/, 'type.hotkey'],
        [/^\s*:[^:]*:[^:]+::/, 'type.hotkey'],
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
}
