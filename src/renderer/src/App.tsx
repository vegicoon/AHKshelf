import { useCallback, useEffect, useRef, useState } from 'react'
import type { RunnerState, Script, ScriptList } from '../../shared/types'
import { NewScriptDialog } from './components/NewScriptDialog'
import { ScriptCard } from './components/ScriptCard'
import { ScriptEditor } from './components/ScriptEditor'
import { SettingsDialog } from './components/SettingsDialog'
import { UpgradeDiff } from './components/UpgradeDiff'
import { Button } from './components/ui/Button'
import { Dialog } from './components/ui/Dialog'
import { NotificationBell, useNotify } from './notifications'

export default function App() {
  const [list, setList] = useState<ScriptList | null>(null)
  const [error, setError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null) // script open in the editor
  const [showNew, setShowNew] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [upgradingId, setUpgradingId] = useState<string | null>(null) // v1 script being upgraded
  const [deletingId, setDeletingId] = useState<string | null>(null) // asking "are you sure?"
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [runner, setRunner] = useState<RunnerState | null>(null) // what's running
  const { notify } = useNotify()

  // Get runner state now, then listen for changes (a script may stop or crash by itself)
  useEffect(() => {
    window.api.runner.state().then(setRunner)
    return window.api.runner.onChange(setRunner)
  }, [])

  // A new script error (e.g. it crashed, or AHK isn't installed) also goes to notifications
  const seenErrors = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!runner) return
    for (const [id, msg] of Object.entries(runner.errors)) {
      if (seenErrors.current[id] !== msg) notify('error', `${id}: ${msg}`)
    }
    seenErrors.current = runner.errors
  }, [runner, notify])

  const toggleScript = async (id: string, on: boolean) => {
    // The switch itself shows on/off; problems arrive as error notifications (above)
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

  // Quiet reload (on start, on window focus, after changes). Returns the list, or null if it failed.
  const refresh = useCallback(async (): Promise<ScriptList | null> => {
    try {
      const l = await window.api.scripts.list()
      setList(l)
      setRunner(await window.api.runner.state()) // re-checks installed AHK versions too
      setError('')
      return l
    } catch (e) {
      setError(String(e))
      return null
    }
  }, [])

  // The Refresh button: same reload, but says that it happened (step 9.6)
  const refreshButton = async () => {
    const l = await refresh()
    if (l) notify('success', `Refreshed: ${l.scripts.length} script${l.scripts.length === 1 ? '' : 's'} found.`)
    else notify('error', "Refresh failed. See the message at the top.")
  }

  // Load on start, and re-read when the window gets focus
  // (scripts may be edited outside the app).
  useEffect(() => {
    refresh()
    const onFocus = () => void refresh()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [refresh])

  const deleteScript = async () => {
    if (!deletingId) return
    setDeleteBusy(true)
    try {
      await window.api.scripts.delete(deletingId)
      notify('success', `${deletingId} was moved to the Recycle Bin.`)
    } catch (e) {
      notify('error', `Couldn't delete ${deletingId}: ${String(e).replace(/^.*?Error: /, '')}`)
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
          if (saved) notify('success', `${upgradingId} is now v2. The v1 original was saved in scripts\\backups.`)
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
        <Button onClick={refreshButton}>Refresh</Button>
        <Button onClick={() => window.api.scripts.openFolder()}>Open scripts folder</Button>
        <Button onClick={() => setShowSettings(true)}>Settings</Button>
        <NotificationBell />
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
            notify('success', `Created ${id}`)
            setEditingId(id)
          }}
        />
      )}
    </main>
  )
}
