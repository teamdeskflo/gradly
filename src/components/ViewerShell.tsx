import React from 'react';
import { BarChart3, UserCircle2 } from 'lucide-react';
import { GradlyLogo } from './GradlyLogo';

export type ViewerPageId = 'analytics' | 'account';

interface ViewerShellProps {
  activePage: ViewerPageId;
  onNavigate: (page: ViewerPageId) => void;
  userEmail: string;
  userName: string;
  children: React.ReactNode;
}

export const ViewerShell: React.FC<ViewerShellProps> = ({
  activePage,
  onNavigate,
  userEmail,
  userName,
  children,
}) => {
  return (
    <div className="min-h-screen bg-[#F5F0E6] text-[#292723] dark:bg-[#10100E] dark:text-[#F5F0E6]">
      <header className="sticky top-0 z-30 border-b border-[#DDD4C3] bg-[#FCF9F4]/95 backdrop-blur dark:border-[#2F2C27] dark:bg-[#191815]/95">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="flex items-center gap-2 focus:outline-none"
              aria-label="Gradly Analytics"
            >
              <GradlyLogo heightClass="h-7" />
            </button>

            <nav aria-label="Viewer Navigation" className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  activePage === 'analytics'
                    ? 'bg-[#292723] text-[#FCF9F4] dark:bg-[#F5F0E6] dark:text-[#10100E]'
                    : 'text-[#6E675C] hover:bg-[#F4EFE6] hover:text-[#292723] dark:text-[#A39B8F] dark:hover:bg-[#22201C] dark:hover:text-[#F5F0E6]'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                Analytics
              </button>
              <button
                type="button"
                onClick={() => onNavigate('account')}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                  activePage === 'account'
                    ? 'bg-[#292723] text-[#FCF9F4] dark:bg-[#F5F0E6] dark:text-[#10100E]'
                    : 'text-[#6E675C] hover:bg-[#F4EFE6] hover:text-[#292723] dark:text-[#A39B8F] dark:hover:bg-[#22201C] dark:hover:text-[#F5F0E6]'
                }`}
              >
                <UserCircle2 className="h-4 w-4" />
                Account
              </button>
            </nav>
          </div>

          <div className="hidden min-w-0 items-center gap-2 text-right sm:flex">
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[#292723] dark:text-[#F5F0E6]">
                {userName || 'Viewer'}
              </div>
              <div className="truncate text-[11px] text-[#6E675C] dark:text-[#A39B8F]">
                {userEmail}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 sm:py-6">{children}</main>
    </div>
  );
};
