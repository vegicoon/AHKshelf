import type { Script } from '../../../shared/types'

interface Props {
  script: Script
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

function formatSize(bytes: number): string {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`
}

export function ScriptCard({ script }: Props) {
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="truncate font-semibold" title={script.id}>
        {script.name}
      </h2>
      <p className="line-clamp-2 min-h-10 text-sm text-slate-600">
        {script.description || <span className="italic text-slate-400">No description</span>}
      </p>
      <p className="mt-auto text-xs text-slate-400">
        Edited {formatDate(script.modifiedAt)} · {formatSize(script.sizeBytes)}
      </p>
    </article>
  )
}
