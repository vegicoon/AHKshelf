// Does the window have edits that aren't saved yet? The page tells us (editor:unsaved).
// Used so quitting and updating never throw away typed code without asking.

let unsaved = false
const listeners: (() => void)[] = []

export const hasUnsaved = (): boolean => unsaved

export function setUnsaved(value: boolean): void {
  if (unsaved === value) return
  unsaved = value
  if (!unsaved) listeners.forEach((fn) => fn())
}

/** Called each time the last unsaved edit was saved or dropped. */
export function onAllSaved(fn: () => void): void {
  listeners.push(fn)
}
