import { app, screen, type BrowserWindow, type Rectangle } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileSafely } from './textFiles'

// Remembers the window's size, place and maximized or not, in window.json next to settings.json.

interface WindowState extends Rectangle {
  maximized: boolean
}

const file = (): string => join(app.getPath('userData'), 'window.json')

/** Last size and place, or null: first time, unreadable, or on a screen that isn't there any more. */
export function loadWindowState(): WindowState | null {
  try {
    const s = JSON.parse(readFileSync(file(), 'utf8')) as WindowState
    if (![s.x, s.y, s.width, s.height].every(Number.isFinite) || s.width < 400 || s.height < 300) return null
    // Enough of the top bar must be on a screen, or you couldn't grab the window
    const visible = screen.getAllDisplays().some(({ workArea: a }) => {
      const across = Math.min(s.x + s.width, a.x + a.width) - Math.max(s.x, a.x)
      return across >= 150 && s.y >= a.y - 10 && s.y <= a.y + a.height - 50
    })
    return visible ? { x: s.x, y: s.y, width: s.width, height: s.height, maximized: s.maximized === true } : null
  } catch {
    return null
  }
}

/** Save it a moment after each change. asked: the size and place it was just opened with. */
export function rememberWindow(w: BrowserWindow, asked: Rectangle | null): void {
  // On a scaled screen (e.g. 225%) Windows makes it a few pixels bigger than asked. Saving that
  // would let the window grow with every start, so save what was asked until it really changes.
  let opened: Rectangle | undefined
  w.once('show', () => (opened = w.getNormalBounds()))

  let timer: NodeJS.Timeout | undefined
  const later = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (w.isDestroyed() || w.isMinimized() || !w.isVisible()) return
      const now = w.getNormalBounds()
      const sameSize = asked && now.width === opened?.width && now.height === opened.height
      const size = sameSize ? { width: asked.width, height: asked.height } : {}
      const state: WindowState = { ...now, ...size, maximized: w.isMaximized() }
      writeFileSafely(file(), JSON.stringify(state)).catch(() => undefined) // not worth bothering the user
    }, 500)
  }
  w.on('resize', later)
  w.on('move', later)
  w.on('maximize', later)
  w.on('unmaximize', later)
}
