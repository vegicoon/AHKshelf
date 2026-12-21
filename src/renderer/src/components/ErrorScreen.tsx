import { Component, type ReactNode } from 'react'
import { Button } from './ui/Button'

// If a screen crashes, React removes everything and the window would go blank.
// This catches that and shows what happened, with a way back. (React only offers this for classes.)
export class ErrorScreen extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null }

  static getDerivedStateFromError(e: unknown) {
    return { error: String(e) }
  }

  render() {
    if (this.state.error === null) return this.props.children
    return (
      <div className="flex h-screen items-center justify-center p-4">
        <div role="alert" className="glass-panel w-[30rem] p-6">
          <h1 className="text-lg font-semibold">Something went wrong in this window</h1>
          <p className="mt-2 text-sm text-slate-300">
            Your scripts are safe and keep running. Unsaved code in the editor is kept too. Click the button to load the
            window again.
          </p>
          <p className="box-error mt-3 break-words">{this.state.error}</p>
          <div className="mt-5 flex justify-end">
            <Button variant="primary" onClick={() => location.reload()} autoFocus>
              Load again
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
