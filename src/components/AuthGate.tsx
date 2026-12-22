import { useState } from 'react';
import { BookOpen, CheckSquare, Cloud, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { ThemePreference } from '../types/kmax';
import { GradlyLogo } from './GradlyLogo';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  error: string | null;
  theme: ThemePreference;
  onToggleTheme: () => void;
}

export function AuthGate({ onSignIn, error, theme, onToggleTheme }: AuthGateProps) {
  const [signingIn, setSigningIn] = useState(false);

  const handleClick = async () => {
    setSigningIn(true);
    try {
      await onSignIn();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6]">
      <header className="flex items-center justify-between px-6 sm:px-10 py-5 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        <GradlyLogo heightClass="h-8" />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Switch color theme"
          className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] transition-colors whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-[#FF6A00]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[#FF6A00]" />
          )}
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
            <div className="space-y-4">
              <p className="text-[13px] font-medium text-[#FF6A00] tracking-wide">
                Your Personal Academic Operating System.
              </p>
              <h1 className="font-display text-[28px] font-bold leading-[1.2] tracking-[-0.02em] text-[#292723] dark:text-[#F5F0E6] [text-wrap:balance]">
                Plan, track, and master every chapter with clarity.
              </h1>
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] leading-relaxed max-w-xl">
                Organise subjects and chapters, separate notes availability from learning mastery, and measure real syllabus progress across desktop and phone.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4">
              <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-2">
                <BookOpen className="w-4 h-4 text-[#FF6A00]" />
                <h2 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Editable Syllabus
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                  Six starter subjects with optional sections, chapters, and subtopics.
                </p>
              </div>
              <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-2">
                <CheckSquare className="w-4 h-4 text-[#FF6A00]" />
                <h2 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Honest Checklists
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                  14 mastery milestones tracked separately from soft and hard-copy notes.
                </p>
              </div>
              <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-4 space-y-2">
                <Cloud className="w-4 h-4 text-[#FF6A00]" />
                <h2 className="font-display text-[15px] font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Cross-Device Sync
                </h2>
                <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                  Private cloud storage secured per student account via Firebase.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex items-center">
            <div className="w-full bg-[#292723] dark:bg-[#191815] text-[#F5F0E6] border border-[#292723] dark:border-[#2F2C27] rounded-2xl p-8 space-y-6">
              <div className="space-y-3">
                <GradlyLogo variant="symbol" heightClass="h-10" />
                <div>
                  <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#F5F0E6]">
                    Sign in to Gradly
                  </h2>
                  <p className="text-[15px] text-[#A9A193] leading-relaxed mt-1">
                    Use your Google account to open your private academic workspace. No syllabus data is fabricated.
                  </p>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#191815] border border-[#FF6A00] rounded-xl leading-relaxed"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleClick}
                disabled={signingIn}
                className="w-full flex items-center justify-center gap-3 px-5 py-3 text-[15px] font-medium text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.62-.06-1.22-.16-1.8z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 22c2.75 0 5.06-.91 6.74-2.46l-3.3-2.56c-.91.61-2.08.97-3.44.97-2.64 0-4.88-1.78-5.68-4.18H3.08v2.64C4.75 19.72 8.19 22 12.17 22z"
                  />
                  <path
                    fill="currentColor"
                    d="M6.49 13.77A5.95 5.95 0 0 1 6.18 12c0-.61.11-1.21.31-1.77V7.59H3.08A9.97 9.97 0 0 0 2.17 12c0 1.61.39 3.14 1.08 4.41l3.24-2.64z"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 6.05c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.22 2.99 14.92 2 12.17 2 8.19 2 4.75 4.28 3.08 7.59l3.41 2.64c.8-2.4 3.04-4.18 5.68-4.18z"
                  />
                </svg>
                {signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}
              </button>

              <div className="pt-4 border-t border-[#F5F0E6]/10 flex items-center gap-2 text-[13px] text-[#A9A193]">
                <ShieldCheck className="w-4 h-4 text-[#FF6A00] shrink-0" />
                <span>Private owner-isolated cloud database</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
