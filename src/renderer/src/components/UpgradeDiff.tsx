import { DiffEditor } from '@monaco-editor/react'
import type * as Monaco from 'monaco-editor/editor/editor.api'
import { useEffect, useRef, useState } from 'react'
import type { UpgradePreview } from '../../../shared/types'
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
  const editorRef = useRef<Monaco.editor.IStandaloneDiffEditor | null>(null)

  useEffect(() => {
    window.api.scripts
      .previewUpgrade(scriptId)
      .then(setPreview)
      .catch((e) => setError(String(e).replace(/^.*?Error: /, '')))
  }, [scriptId])

  const save = async () => {
    const code = editorRef.current?.getModifiedEditor().getValue() ?? preview?.after
    if (code === undefined) return
    setSaving(true)
    try {
      await window.api.scripts.applyUpgrade(scriptId, code)
      onClose(true)
    } catch (e) {
      setError(String(e).replace(/^.*?Error: /, ''))
      setSaving(false)
    }
  }

  return (
    <div className="flex h-screen flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
        <Button onClick={() => onClose(false)}>Cancel</Button>
        <h1 className="mr-auto font-semibold">Upgrade {scriptId} to v2</h1>
        <Button variant="primary" onClick={save} disabled={!preview || saving}>
          {saving ? 'Saving…' : 'Save as v2'}
        </Button>
      </header>

      <p className="bg-amber-50 px-4 py-1.5 text-xs text-amber-800">
        Left: your v1 code. Right: converted v2 (you can edit it). Lines with <code>; V1toV2:</code> are notes from the
        converter. It's a helper, not perfect, so check the right side before saving. Your v1 file is backed up to{' '}
        <code>scripts\backups</code> first.
      </p>

      {error && <p className="bg-red-50 px-4 py-2 text-sm whitespace-pre-wrap text-red-700">{error}</p>}
      {!preview && !error && <p className="p-6 text-slate-500">Converting…</p>}

      <div className="min-h-0 flex-1">
        {preview && (
          <DiffEditor
            language="ahk"
            theme="ahk-light"
            original={preview.before}
            modified={preview.after}
            onMount={(editor) => (editorRef.current = editor)}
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
  )
}
