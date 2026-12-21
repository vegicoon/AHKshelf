import type { ButtonHTMLAttributes } from 'react'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger'
}

const styles = {
  default: 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100',
  primary: 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700',
  danger: 'border-red-600 bg-red-600 text-white hover:bg-red-700'
}

// Shared button. Reuse this instead of styling buttons one by one.
export function Button({ variant = 'default', className = '', ...props }: Props) {
  return (
    <button
      className={`rounded-md border px-3 py-1.5 text-sm font-medium shadow-sm disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    />
  )
}
