import { useEffect, useState } from 'react'
import type { AhkExes } from '../../../shared/types'
import { Button } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { Toggle } from './ui/Toggle'

interface Props {
  exes?: AhkExes
  onClose: () => void
}

// App-wide settings.
export function SettingsDialog({ exes, onClose }: Props) {
  const [launch, setLaunch] = useState<boolean | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    window.api.app.getLaunchAtStartup().then(setLaunch, () => setError("Couldn't read this setting from Windows."))
  }, [])

  return (
    <Dialog title="Settings" onClose={onClose}>
      <div className="flex flex-col gap-4 text-sm">
        <label className="flex items-center gap-3">
          <span className="flex-1">
            <span className="font-medium">Launch AHK Shelf at Windows startup</span>
            <span className="text-muted block text-xs">
              It starts in the tray and runs your "Run at startup" scripts.
            </span>
          </span>
          <Toggle
            on={!!launch}
            disabled={launch === null}
            label="Launch AHK Shelf at Windows startup"
            onChange={async (on) => {
              const now = await window.api.app.setLaunchAtStartup(on).catch(() => !on)
              setLaunch(now)
              setError(now === on ? '' : "Windows didn't change this. Check Settings → Apps → Startup in Windows.")
            }}
          />
        </label>
        {error && <p className="box-error">{error}</p>}

        <div>
          <p className="font-medium">AutoHotkey found</p>
          <p className="text-muted text-xs break-all">v1: {exes?.v1 ?? 'not installed'}</p>
          <p className="text-muted text-xs break-all">v2: {exes?.v2 ?? 'not installed'}</p>
        </div>

        <div className="flex justify-end">
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </Dialog>
  )
}
