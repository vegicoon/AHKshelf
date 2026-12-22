import { useCallback, useEffect, useRef, useState } from 'react'
import type { ImportCheck, RunnerState, Script, ScriptList, UpdateState } from '../../shared/types'
import { errorText } from './errorText'
import { NewScriptDialog } from './components/NewScriptDialog'
import { ScriptCard } from './components/ScriptCard'
import { ScriptEditor } from './components/ScriptEditor'
import { SettingsDialog } from './components/SettingsDialog'
import { UpgradeDiff } from './components/UpgradeDiff'
import { Button } from './components/ui/Button'
import { Dialog } from './components/ui/Dialog'
import { NotificationBell, useNotify } from './notifications'

type Filter = 'all' | 'running' | 'startup' // sidebar choice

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
  const [filter, setFilter] = useState<Filter>('all')
  const [importAsk, setImportAsk] = useState<{ paths: string[]; check: ImportCheck } | null>(null) // name clashes
  const [dragging, setDragging] = useState(false) // files dragged over the window
  const { notify } = useNotify()

  // Run an action; if it fails, say so (instead of nothing happening)
  const attempt = useCallback(
    async (failed: string, action: () => Promise<unknown>) => {
      try {
        await action()
      } catch (e) {
        notify('error', `${failed}: ${errorText(e)}`)
      }
    },
    [notify]
  )
  const openWebsite = () => attempt("Couldn't open autohotkey.com", () => window.api.app.openAhkWebsite())

  // Get runner state now, then listen for changes (a script may stop or crash by itself)
  useEffect(() => {
    window.api.runner.state().then(setRunner)
    return window.api.runner.onChange(setRunner)
  }, [])

  // Once per launch: say if an AutoHotkey version is missing (step 10)
  const ahkChecked = useRef(false)
  useEffect(() => {
    if (!runner || ahkChecked.current) return
    ahkChecked.current = true
    const missing = [!runner.exes.v1 && 'v1', !runner.exes.v2 && 'v2'].filter(Boolean)
    if (missing.length) {
      notify(
        'error',
        `AutoHotkey ${missing.join(' and ')} ${missing.length > 1 ? "aren't" : "isn't"} installed, so ${
          missing.length > 1 ? 'those' : missing[0]
        } scripts can't run. Get it from autohotkey.com and press Refresh, or choose its folder in Settings if you already have it.`,
        { label: 'Open autohotkey.com', run: openWebsite }
      )
    }
  }, [runner, notify])

  // Updates (installed app only): "Update available" lands in the bell with a button
  const [version, setVersionText] = useState('')
  useEffect(() => {
    window.api.app.version().then(setVersionText)
    let last = ''
    const onUpdate = (u: UpdateState) => {
      const key = `${u.status}:${u.version}:${!!u.waiting}`
      if (key === last) return
      last = key
      if (u.status === 'available') {
        notify('info', `Update available: AHK Shelf ${u.version}.`, {
          label: 'Download and restart',
          run: () => void window.api.update.download().catch(() => undefined) // a failure arrives as status "error"
        })
      } else if (u.status === 'downloading' && u.percent === 0) {
        notify('info', `Downloading ${u.version}… AHK Shelf restarts by itself when it's done.`)
      } else if (u.waiting) {
        notify('info', `AHK Shelf ${u.version} is ready. You have unsaved changes, so it restarts right after you save them.`)
      } else if (u.status === 'error') {
        notify('error', `The update didn't download: ${u.message ?? 'unknown error'}`, {
          label: 'Try again',
          run: () => void window.api.update.download().catch(() => undefined) // a failure arrives as status "error"
        })
      }
    }
    window.api.update.state().then(onUpdate)
    return window.api.update.onChange(onUpdate)
  }, [notify])

  // A new script error (e.g. it crashed, or AHK isn't installed) also goes to notifications
  const seenErrors = useRef<Record<string, string>>({})
  useEffect(() => {
    if (!runner) return
    for (const [id, msg] of Object.entries(runner.errors)) {
      if (seenErrors.current[id] !== msg) notify('error', `${id}: ${msg}`)
    }
    seenErrors.current = runner.errors
  }, [runner, notify])

  // Unsaved code left over from a shutdown or crash: say so once per launch
  useEffect(() => {
    window.api.scripts
      .listDrafts()
      .then((ids) => {
        for (const id of ids) {
          notify('info', `${id} has unsaved code from last time.`, { label: 'Open it', run: () => setEditingId((open) => open ?? id) })
        }
      })
      .catch(() => undefined)
  }, [notify])

  // Claude added or changed a script (Claude connector): show it, and say so
  useEffect(
    () =>
      window.api.claude.onChange(({ id, action }) => {
        refresh()
        const text =
          action === 'created' ? `Claude added ${id}. Have a look, then switch it on.` : `Claude changed ${id}. The old version is in scripts\\backups.`
        notify('success', text, { label: 'Open it', run: () => setEditingId((open) => open ?? id) })
      }),
    [notify] // refresh never changes
  )

  // The switch itself shows on/off; a script's own problems arrive as error notifications (above)
  const toggleScript = (id: string, on: boolean) =>
    attempt(`Couldn't ${on ? 'start' : 'stop'} ${id}`, async () =>
      setRunner(on ? await window.api.runner.start(id) : await window.api.runner.stop(id))
    )

  // Why a card's switch is off-limits (undefined = it can start)
  const blockedReason = (s: Script): string | undefined => {
    if (!runner) return undefined
    if (s.version === 'unknown') return "Can't tell if this is v1 or v2. Pick one on the ? badge."
    if (runner.exes[s.version]) return undefined
    return runner.ahkFolder && !runner.ahkFolder.works
      ? `AutoHotkey isn't in the folder you chose any more, and ${s.version} isn't in the usual places. Fix it in Settings.`
      : `AutoHotkey ${s.version} is not installed, so this ${s.version} script can't run.`
  }

  // Does AHK Shelf itself start with Windows? Without it, "Run at startup" waits until the app is opened
  const [launch, setLaunch] = useState<boolean | null>(null)
  useEffect(() => {
    if (!showSettings) window.api.app.getLaunchAtStartup().then(setLaunch, () => undefined) // may have changed in Settings
  }, [showSettings])

  const launchWithWindows = async () => {
    const on = await window.api.app.setLaunchAtStartup(true).catch(() => false)
    setLaunch(on)
    if (on) notify('success', 'AHK Shelf now starts with Windows, in the tray. You can turn that off in Settings.')
    else notify('error', "Windows didn't allow that. Check Settings → Apps → Startup in Windows.")
  }

  const setRunAtStartup = async (id: string, on: boolean) => {
    await attempt(`Couldn't save "Run at startup" for ${id}`, () => window.api.scripts.setRunAtStartup(id, on))
    refresh()
  }

  const setVersion = async (id: string, version: 'v1' | 'v2' | null) => {
    await attempt(`Couldn't save the version for ${id}`, () => window.api.scripts.setVersion(id, version))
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
      setError(errorText(e))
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

  // "Add existing scripts" (step 9.7): copy .ahk files in. Clashes → ask Rename or Skip first.
  const doImport = async (paths: string[], onClash: 'rename' | 'skip') => {
    setImportAsk(null)
    try {
      const r = await window.api.scripts.import(paths, onClash)
      const n = r.imported.length
      const lines = [n ? `Added ${n} script${n === 1 ? '' : 's'}.` : 'No scripts were added.']
      for (const x of r.renamed) lines.push(`${x.from} was added as ${x.to}`)
      if (r.skipped.length) lines.push(`Skipped: ${r.skipped.join(', ')}`)
      notify(n ? 'success' : 'info', lines.join('\n'))
    } catch (e) {
      notify('error', `Couldn't add the scripts: ${errorText(e)}`)
    }
    refresh()
  }

  const startImport = (paths: string[]) =>
    attempt("Couldn't add the scripts", async () => {
      if (!paths.length) return
      const check = await window.api.scripts.checkImport(paths)
      if (check.clashes.length) setImportAsk({ paths, check })
      else await doImport(paths, 'skip')
    })

  // Drag .ahk files onto the window to add them. Always block the default
  // (Electron would otherwise open the dropped file as a page).
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files')
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(true)
    }
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false) // left the window
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      setDragging(false)
      if (editingId || upgradingId) return // only on the scripts screen
      const paths = [...(e.dataTransfer?.files ?? [])].map((f) => window.api.scripts.pathForFile(f)).filter(Boolean)
      startImport(paths)
    }
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  })

  const deleteScript = async () => {
    if (!deletingId) return
    setDeleteBusy(true)
    try {
      await window.api.scripts.delete(deletingId)
      notify('success', `${deletingId} was moved to the Recycle Bin.`)
    } catch (e) {
      notify('error', `Couldn't delete ${deletingId}: ${errorText(e)}`)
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
        key={editingId}
        scriptId={editingId}
        onClose={() => {
          setEditingId(null)
          refresh()
        }}
      />
    )
  }

  const counts = {
    all: list?.scripts.length ?? 0,
    running: runner?.running.length ?? 0,
    startup: list?.scripts.filter((x) => x.runAtStartup).length ?? 0
  }
  const shown = (list?.scripts ?? []).filter((x) =>
    filter === 'running' ? runner?.running.includes(x.id) : filter === 'startup' ? x.runAtStartup : true
  )
  const titles: Record<Filter, string> = { all: 'All scripts', running: 'Running', startup: 'Run at startup' }

  return (
    <div className="flex h-screen gap-4 p-4">
      {/* Sidebar */}
      <aside className="glass flex w-60 shrink-0 flex-col gap-6 rounded-3xl p-4">
        <div className="flex items-center gap-2.5 px-1 pt-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-500 text-lg font-bold text-white shadow-lg shadow-violet-900/50">
            A
          </span>
          <span className="text-lg font-semibold text-white">AHK Shelf</span>
        </div>

        <div className="flex flex-col gap-2">
          <Button variant="primary" onClick={() => setShowNew(true)} className="w-full">
            + New script
          </Button>
          <Button
            onClick={() =>
              attempt("Couldn't pick files", async () => startImport(await window.api.scripts.pickToImport()))
            }
            className="w-full"
            title="Copy .ahk files you already have into the scripts folder (or drop them on the window)"
          >
            Add existing scripts…
          </Button>
        </div>

        <nav className="flex flex-col gap-1">
          <p className="text-muted px-3 pb-1 text-xs font-medium tracking-wide uppercase">Scripts</p>
          {(['all', 'running', 'startup'] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`nav-item ${filter === f ? 'nav-item-active' : ''}`}
            >
              <span className={`h-2 w-2 rounded-full ${f === 'running' ? 'bg-emerald-400' : f === 'startup' ? 'bg-fuchsia-400' : 'bg-violet-400'}`} />
              <span className="flex-1">{titles[f]}</span>
              <span className="text-muted text-xs">{counts[f]}</span>
            </button>
          ))}
        </nav>

        <nav className="flex flex-col gap-1">
          <p className="text-muted px-3 pb-1 text-xs font-medium tracking-wide uppercase">Tools</p>
          <button type="button" className="nav-item" onClick={() => attempt("Couldn't open the scripts folder", () => window.api.scripts.openFolder())}>
            Open scripts folder
          </button>
          <button type="button" className="nav-item" onClick={() => setShowSettings(true)}>
            Settings
          </button>
        </nav>

        <div className="glass mt-auto rounded-2xl p-3 text-xs">
          <p className="mb-1.5 font-medium text-slate-200">AutoHotkey</p>
          <p className="text-muted">v1: {runner ? (runner.exes.v1 ? '✓ installed' : '✕ not found') : '…'}</p>
          <p className="text-muted">v2: {runner ? (runner.exes.v2 ? '✓ installed' : '✕ not found') : '…'}</p>
          {runner?.ahkFolder && !runner.ahkFolder.works && (
            <button type="button" className="mt-1 text-left text-amber-300 underline" onClick={() => setShowSettings(true)}>
              AutoHotkey isn't in the folder you chose, so I'm using the usual places
            </button>
          )}
          {runner && (!runner.exes.v1 || !runner.exes.v2) && (
            <button type="button" className="link-muted mt-1 underline" onClick={openWebsite}>
              Get AutoHotkey
            </button>
          )}
          {version && <p className="mt-2 text-[11px] text-slate-500">AHK Shelf {version}</p>}
        </div>
      </aside>

      {/* Main area */}
      <main className="glass flex min-w-0 flex-1 flex-col rounded-3xl">
        <header className="flex items-center gap-3 border-b border-white/10 px-6 py-4">
          <div className="mr-auto min-w-0">
            <h1 className="text-xl font-semibold text-white">{titles[filter]}</h1>
            {list && <p className="text-muted truncate text-xs">{list.folder}</p>}
          </div>
          <Button onClick={refreshButton}>Refresh</Button>
          <NotificationBell />
        </header>

        <div className="min-h-0 flex-1 overflow-auto p-6">
          {error && <p className="box-error mb-4">{error}</p>}

          {/* Running scripts whose file was renamed or moved: no card any more, so stop them here */}
          {runner?.missing.map((id) => (
            <div key={id} className="box-warn mb-4 flex items-center gap-3">
              <span className="flex-1">
                <b>{id}</b> is still running, but its file was renamed, moved or deleted.
              </span>
              <Button onClick={() => toggleScript(id, false)} small>
                Stop it
              </Button>
            </div>
          ))}

          {list && shown.length === 0 && (
            <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-slate-400">
              {filter === 'all' ? (
                <>
                  <p className="font-medium text-slate-200">No scripts yet.</p>
                  <p className="mt-1 text-sm">
                    Click <b>+ New script</b>, or put <code>.ahk</code> files in <code>{list.folder}</code>
                  </p>
                </>
              ) : (
                <p>{filter === 'running' ? 'Nothing is running right now.' : 'No scripts are set to run at startup.'}</p>
              )}
            </div>
          )}

          {shown.length > 0 && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4">
              {shown.map((s) => (
                <ScriptCard
                  key={s.id}
                  script={s}
                  running={!!runner?.running.includes(s.id)}
                  edited={!!runner?.edited.includes(s.id)}
                  error={runner?.errors[s.id]}
                  blocked={blockedReason(s)}
                  onOpen={() => setEditingId(s.id)}
                  onToggle={(on) => toggleScript(s.id, on)}
                  onRestart={() =>
                    attempt(`Couldn't restart ${s.id}`, async () => setRunner(await window.api.runner.restart(s.id)))
                  }
                  onVersionChange={(v) => setVersion(s.id, v)}
                  onRunAtStartupChange={(on) => setRunAtStartup(s.id, on)}
                  onLaunchWithWindows={launch === false ? launchWithWindows : undefined}
                  onUpgrade={() => setUpgradingId(s.id)}
                  onDelete={() => setDeletingId(s.id)}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {importAsk && (
        <Dialog title="Some names are taken" onClose={() => setImportAsk(null)}>
          <p className="text-sm text-slate-300">
            {importAsk.check.clashes.length === 1 ? 'A script with this name' : 'Scripts with these names'} already{' '}
            {importAsk.check.clashes.length === 1 ? 'exists' : 'exist'}:
          </p>
          <ul className="my-2 max-h-32 list-disc overflow-auto pl-5 text-sm text-white">
            {importAsk.check.clashes.map((c) => (
              <li key={c.path}>{c.name}</li>
            ))}
          </ul>
          <p className="text-sm text-slate-300">
            <b>Rename</b> adds them with a number, like <code>{importAsk.check.clashes[0].name.replace(/\.ahk$/i, '')} (2).ahk</code>.{' '}
            <b>Skip</b> leaves them out. Nothing gets overwritten.
            {importAsk.check.ok.length > 0 &&
              ` The other ${importAsk.check.ok.length} will be added either way.`}
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <Button onClick={() => setImportAsk(null)}>Cancel</Button>
            <Button onClick={() => doImport(importAsk.paths, 'skip')}>Skip</Button>
            <Button variant="primary" onClick={() => doImport(importAsk.paths, 'rename')} autoFocus>
              Rename
            </Button>
          </div>
        </Dialog>
      )}

      {dragging && !editingId && !upgradingId && (
        <div className="pointer-events-none fixed inset-4 z-40 flex items-center justify-center rounded-3xl border-2 border-dashed border-violet-400/70 bg-violet-500/10 backdrop-blur-sm">
          <p className="rounded-full bg-[#1a1328]/90 px-5 py-2 text-lg font-medium text-white">
            Drop .ahk files to add them
          </p>
        </div>
      )}

      {deletingId && (
        <Dialog title={`Delete ${deletingId}?`} onClose={() => !deleteBusy && setDeletingId(null)}>
          <p className="text-sm text-slate-300">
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

      {showSettings && <SettingsDialog exes={runner?.exes} folder={runner?.ahkFolder} onAhkChange={refresh} onClose={() => setShowSettings(false)} />}

      {showNew && (
        <NewScriptDialog
          exes={runner?.exes}
          onCancel={() => setShowNew(false)}
          onCreated={(id) => {
            setShowNew(false)
            notify('success', `Created ${id}`)
            setEditingId(id)
          }}
        />
      )}
    </div>
  )
}
