import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected studio error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('Atelier Touch ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-[100dvh] bg-[#ECEEF2] text-[#141418] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-white border border-black/10 p-6 space-y-4 shadow-2xl">
            <h2 className="text-lg font-semibold">Studio Recovery</h2>
            <p className="text-sm text-[#52525E] leading-relaxed">
              Something interrupted the workspace. Your local artwork autosaves are preserved.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="min-h-[44px] px-4 rounded-xl bg-[#E85D3F] hover:bg-[#d85033] text-white text-sm font-semibold transition"
            >
              Return to Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
