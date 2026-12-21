import type { Script } from '../../../shared/types'
import { Button } from './ui/Button'
import { Toggle } from './ui/Toggle'
import { VersionBadge } from './VersionBadge'

interface Props {
  script: Script
  running: boolean
  edited: boolean // running, but the file changed since it started
  error?: string // last error, e.g. a syntax error or "v1 not installed"
  blocked?: string // why it can't start (AHK version not installed, or v1/v2 unknown)
  onOpen: () => void
  onToggle: (on: boolean) => void
  onRestart: () => void
  onVersionChange: (version: 'v1' | 'v2' | null) => void
  onRunAtStartupChange: (on: boolean) => void
  onLaunchWithWindows?: () => void // set when AHK Shelf itself doesn't start with Windows yet
  onUpgrade: () => void // v1 → v2
  onDelete: () => void // asks first (App shows the confirm pop-up)
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

// One script, shown as a card. Click it to edit; the switch starts/stops it.
export function ScriptCard({
  script,
  running,
  edited,
  error,
  blocked,
  onOpen,
  onToggle,
  onRestart,
  onVersionChange,
  onRunAtStartupChange,
  onLaunchWithWindows,
  onUpgrade,
  onDelete
}: Props) {
  return (
    <div
      className={`card flex flex-col gap-2.5 p-4 ${running ? 'card-running' : ''}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 truncate text-left font-semibold text-white hover:text-violet-300"
          title={`Edit ${script.id}`}
        >
          {script.name}
        </button>
        <VersionBadge script={script} onChange={onVersionChange} />
        <Toggle
          on={running}
          onChange={onToggle}
          label={running ? `Stop ${script.name}` : `Start ${script.name}`}
          disabled={!running && !!blocked}
        />
      </div>

      <button type="button" onClick={onOpen} className="flex flex-1 flex-col gap-2 text-left">
        <p className="line-clamp-2 min-h-10 text-sm text-slate-300">
          {script.description || <span className="text-slate-500 italic">No description</span>}
        </p>
        <p className="text-muted mt-auto text-xs">
          {running ? <span className="font-medium text-emerald-300">Running · </span> : null}
          Edited {formatDate(script.modifiedAt)} · {formatSize(script.sizeBytes)}
        </p>
      </button>

      <label className="flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-300">
        <input
          type="checkbox"
          checked={script.runAtStartup}
          onChange={(e) => onRunAtStartupChange(e.target.checked)}
          className="h-3.5 w-3.5 accent-violet-500"
        />
        Run at startup
      </label>
      {script.runAtStartup && onLaunchWithWindows && (
        <p className="text-muted -mt-1 text-xs">
          Starts when you open AHK Shelf.{' '}
          <button type="button" onClick={onLaunchWithWindows} className="link-muted underline">
            Start AHK Shelf with Windows too
          </button>
        </p>
      )}

      <div className="flex items-center gap-2">
        {script.version === 'v1' && (
          <Button onClick={onUpgrade} small>
            Upgrade to v2…
          </Button>
        )}
        <button
          type="button"
          onClick={onDelete}
          className="ml-auto rounded-full px-2 py-0.5 text-xs text-slate-500 transition hover:bg-red-500/15 hover:text-red-300"
          title={`Delete ${script.id}`}
        >
          Delete…
        </button>
      </div>

      {edited && (
        <div className="box-warn flex items-center gap-2">
          <span className="flex-1">⚠ Edited since it started. Restart to apply.</span>
          <Button onClick={onRestart} small>
            Restart
          </Button>
        </div>
      )}

      {script.versionWarning && (
        <p className="box-warn">⚠ {script.versionWarning}</p>
      )}

      {(blocked || error) && (
        <p className="box-warn whitespace-pre-wrap">
          {blocked ?? error}
        </p>
      )}
    </div>
  )
}
