import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ServerErrorBlock } from '../ui/ServerErrorBlock';

// Catches render errors and failed lazy chunks (e.g. after a deploy) inside
// the page area and shows the 500 page instead of a blank screen. Keyed by
// the path in Layout, so navigating away resets it.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Only the error name and message: no URLs or user data (SECURITY).
    console.error('page error', error.name, error.message, info.componentStack?.split('\n')[1]?.trim());
  }

  render(): ReactNode {
    return this.state.failed ? <ServerErrorBlock /> : this.props.children;
  }
}
