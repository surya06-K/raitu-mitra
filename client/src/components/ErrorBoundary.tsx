import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main role="alert" className="mx-auto max-w-md p-6 text-center">
        <h1 className="text-2xl font-extrabold text-paddy">Something broke on this screen</h1>
        <p lang="te" className="mt-1">ఏదో పొరపాటు జరిగింది.</p>
        <button type="button" className="btn-primary mt-4" onClick={() => window.location.assign('/')}>Reload app</button>
      </main>
    )
  }
}
