import Editor from '@monaco-editor/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNotify } from '../notifications'
import { Button } from './ui/Button'

interface Props {
  scriptId: string
  onClose: () => void
}

// Full-page editor for one script. Ctrl+S saves.
export function ScriptEditor({ scriptId, onClose }: Props) {
  const [code, setCode] = useState<string | null>(null)
  const savedCode = useRef('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const dirty = code !== null && code !== savedCode.current
  const { notify } = useNotify()

  useEffect(() => {
    window.api.scripts
      .read(scriptId)
      .then((c) => {
        savedCode.current = c
        setCode(c)
      })
      .catch((e) => setError(String(e)))
  }, [scriptId])

  const save = useCallback(async () => {
    if (code === null) return
    try {
      await window.api.scripts.save(scriptId, code)
      savedCode.current = code
      setStatus(`Saved at ${new Date().toLocaleTimeString()}`)
      setError('')
      notify('success', `Saved ${scriptId}`)
    } catch (e) {
      setError(String(e))
      notify('error', `Couldn't save ${scriptId}: ${String(e).replace(/^.*?Error: /, '')}`)
    }
  }, [code, scriptId, notify])

  // Quitting or updating asks first / waits while there are unsaved changes
  useEffect(() => {
    window.api.scripts.setUnsaved(dirty)
    return () => void window.api.scripts.setUnsaved(false)
  }, [dirty])

  // Ctrl+S anywhere on the page
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [save])

  const back = () => {
    if (dirty && !window.confirm('You have unsaved changes. Leave without saving?')) return
    onClose()
  }

  return (
    <div className="flex h-screen flex-col p-4">
      <div className="glass flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl">
      <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3">
        <Button onClick={back}>← Back</Button>
        <h1 className="truncate font-semibold text-white">
          {scriptId}
          {dirty && <span className="ml-1 text-fuchsia-400">●</span>}
        </h1>
        <span className="text-muted mr-auto text-xs">{dirty ? 'Unsaved changes' : status}</span>
        <Button variant="primary" onClick={save} disabled={!dirty}>
          Save (Ctrl+S)
        </Button>
      </header>

      {error && <p className="box-error m-3">{error}</p>}

      <div className="min-h-0 flex-1">
        {code !== null && (
          <Editor
            language="ahk"
            theme="ahk-dark"
            value={code}
            onChange={(v) => setCode(v ?? '')}
            options={{
              fontSize: 14,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 4
            }}
          />
        )}
      </div>
      </div>
    </div>
  )
}
