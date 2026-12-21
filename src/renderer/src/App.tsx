import { useCallback, useEffect, useState } from 'react'
import type { ScriptList } from '../../shared/types'
import { NewScriptDialog } from './components/NewScriptDialog'
import { ScriptCard } from './components/ScriptCard'
import { ScriptEditor } from './components/ScriptEditor'
import { Button } from './components/ui/Button'

export default function App() {
  const [list, setList] = useState<ScriptList | null>(null)
  const [error, setError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null) // script open in the editor
  const [showNew, setShowNew] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setList(await window.api.scripts.list())
      setError('')
    } catch (e) {
      setError(String(e))
    }
  }, [])

  // Load on start, and re-read when the window gets focus
  // (scripts may be edited outside the app).
  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])

  if (editingId) {
    return (
      <ScriptEditor
        scriptId={editingId}
        onClose={() => {
          setEditingId(null)
          refresh()
        }}
      />
    )
  }

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto text-2xl font-bold">AHK Canvas</h1>
        <Button variant="primary" onClick={() => setShowNew(true)}>
          + New script
        </Button>
        <Button onClick={refresh}>Refresh</Button>
        <Button onClick={() => window.api.scripts.openFolder()}>Open scripts folder</Button>
      </header>

      {error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {list && list.scripts.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-300 p-10 text-center text-slate-500">
          <p className="font-medium">No scripts yet.</p>
          <p className="mt-1 text-sm">
            Click <b>+ New script</b>, or put <code>.ahk</code> files in <code>{list.folder}</code>
          </p>
        </div>
      )}

      {list && list.scripts.length > 0 && (
        <>
          <p className="mb-3 text-sm text-slate-500">
            {list.scripts.length} script{list.scripts.length === 1 ? '' : 's'} in {list.folder}
          </p>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4">
            {list.scripts.map((s) => (
              <ScriptCard key={s.id} script={s} onOpen={() => setEditingId(s.id)} />
            ))}
          </div>
        </>
      )}

      {showNew && (
        <NewScriptDialog
          onCancel={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false)
            setEditingId(id)
          }}
        />
      )}
    </main>
  )
}
