import { app } from 'electron'
import { join } from 'node:path'

/**
 * Path to a file or folder in /resources.
 * Packaged app: step 10 must copy these next to the app (electron-builder extraResources).
 */
export function resourcePath(...parts: string[]): string {
  return app.isPackaged ? join(process.resourcesPath, ...parts) : join(app.getAppPath(), 'resources', ...parts)
}
