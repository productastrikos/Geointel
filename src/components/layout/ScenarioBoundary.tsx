import { Component, Suspense, type ReactNode } from 'react';
import { QueryErrorResetBoundary } from '@tanstack/react-query';
import { AlertOctagon } from 'lucide-react';
import { EmptyState } from '../ui/Primitives';

function LoadingScreen() {
  return (
    <div className="app-empty" style={{ minHeight: '60vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
      <span className="app-spinner" style={{ width: 28, height: 28 }} />
      <div className="app-empty-title">Loading live scenario data…</div>
    </div>
  );
}

interface FallbackProps { error: Error; reset: () => void }

function ErrorScreen({ error, reset }: FallbackProps) {
  return (
    <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <EmptyState
        icon={<AlertOctagon size={44} />}
        title="Couldn't load this scenario"
        text={error.message || 'The API may be unreachable. Check that the server is running and try again.'}
        action={<button className="app-primary-btn btn-md" onClick={reset} type="button">Retry</button>}
      />
    </div>
  );
}

interface State { error: Error | null }

class ErrorBoundaryInner extends Component<{ children: ReactNode; onReset: () => void }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  reset = () => {
    this.props.onReset();
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) return <ErrorScreen error={this.state.error} reset={this.reset} />;
    return this.props.children;
  }
}

/** Wraps any scenario-data-dependent subtree: Suspense for the fetch, an error boundary for failures. */
export function ScenarioBoundary({ children }: { children: ReactNode }) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundaryInner onReset={reset}>
          <Suspense fallback={<LoadingScreen />}>{children}</Suspense>
        </ErrorBoundaryInner>
      )}
    </QueryErrorResetBoundary>
  );
}
