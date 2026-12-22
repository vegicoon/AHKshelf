import { createHash } from 'node:crypto'
import { userInfo } from 'node:os'

// How the Claude connector reaches the running app: a Windows named pipe, one per Windows user.
// Unlike a local web address, web pages can't open it, and other users on the PC can't write to it.
// Used by src/main/claude.ts (listens) and connector/server.ts (calls). Never import it in the UI.
// AHK_SHELF_PIPE overrides the name (for testing).
export function pipePath(): string {
  const user = createHash('sha256').update(userInfo().username.toLowerCase()).digest('hex').slice(0, 12)
  return `\\\\.\\pipe\\${process.env['AHK_SHELF_PIPE'] || `ahk-shelf-${user}`}`
}

/** One line of JSON goes in, one line comes back, then the pipe closes. */
export interface ClaudeRequest {
  action: 'list' | 'read' | 'check' | 'create' | 'update'
  args: Record<string, unknown>
}
export type ClaudeReply = { ok: true; result: unknown } | { ok: false; error: string }

export const MAX_REQUEST = 1_000_000 // characters; far more than any script
