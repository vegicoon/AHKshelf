import type { Script } from '../../../shared/types'
import { Button } from './ui/Button'
import { Toggle } from './ui/Toggle'

interface Props {
  script: Script
  running: boolean
  edited: boolean // running, but the file changed since it started
  error?: string // last error, e.g. a syntax error or "v1 not installed"
  missingExe?: string // set when the needed AutoHotkey version isn't installed
  onOpen: () => void
  onToggle: (on: boolean) => void
  onRestart: () => void
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

// One script, shown as a card. Click it to edit; the switch starts/stops it.
export function ScriptCard({ script, running, edited, error, missingExe, onOpen, onToggle, onRestart }: Props) {
  return (
    <div
      className={`flex flex-col gap-2 rounded-lg border bg-white p-4 shadow-sm transition hover:shadow ${
        running ? 'border-green-400' : 'border-slate-200 hover:border-blue-400'
      }`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 truncate text-left font-semibold hover:text-blue-700"
          title={`Edit ${script.id}`}
        >
          {script.name}
        </button>
        <Toggle
          on={running}
          onChange={onToggle}
          label={running ? `Stop ${script.name}` : `Start ${script.name}`}
          disabled={!running && !!missingExe}
        />
      </div>

      <button type="button" onClick={onOpen} className="flex flex-1 flex-col gap-2 text-left">
        <p className="line-clamp-2 min-h-10 text-sm text-slate-600">
          {script.description || <span className="italic text-slate-400">No description</span>}
        </p>
        <p className="mt-auto text-xs text-slate-400">
          {running ? <span className="font-medium text-green-600">Running · </span> : null}
          Edited {formatDate(script.modifiedAt)} · {formatSize(script.sizeBytes)}
        </p>
      </button>

      {edited && (
        <div className="flex items-center gap-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
          <span className="flex-1">⚠ Edited since it started. Restart to apply.</span>
          <Button onClick={onRestart} className="!px-2 !py-0.5 !text-xs">
            Restart
          </Button>
        </div>
      )}

      {(missingExe || error) && (
        <p className="rounded bg-amber-50 px-2 py-1 text-xs whitespace-pre-wrap text-amber-800">
          {missingExe ?? error}
        </p>
      )}
    </div>
  )
}
