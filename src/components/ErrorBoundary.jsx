/**
 * ErrorBoundary — catches unhandled React render errors at the screen level.
 *
 * Each route is wrapped individually so a crash on one screen doesn't take
 * down the whole app. The user sees a branded fallback with a Reload CTA
 * instead of a blank white screen.
 *
 * Usage:
 *   <ErrorBoundary screen="SquadScreen">
 *     <SquadScreen />
 *   </ErrorBoundary>
 *
 * Variant — shell guard (wraps AppLayout to catch nav/shell crashes):
 *   <ErrorBoundary screen="AppShell" variant="shell">
 *     <AppLayout>...</AppLayout>
 *   </ErrorBoundary>
 */

import { Component } from 'react';
import * as Sentry from '@sentry/react';
import Button from './Button';
import { Icon } from './UiIcons';

// ── Crash reporter ─────────────────────────────────────────────────────────────
// Dual-writes to: (1) Sentry (when DSN configured), (2) report_client_error RPC
// (migration 71 — window.__reportClientError wired in main.jsx).
function reportError(error, errorInfo, screen) {
  console.error(`[ErrorBoundary] Crash on screen: ${screen}`, error, errorInfo);

  // Sentry — only active when VITE_SENTRY_DSN is set
  if (import.meta.env.VITE_SENTRY_DSN) {
    Sentry.withScope((scope) => {
      scope.setTag('screen', screen);
      scope.setContext('componentStack', { stack: errorInfo?.componentStack ?? null });
      Sentry.captureException(error);
    });
  }

  // DB reporter (migration 71)
  if (typeof window.__reportClientError === 'function') {
    window.__reportClientError(
      error?.message ?? String(error),
      error?.stack   ?? null,
      { type: 'react', screen, componentStack: errorInfo?.componentStack ?? null }
    );
  }
}

// ── Component ─────────────────────────────────────────────────────────────────
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error, brokenPath: window.location.pathname };
  }

  // React keeps this component when the route changes, so without this every
  // screen opened after a crash showed the crash of the first one.
  componentDidUpdate() {
    if (this.state.hasError && window.location.pathname !== this.state.brokenPath) {
      this.setState({ hasError: false, error: null });
    }
  }

  componentDidCatch(error, errorInfo) {
    reportError(error, errorInfo, this.props.screen ?? 'Unknown');
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  handleGoHome = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const screen    = this.props.screen ?? 'this screen';
    const isShell   = this.props.variant === 'shell';
    const isDev     = import.meta.env.DEV;

    return (
      <div
        style={{
          minHeight: isShell ? '100svh' : '60svh',
          background: 'var(--bg)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '32px 24px',
          textAlign: 'center',
        }}
      >
        {/* Icon */}
        <div style={{ fontSize: 'var(--fs-display)', marginBottom: '20px', opacity: 0.5 }}><Icon name="bolt" /></div>

        {/* Heading */}
        <div
          style={{
            fontFamily: 'Archivo Black, sans-serif',
            fontSize: 'var(--fs-title)',
            fontWeight: 900,
            color: 'var(--paper)',
            marginBottom: '8px',
          }}
        >
          Something went wrong
        </div>

        {/* Subtext */}
        <div
          style={{
            fontSize: 'var(--fs-body)',
            color: 'var(--mute)',
            fontFamily: 'Archivo, sans-serif',
            maxWidth: '300px',
            lineHeight: 1.5,
            marginBottom: '28px',
          }}
        >
          {isShell
            ? 'The app shell crashed. Reload to recover — your data is safe.'
            : `${screen} crashed unexpectedly. Your squad data is safe — this is a display error only.`}
        </div>

        {/* Dev-only error detail */}
        {isDev && this.state.error && (
          <div
            style={{
              width: '100%',
              maxWidth: '500px',
              background: 'rgba(239,68,68,0.07)',
              border: '1px solid rgba(239,68,68,0.2)',
              borderRadius: '6px',
              padding: '12px 16px',
              marginBottom: '24px',
              textAlign: 'left',
            }}
          >
            <div
              style={{
                fontSize: 'var(--fs-label)',
                fontWeight: 800,
                color: 'var(--danger)',
                fontFamily: 'Archivo Black, sans-serif',
                marginBottom: '6px',
              }}
            >
              Dev — Error Detail
            </div>
            <pre
              style={{
                fontSize: 'var(--fs-label)',
                color: 'var(--danger)',
                fontFamily: 'monospace',
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                margin: 0,
              }}
            >
              {this.state.error.message}
            </pre>
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
          <Button
            onClick={this.handleReload}>
            Reload
          </Button>
          <button
            onClick={this.handleGoHome}
            style={{
              padding: '12px 28px',
              background: 'transparent',
              color: 'var(--mute)',
              border: '1px solid var(--rule)',
              borderRadius: '4px',
              fontSize: 'var(--fs-label)',
              fontWeight: 800,
              cursor: 'pointer',
              fontFamily: 'Archivo Black, sans-serif',
            }}
          >
            Go Home
          </button>
        </div>
      </div>
    );
  }
}
