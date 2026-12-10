import { useLayoutEffect, type ReactNode } from 'react';
import { AlertTriangle, Ticket } from 'lucide-react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { getPendingInviteCode } from '../../lib/inviteStorage';
import { useTheme } from '../../context/ThemeContext';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const pendingCode = getPendingInviteCode();
  const { resolvedTheme } = useTheme();

  // Keep Auth screens consistently Light without altering the user's saved Settings theme
  useLayoutEffect(() => {
    document.documentElement.classList.remove('dark');
    return () => {
      if (resolvedTheme === 'dark') {
        document.documentElement.classList.add('dark');
      }
    };
  }, [resolvedTheme]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg-canvas px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        {/* Brand Header (No theme switcher on Auth screens) */}
        <div className="flex flex-col items-center text-center">
          <img
            src="/icons/icon-192.svg"
            alt="TaskSync logo"
            className="mb-3 h-11 w-11 rounded-xl shadow-sm"
          />
          <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
            {title}
          </h1>
          <p className="mt-1 text-sm text-text-muted">{subtitle}</p>
        </div>

        {/* Pending Invite Code Banner */}
        {pendingCode && (
          <div className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-accent-soft px-4 py-3 text-xs text-accent-soft-text">
            <Ticket className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Invite code <strong className="font-semibold">{pendingCode}</strong> is saved.
              Sign in or create an account to join the workspace automatically.
            </span>
          </div>
        )}

        {/* Missing .env Warning */}
        {!isSupabaseConfigured && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Supabase is not configured yet. Copy <code>.env.example</code> to <code>.env</code>{' '}
              and add your Supabase URL &amp; anon key.
            </span>
          </div>
        )}

        {/* Main Card */}
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-sm sm:p-7">
          {children}
        </div>

        {footer && (
          <div className="text-center text-sm text-text-muted">{footer}</div>
        )}
      </div>
    </div>
  );
}
