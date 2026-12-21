import type { ButtonHTMLAttributes } from 'react'

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'danger'
  small?: boolean
}

// Shared pill button. Looks live in index.css (.btn-*). Reuse this instead of styling buttons one by one.
export function Button({ variant = 'default', small, className = '', ...props }: Props) {
  return <button className={`btn btn-${variant} ${small ? 'btn-small' : ''} ${className}`} {...props} />
}
