import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { GradlyLogo } from './GradlyLogo';
import { getUserFriendlyErrorMessage } from '../lib/firebase';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: getUserFriendlyErrorMessage(error, 'An unexpected error occurred.'),
    };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught error:', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F5F0E6] dark:bg-[#10100E] px-6 py-12">
        <div className="w-full max-w-md bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-7">
          <div className="mb-5">
            <GradlyLogo heightClass="h-7" />
          </div>
          <div className="flex items-center gap-2.5 text-[#FF6A00] mb-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6]">
              Something went wrong
            </h1>
          </div>
          <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] leading-relaxed mb-6 break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" />
            Reload Gradly
          </button>
        </div>
      </div>
    );
  }
}
