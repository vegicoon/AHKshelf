import { useState, type FormEvent } from 'react'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'

interface Props {
  onCreated: (id: string) => void
  onCancel: () => void
}

// Asks for a name, then makes a new .ahk file.
export function NewScriptDialog({ onCreated, onCancel }: Props) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      onCreated(await window.api.scripts.create(name))
    } catch (err) {
      // Electron wraps errors from the main process; show just our message
      setError(String(err).replace(/^.*Error: /, ''))
    }
  }

  return (
    <Dialog title="New script" onClose={onCancel}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <label className="text-sm">
          Name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="MyHotkeys"
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5"
          />
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Create
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
