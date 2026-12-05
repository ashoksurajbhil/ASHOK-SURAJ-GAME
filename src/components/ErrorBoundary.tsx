import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ASHOK SURAJ GAME ErrorBoundary caught:', error, info.componentStack);
  }

  handleReload = () => {
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#11131A] flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl p-6 text-center shadow-2xl border border-slate-100">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 text-[#E52B2B] flex items-center justify-center">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-slate-900">
              ASHOK SURAJ GAME
            </h1>
            <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
              Something went wrong while rendering the screen. Your wallet and game data
              remain safely synced in Firebase.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-5 w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-md cursor-pointer active:scale-[0.98] transition"
            >
              <RotateCw className="w-4 h-4" />
              <span>Reload App</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
