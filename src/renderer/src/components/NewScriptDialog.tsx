import { useState, type FormEvent } from 'react'
import { errorText } from '../errorText'
import type { AhkExes } from '../../../shared/types'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'

interface Props {
  exes?: AhkExes
  onCreated: (id: string) => void
  onCancel: () => void
}

// Asks for a name, then makes a new .ahk file.
export function NewScriptDialog({ exes, onCreated, onCancel }: Props) {
  const [name, setName] = useState('')
  // v2 is the current AutoHotkey, so that's the default, unless only v1 is installed
  const [version, setVersion] = useState<'v1' | 'v2'>(exes?.v1 && !exes.v2 ? 'v1' : 'v2')
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      onCreated(await window.api.scripts.create(name, version))
    } catch (err) {
      setError(errorText(err))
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
            className="input mt-1"
          />
        </label>
        <fieldset className="flex gap-5 text-sm">
          <legend className="mb-1">AutoHotkey version</legend>
          {(['v2', 'v1'] as const).map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2">
              <input
                type="radio"
                name="version"
                checked={version === v}
                onChange={() => setVersion(v)}
                className="accent-violet-500"
              />
              {v === 'v2' ? 'v2 (newest)' : 'v1 (older)'}
            </label>
          ))}
        </fieldset>
        {error && <p className="text-sm text-red-300">{error}</p>}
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
