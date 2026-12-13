import { Component } from 'react';
export default class ErrorBoundary extends Component {
 state = { failed: false };
 static getDerivedStateFromError() { return {failed: true}; }
 componentDidCatch(error, info) { console.error('Application failure', error, info); }
 render() { return this.state.failed ? (
  <main role="alert" className="min-h-dvh flex items-center justify-center p-4 bg-[var(--c3-canvas)]">
   <div className="bg-[var(--c3-surface)] p-6 rounded-2xl shadow-lg max-w-md w-full text-center space-y-4 border border-[var(--c3-border)]">
    <h1 className="text-xl font-bold text-[var(--c3-ink)]">Unable to display this page</h1>
    <p className="text-sm text-[var(--c3-secondary)]">Please reload the page to try again.</p>
    <button onClick={() => window.location.reload()} className="btn btn-primary w-full">Reload</button>
   </div>
  </main>
 ) : this.props.children; }
}
