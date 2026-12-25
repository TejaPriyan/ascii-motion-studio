import { Component } from 'react';
import type { ReactNode } from 'react';

/** If something throws while drawing, show a way back instead of a blank page. */
export class ErrorBoundary extends Component<{ children?: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error): void {
    console.error('Interface error:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <h1>Something went wrong</h1>
        <p>The screen hit an error and stopped drawing: {this.state.error.message}</p>
        <p>Your settings are saved. Reloading the page brings the studio back.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </div>
    );
  }
}
