import type { ButtonHTMLAttributes } from 'react'

// Shared button. Reuse this instead of styling buttons one by one.
export function Button({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      className={`rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-100 disabled:opacity-50 ${className}`}
      {...props}
    />
  )
}
