import { useEffect, useState } from 'react'
import type { AhkExes } from '../../../shared/types'
import { errorText } from '../errorText'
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
  const [claude, setClaude] = useState<boolean | null>(null) // may the Claude connector write scripts?
  const [claudeError, setClaudeError] = useState('')
  const [claudeAdd, setClaudeAdd] = useState<'opened' | 'notFound' | null>(null) // after "Add to Claude"

  useEffect(() => {
    window.api.app.getLaunchAtStartup().then(setLaunch, () => setError("Couldn't read this setting from Windows."))
    window.api.claude.isAllowed().then(setClaude, () => setClaudeError("Couldn't read this setting."))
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

        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-3">
            <span className="flex-1">
              <span className="font-medium">Let Claude write scripts</span>
              <span className="text-muted block text-xs">
                Tell the Claude desktop app what you want, and it adds the script here. You switch it on yourself.
              </span>
            </span>
            <Toggle
              on={!!claude}
              disabled={claude === null}
              label="Let Claude write scripts"
              onChange={async (on) => {
                try {
                  await window.api.claude.allow(on)
                  setClaude(on)
                  setClaudeError('')
                } catch (e) {
                  setClaudeError(`Couldn't change this: ${errorText(e)}`)
                }
              }}
            />
          </label>
          {claude && (
            <div className="glass rounded-2xl p-3 text-xs text-slate-300">
              <p className="mb-2">
                Set it up once: click the button, then <b>Install</b> in Claude. After that, ask for a script in a new
                chat. Keep AHK Shelf open.
              </p>
              <Button
                small
                onClick={async () => {
                  try {
                    setClaudeAdd((await window.api.claude.add()) ? 'opened' : 'notFound')
                    setClaudeError('')
                  } catch (e) {
                    setClaudeError(`Couldn't open Claude: ${errorText(e)}`)
                  }
                }}
              >
                Add to Claude
              </Button>
              {claudeAdd === 'opened' && <p className="mt-2">Claude is opening. Click Install there.</p>}
              {claudeAdd === 'notFound' && (
                <p className="mt-2">
                  Couldn't find the Claude desktop app. If you have it, open its window and drag the file from File
                  Explorer onto it.
                </p>
              )}
            </div>
          )}
          {claudeError && <p className="box-error">{claudeError}</p>}
        </div>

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
