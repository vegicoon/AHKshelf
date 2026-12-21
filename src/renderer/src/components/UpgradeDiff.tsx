import { DiffEditor } from '@monaco-editor/react'
import type * as Monaco from 'monaco-editor/editor/editor.api'
import { useEffect, useRef, useState } from 'react'
import type { UpgradePreview, V2Check } from '../../../shared/types'
import { Button } from './ui/Button'

interface Props {
  scriptId: string
  onClose: (saved: boolean) => void
}

// v1 → v2 upgrade: shows the old code (left) next to the converted code (right).
// The right side can be edited. Nothing is saved until "Save as v2".
export function UpgradeDiff({ scriptId, onClose }: Props) {
  const [preview, setPreview] = useState<UpgradePreview | null>(null)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [check, setCheck] = useState<V2Check | null>(null)
  const [checking, setChecking] = useState(false)
  const editorRef = useRef<Monaco.editor.IStandaloneDiffEditor | null>(null)
  const checkTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => {
    window.api.scripts
      .previewUpgrade(scriptId)
      .then((p) => {
        setPreview(p)
        setCheck(p.check)
      })
      .catch((e) => setError(String(e).replace(/^.*?Error: /, '')))
    return () => {
      clearTimeout(checkTimer.current)
      window.api.scripts.setUnsaved(false)
    }
  }, [scriptId])

  // Re-check with AutoHotkey v2 a moment after the right side is edited
  const recheckSoon = () => {
    window.api.scripts.setUnsaved(true) // quitting asks first, an update waits
    clearTimeout(checkTimer.current)
    setChecking(true)
    checkTimer.current = setTimeout(async () => {
      const code = editorRef.current?.getModifiedEditor().getValue() ?? ''
      try {
        setCheck(await window.api.scripts.checkV2(code))
      } finally {
        setChecking(false)
      }
    }, 800)
  }

  const goToLine = (line: number) => {
    const ed = editorRef.current?.getModifiedEditor()
    if (!ed) return
    ed.revealLineInCenter(line)
    ed.setPosition({ lineNumber: line, column: 1 })
    ed.focus()
  }

  const save = async () => {
    if (!preview) return
    const code = editorRef.current?.getModifiedEditor().getValue() ?? preview.after
    setSaving(true)
    try {
      await window.api.scripts.applyUpgrade(scriptId, code, preview.before)
      onClose(true)
    } catch (e) {
      setError(String(e).replace(/^.*?Error: /, ''))
      setSaving(false)
    }
  }

  const cancel = () => {
    const code = editorRef.current?.getModifiedEditor().getValue()
    const edited = !!preview && code !== undefined && code !== preview.after
    if (edited && !window.confirm('You changed the v2 code. Leave without saving it?')) return
    onClose(false)
  }

  return (
    <div className="flex h-screen flex-col p-4">
      <div className="glass flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl">
      <header className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
        <Button onClick={cancel} disabled={saving}>Cancel</Button>
        <h1 className="mr-auto font-semibold text-white">Upgrade {scriptId} to v2</h1>
        <Button variant="primary" onClick={save} disabled={!preview || saving}>
          {saving ? 'Saving…' : 'Save as v2'}
        </Button>
      </header>

      <p className="border-b border-white/10 bg-amber-400/10 px-4 py-2 text-xs text-amber-200">
        Left: your v1 code. Right: converted v2 (you can edit it). Lines with <code>; V1toV2:</code> are notes from the
        converter. It's a helper, not perfect, so check the right side before saving. Your v1 file is backed up to{' '}
        <code>scripts\backups</code> first.
      </p>

      {preview && (
        <CheckPanel check={check} checking={checking} removedReturns={preview.removedReturns} onLine={goToLine} />
      )}

      {error && <p className="box-error m-3 whitespace-pre-wrap">{error}</p>}
      {!preview && !error && <p className="text-muted p-6">Converting…</p>}

      <div className="min-h-0 flex-1">
        {preview && (
          <DiffEditor
            language="ahk"
            theme="ahk-dark"
            original={preview.before}
            modified={preview.after}
            onMount={(editor) => {
              editorRef.current = editor
              editor.getModifiedEditor().onDidChangeModelContent(recheckSoon)
            }}
            options={{
              fontSize: 14,
              minimap: { enabled: false },
              automaticLayout: true,
              renderSideBySide: true,
              originalEditable: false,
              readOnly: false
            }}
          />
        )}
      </div>
      </div>
    </div>
  )
}

// What AutoHotkey v2 says about the right side, so problems show up before saving
function CheckPanel(props: {
  check: V2Check | null
  checking: boolean
  removedReturns: number
  onLine: (line: number) => void
}) {
  const { check, checking, removedReturns, onLine } = props
  const problems = check?.problems ?? []
  const hasError = problems.some((p) => p.kind === 'error')

  let headline: string
  let tone: string
  if (checking) {
    headline = 'Checking with AutoHotkey v2…'
    tone = 'text-slate-300'
  } else if (!check?.ran && !problems.length) {
    headline = "AutoHotkey v2 isn't installed, so the code couldn't be checked."
    tone = 'text-slate-300'
  } else if (!problems.length) {
    headline = '✓ AutoHotkey v2 check: no errors or warnings.'
    tone = 'bg-emerald-400/10 text-emerald-200'
  } else {
    const n = problems.length
    headline = hasError
      ? `✕ AutoHotkey v2 check: this won't run yet. Fix ${n === 1 ? 'this' : `these ${n}`} first:`
      : `⚠ AutoHotkey v2 check: ${n} warning${n === 1 ? '' : 's'} (it will run, but shows a warning box on start):`
    tone = hasError ? 'bg-red-500/10 text-red-200' : 'bg-amber-400/10 text-amber-200'
  }

  return (
    <div className={`border-b border-white/10 px-4 py-2 text-xs ${tone}`}>
      <p>
        {headline}
        {removedReturns > 0 && (
          <span className="ml-2 text-slate-400">
            (Took out {removedReturns} leftover <code>return</code> line{removedReturns === 1 ? '' : 's'} that could
            never run.)
          </span>
        )}
      </p>
      {!checking && problems.length > 0 && (
        <ul className="mt-1 max-h-24 list-none overflow-auto">
          {problems.map((p, i) => (
            <li key={i}>
              {p.line ? (
                <button className="mr-1 font-mono underline" onClick={() => onLine(p.line!)}>
                  Line {p.line}
                </button>
              ) : null}
              {p.kind === 'error' ? 'Error: ' : 'Warning: '}
              {p.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
