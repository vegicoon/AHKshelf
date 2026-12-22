import { spawn } from 'node:child_process'
import { lstatSync } from 'node:fs'
import { join } from 'node:path'
import { app, shell } from 'electron'
import { resourcePath } from './resources'

// "Add to Claude" in Settings: hand the connector file to the Claude desktop app, which shows its
// own Install window. Windows doesn't link .mcpb files to the Store version of Claude, so we start
// Claude with the file ourselves.

/** Where the Claude desktop app may be, best guess first. */
async function findClaude(): Promise<string[]> {
  const found: string[] = []
  const local = process.env.LOCALAPPDATA
  if (local) {
    // The Store version's shortcut for other programs. It's a link that only lstat can see.
    const alias = join(local, 'Microsoft', 'WindowsApps', 'claude-desktop-msstore.exe')
    if (lstatSync(alias, { throwIfNoEntry: false })) found.push(alias)
  }
  // The app that opens claude:// links
  const handler = await app.getApplicationInfoForProtocol('claude://').catch(() => null)
  if (handler && /[\\/]claude\.exe$/i.test(handler.path)) found.push(handler.path)
  return found
}

/** Start a program and leave it running. False if Windows can't start it. */
function open(exe: string, file: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(exe, [file], { detached: true, stdio: 'ignore' })
      child.once('error', () => resolve(false))
      child.once('spawn', () => {
        child.unref()
        resolve(true)
      })
    } catch {
      resolve(false)
    }
  })
}

/** True: Claude got the file. False: Claude wasn't found, so the file is shown in File Explorer. */
export async function addToClaude(): Promise<boolean> {
  const file = resourcePath('claude', 'AHK-Shelf-for-Claude.mcpb')
  for (const exe of await findClaude()) if (await open(exe, file)) return true
  shell.showItemInFolder(file)
  return false
}
