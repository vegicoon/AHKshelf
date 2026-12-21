/** An error as plain text. Electron wraps errors from the main process; this keeps just our own message. */
export function errorText(e: unknown): string {
  return String(e)
    .replace(/^(Error: )?Error invoking remote method '[^']*': /, '')
    .replace(/^\w*Error: /, '')
}
