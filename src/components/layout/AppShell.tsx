import type { ReactNode } from 'react';
import { DesktopSidebar } from './DesktopSidebar';
import { MobileTopBar } from './MobileTopBar';
import { MobileBottomNav } from './MobileBottomNav';
import { useAuth } from '../../context/AuthContext';
import type { TaskFilter } from '../../types/database';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';

interface AppShellProps {
  activeTaskFilter: TaskFilter;
  onSelectTaskFilter: (filter: TaskFilter) => void;
  children: ReactNode;
}

export function AppShell({
  activeTaskFilter,
  onSelectTaskFilter,
  children,
}: AppShellProps) {
  const { inviteNotice, clearInviteNotice } = useAuth();

  return (
    <div className="flex min-h-screen w-full bg-bg-canvas text-text-primary">
      {/* Desktop Fixed Left Sidebar */}
      <DesktopSidebar
        activeTaskFilter={activeTaskFilter}
        onSelectTaskFilter={onSelectTaskFilter}
      />

      {/* Right Column: Mobile Top Bar + Main Content + Mobile Bottom Tabs */}
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />

        {inviteNotice && (
          <div
            className={`mx-4 mt-3 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs md:mx-6 md:mt-4 ${
              inviteNotice.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {inviteNotice.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" />
              )}
              <span>{inviteNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={clearInviteNotice}
              aria-label="Dismiss invite notification"
              className="rounded p-0.5 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="flex-1 px-4 py-5 pb-24 md:px-8 md:py-6 md:pb-8">
          {children}
        </main>

        <MobileBottomNav />
      </div>
    </div>
  );
}
