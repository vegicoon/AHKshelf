interface Props {
  on: boolean
  onChange: (on: boolean) => void
  label: string // read by screen readers
  disabled?: boolean
}

// Shared on/off switch.
export function Toggle({ on, onChange, label, disabled }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${
        on ? 'bg-emerald-400 shadow-[0_0_12px] shadow-emerald-400/50' : 'bg-white/15'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? 'translate-x-5' : ''}`}
      />
    </button>
  )
}
