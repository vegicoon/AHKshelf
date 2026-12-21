import type { Script } from '../../../shared/types'

interface Props {
  script: Script
  onChange: (version: 'v1' | 'v2' | null) => void // null = back to auto-detect
}

const colors = {
  v1: 'bg-amber-400/15 text-amber-200 border-amber-400/30',
  v2: 'bg-violet-400/15 text-violet-200 border-violet-400/30',
  unknown: 'bg-red-400/15 text-red-200 border-red-400/30'
}

// Shows v1 / v2 / ? on a card. It's a dropdown: pick v1 or v2 yourself, or go back to auto.
export function VersionBadge({ script, onChange }: Props) {
  const auto = script.detectedVersion === 'unknown' ? '?' : script.detectedVersion
  const value = script.versionOverride ?? 'auto'

  return (
    <span className="relative inline-flex shrink-0">
      <select
        value={value}
        onChange={(e) => onChange(e.target.value === 'auto' ? null : (e.target.value as 'v1' | 'v2'))}
        title={
          script.versionOverride
            ? `You picked ${script.versionOverride} (auto-detect says ${auto})`
            : script.version === 'unknown'
              ? "Can't tell if this is v1 or v2. Pick one."
              : script.checkedByAhk
                ? `Auto-detected as ${auto} (AutoHotkey v2 checked the code${auto === 'v1' ? ' and rejected it' : ''}). Click to change.`
                : `Auto-detected as ${auto}. Click to change.`
        }
        aria-label={`AutoHotkey version for ${script.name}`}
        className={`cursor-pointer appearance-none rounded-full border py-0.5 pr-5 pl-2 text-center text-xs font-semibold transition hover:brightness-125 ${colors[script.version]}`}
      >
        <option value="auto" className="bg-[#1a1328]">{script.versionOverride ? `auto (${auto})` : auto}</option>
        <option value="v1" className="bg-[#1a1328]">v1{script.versionOverride === 'v1' ? ' ✎' : ''}</option>
        <option value="v2" className="bg-[#1a1328]">v2{script.versionOverride === 'v2' ? ' ✎' : ''}</option>
      </select>
      {/* small arrow, so it looks like the menu it is */}
      <span aria-hidden className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-[9px] text-slate-200">
        ▼
      </span>
    </span>
  )
}
