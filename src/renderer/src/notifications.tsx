import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

// One place for every notice in the app (step 9.5).
// notify() shows a short pop-up (toast) and keeps it in the bell's list.

export type NoteKind = 'success' | 'info' | 'error'

export interface NoteAction {
  label: string
  run: () => void
}

export interface Note {
  id: number
  kind: NoteKind
  text: string
  time: Date
  action?: NoteAction // optional button, e.g. "Download and restart"
}

interface NotesApi {
  notes: Note[]
  unread: number
  notify: (kind: NoteKind, text: string, action?: NoteAction) => void
  markAllRead: () => void
  clear: () => void
}

const NotesContext = createContext<NotesApi | null>(null)
const MAX_NOTES = 50 // oldest drop off
const TOAST_MS = 4000

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [notes, setNotes] = useState<Note[]>([])
  const [unread, setUnread] = useState(0)
  const [toasts, setToasts] = useState<Note[]>([])
  const nextId = useRef(1)

  const notify = useCallback((kind: NoteKind, text: string, action?: NoteAction) => {
    const note: Note = { id: nextId.current++, kind, text, time: new Date(), action }
    setNotes((n) => [note, ...n].slice(0, MAX_NOTES))
    setUnread((u) => u + 1)
    setToasts((t) => [...t, note].slice(-3))
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== note.id)), TOAST_MS)
  }, [])

  const value: NotesApi = {
    notes,
    unread,
    notify,
    markAllRead: useCallback(() => setUnread(0), []),
    clear: useCallback(() => {
      setNotes([])
      setUnread(0)
    }, [])
  }

  return (
    <NotesContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-80 flex-col gap-2">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={`toast toast-${t.kind}`}>
            <NoteIcon kind={t.kind} />
            <span className="flex-1 whitespace-pre-wrap">
              {t.text}
              {t.action && <ActionButton action={t.action} />}
            </span>
          </div>
        ))}
      </div>
    </NotesContext.Provider>
  )
}

export function useNotify() {
  const ctx = useContext(NotesContext)
  if (!ctx) throw new Error('useNotify must be inside NotificationsProvider')
  return ctx
}

function ActionButton({ action }: { action: NoteAction }) {
  return (
    <button type="button" onClick={action.run} className="btn btn-primary btn-small mt-1.5 flex">
      {action.label}
    </button>
  )
}

function NoteIcon({ kind }: { kind: NoteKind }) {
  return <span aria-hidden className={`note-dot note-dot-${kind}`} />
}

function formatTime(d: Date): string {
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/** Bell button with an unread count. Click → list of every notice since the app opened. */
export function NotificationBell() {
  const { notes, unread, markAllRead, clear } = useNotify()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // Close when clicking anywhere else, or on Esc
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = () => {
    if (!open) markAllRead()
    setOpen(!open)
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={toggle}
        className="icon-btn relative"
        aria-label={`Notifications${unread ? ` (${unread} new)` : ''}`}
        title="Notifications"
      >
        <BellIcon />
        {unread > 0 && <span className="bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <div className="glass-panel absolute right-0 z-40 mt-2 w-96 p-2" role="dialog" aria-label="Notifications">
          <div className="flex items-center px-2 py-1">
            <h2 className="mr-auto text-sm font-semibold">Notifications</h2>
            {notes.length > 0 && (
              <button type="button" onClick={clear} className="link-muted text-xs">
                Clear all
              </button>
            )}
          </div>
          {notes.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="max-h-96 overflow-auto">
              {notes.map((n) => (
                <li key={n.id} className="flex items-start gap-2 rounded-lg px-2 py-2 text-sm hover:bg-white/5">
                  <NoteIcon kind={n.kind} />
                  <span className="flex-1 break-words whitespace-pre-wrap">
                    {n.text}
                    {n.action && <ActionButton action={n.action} />}
                  </span>
                  <time className="shrink-0 text-xs text-muted">{formatTime(n.time)}</time>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" />
    </svg>
  )
}
