import { useCallback, useEffect, useState } from 'react'
import type { RunnerState, Script, ScriptList } from '../../shared/types'
import { NewScriptDialog } from './components/NewScriptDialog'
import { ScriptCard } from './components/ScriptCard'
import { ScriptEditor } from './components/ScriptEditor'
import { SettingsDialog } from './components/SettingsDialog'
import { UpgradeDiff } from './components/UpgradeDiff'
import { Button } from './components/ui/Button'
import { Dialog } from './components/ui/Dialog'

export default function App() {
  const [list, setList] = useState<ScriptList | null>(null)
  const [error, setError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null) // script open in the editor
  const [showNew, setShowNew] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [upgradingId, setUpgradingId] = useState<string | null>(null) // v1 script being upgraded
  const [notice, setNotice] = useState('') // short success message
  const [deletingId, setDeletingId] = useState<string | null>(null) // asking "are you sure?"
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [runner, setRunner] = useState<RunnerState | null>(null) // what's running

  // Get runner state now, then listen for changes (a script may stop or crash by itself)
  useEffect(() => {
    window.api.runner.state().then(setRunner)
    return window.api.runner.onChange(setRunner)
  }, [])

  const toggleScript = async (id: string, on: boolean) => {
    setRunner(on ? await window.api.runner.start(id) : await window.api.runner.stop(id))
  }

  // Why a card's switch is off-limits (undefined = it can start)
  const blockedReason = (s: Script): string | undefined => {
    if (!runner) return undefined
    if (s.version === 'unknown') return "Can't tell if this is v1 or v2. Pick one on the ? badge."
    if (s.version === 'v1' && !runner.exes.v1) return "AutoHotkey v1 is not installed, so this v1 script can't run."
    if (s.version === 'v2' && !runner.exes.v2) return "AutoHotkey v2 is not installed, so this v2 script can't run."
    return undefined
  }

  const setRunAtStartup = async (id: string, on: boolean) => {
    await window.api.scripts.setRunAtStartup(id, on)
    refresh()
  }

  const setVersion = async (id: string, version: 'v1' | 'v2' | null) => {
    await window.api.scripts.setVersion(id, version)
    refresh()
  }

  const refresh = useCallback(async () => {
    try {
      setList(await window.api.scripts.list())
      setRunner(await window.api.runner.state()) // re-checks installed AHK versions too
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

  const deleteScript = async () => {
    if (!deletingId) return
    setDeleteBusy(true)
    try {
      await window.api.scripts.delete(deletingId)
      setNotice(`${deletingId} was moved to the Recycle Bin.`)
    } catch (e) {
      setError(`Couldn't delete ${deletingId}: ${String(e).replace(/^.*?Error: /, '')}`)
    } finally {
      setDeleteBusy(false)
      setDeletingId(null)
      refresh()
    }
  }

  if (upgradingId) {
    return (
      <UpgradeDiff
        scriptId={upgradingId}
        onClose={(saved) => {
          if (saved) setNotice(`${upgradingId} is now v2. The v1 original was saved in scripts\\backups.`)
          setUpgradingId(null)
          refresh()
        }}
      />
    )
  }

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
        <Button onClick={() => setShowSettings(true)}>Settings</Button>
      </header>

      {error && <p className="mb-4 rounded-md bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {notice && (
        <p className="mb-4 flex items-center rounded-md bg-green-50 p-3 text-sm text-green-800">
          <span className="flex-1">{notice}</span>
          <button type="button" onClick={() => setNotice('')} aria-label="Dismiss" className="px-2">
            ✕
          </button>
        </p>
      )}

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
              <ScriptCard
                key={s.id}
                script={s}
                running={!!runner?.running.includes(s.id)}
                edited={!!runner?.edited.includes(s.id)}
                error={runner?.errors[s.id]}
                blocked={blockedReason(s)}
                onOpen={() => setEditingId(s.id)}
                onToggle={(on) => toggleScript(s.id, on)}
                onRestart={async () => setRunner(await window.api.runner.restart(s.id))}
                onVersionChange={(v) => setVersion(s.id, v)}
                onRunAtStartupChange={(on) => setRunAtStartup(s.id, on)}
                onUpgrade={() => setUpgradingId(s.id)}
                onDelete={() => setDeletingId(s.id)}
              />
            ))}
          </div>
        </>
      )}

      {deletingId && (
        <Dialog title={`Delete ${deletingId}?`} onClose={() => !deleteBusy && setDeletingId(null)}>
          <p className="text-sm text-slate-600">
            It goes to the <b>Recycle Bin</b>, so you can get it back from there.
            {runner?.running.includes(deletingId) && ' It is running, so it will be stopped first.'}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setDeletingId(null)} disabled={deleteBusy} autoFocus>
              Cancel
            </Button>
            <Button variant="danger" onClick={deleteScript} disabled={deleteBusy}>
              {deleteBusy ? 'Deleting…' : 'Delete'}
            </Button>
          </div>
        </Dialog>
      )}

      {showSettings && <SettingsDialog exes={runner?.exes} onClose={() => setShowSettings(false)} />}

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
