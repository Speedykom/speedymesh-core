import React from 'react';
import i18n from '../../i18n';
import { ErrorState } from './ui/ErrorState';
import { logger } from '../utils/logger';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * App-level error boundary. A render/runtime error in any child no longer
 * blanks the whole page — the user gets a friendly, recoverable fallback.
 * i18n is read from the shared instance (class component, no hooks).
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    logger.error('Unhandled UI error:', error, info.componentStack);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  handleHome = () => {
    if (typeof window !== 'undefined') {
      window.location.assign('/');
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isDev = process.env.NODE_ENV !== 'production';
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f9fafb]">
        <ErrorState
          title={i18n.t('errorBoundary.title')}
          description={i18n.t('errorBoundary.description')}
          detail={isDev ? this.state.error?.stack || undefined : undefined}
          onRetry={this.handleReload}
          retryLabel={i18n.t('errorBoundary.reload')}
          onHome={this.handleHome}
          homeLabel={i18n.t('errorBoundary.home')}
        />
      </div>
    );
  }
}
