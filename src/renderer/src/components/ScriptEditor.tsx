import Editor from '@monaco-editor/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNotify } from '../notifications'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'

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
  const [conflict, setConflict] = useState(false) // changed in another program too: ask which one to keep
  const [restored, setRestored] = useState(false) // showing unsaved code from last time
  const { notify } = useNotify()

  useEffect(() => {
    const open = async () => {
      const now = await window.api.scripts.read(scriptId)
      const draft = await window.api.scripts.readDraft(scriptId)
      if (draft && draft.code !== now) {
        // Windows shut down (or the app crashed) before this was saved: carry on where you were
        savedCode.current = draft.base
        setCode(draft.code)
        setRestored(true)
      } else {
        savedCode.current = now
        setCode(now)
      }
    }
    open().catch((e) => setError(String(e)))
  }, [scriptId])

  /** Take the version that's in the file now. */
  const loadFile = useCallback(async (always = false) => {
    try {
      const now = await window.api.scripts.read(scriptId)
      if (now === savedCode.current && !always) return
      savedCode.current = now
      setCode(now)
      setRestored(false)
      setStatus('Changed in another program, so the new version was loaded')
      setError('')
    } catch (e) {
      setError(String(e).replace(/^.*?Error: /, ''))
    }
  }, [scriptId])

  // Back from another program (e.g. Notepad)? Show its changes, unless there are unsaved ones here:
  // then saving asks which version to keep.
  useEffect(() => {
    const onFocus = () => {
      if (code !== null && !dirty) loadFile()
    }
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [code, dirty, loadFile])

  const save = useCallback(async (overwrite = false) => {
    if (code === null || (code === savedCode.current && !overwrite)) return
    try {
      const saved = await window.api.scripts.save(scriptId, code, overwrite ? null : savedCode.current)
      setConflict(!saved)
      if (!saved) return
      savedCode.current = code
      setRestored(false)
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

  // Keep unsaved code on disk while typing, so a shutdown or crash can't lose it
  useEffect(() => {
    if (code === null) return
    if (!dirty) {
      window.api.scripts.removeDraft(scriptId).catch(() => undefined)
      return
    }
    const timer = setTimeout(() => {
      window.api.scripts.saveDraft(scriptId, { code, base: savedCode.current }).catch(() => undefined)
    }, 500)
    return () => clearTimeout(timer)
  }, [code, dirty, scriptId])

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
    window.api.scripts.removeDraft(scriptId).catch(() => undefined)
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
        <Button variant="primary" onClick={() => save()} disabled={!dirty}>
          Save (Ctrl+S)
        </Button>
      </header>

      {error && <p className="box-error m-3">{error}</p>}

      {restored && (
        <div className="box-warn m-3 flex items-center gap-3">
          <span className="flex-1">This is your unsaved code from last time. Save it to keep it.</span>
          <Button
            onClick={async () => {
              if (window.confirm('Throw away the unsaved code and open the saved version?')) {
                await loadFile(true)
                setStatus('Opened the saved version')
              }
            }}
            small
          >
            Open the saved version
          </Button>
        </div>
      )}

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

      {conflict && (
        <Dialog title="This script was changed somewhere else" onClose={() => setConflict(false)}>
          <p className="text-sm text-slate-300">
            Another program (like Notepad) changed <b>{scriptId}</b> while you were editing it here. Nothing is saved yet.
            Which version do you want to keep?
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button onClick={() => setConflict(false)} autoFocus>
              Go back
            </Button>
            <Button
              onClick={() => {
                setConflict(false)
                loadFile(true)
              }}
            >
              Keep the other one
            </Button>
            <Button variant="primary" onClick={() => save(true)}>
              Keep mine
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
