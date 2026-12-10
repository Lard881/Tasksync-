import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, KeyRound, Loader2 } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { session, loading, clearPasswordRecovery } = useAuth();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setSubmitting(false);

    if (updateError) {
      setError(updateError.message);
      return;
    }

    clearPasswordRecovery();
    setUpdated(true);
  };

  if (loading) {
    return (
      <AuthLayout title="Set new password" subtitle="Verifying your recovery link...">
        <div className="flex justify-center py-6">
          <Loader2 className="h-6 w-6 animate-spin text-accent-primary" />
        </div>
      </AuthLayout>
    );
  }

  if (updated) {
    return (
      <AuthLayout
        title="Password updated"
        subtitle="Your new password has been saved"
      >
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-sm text-text-secondary">
            You can now continue to your TaskSync workspace.
          </p>
          <button
            type="button"
            onClick={() => navigate('/tasks', { replace: true })}
            className="w-full rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors cursor-pointer"
          >
            Continue to Workspace
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (!session) {
    return (
      <AuthLayout
        title="Recovery link invalid or expired"
        subtitle="Request a new password reset link to continue"
      >
        <div className="space-y-4 text-center">
          <p className="text-sm text-text-secondary">
            Open the password reset link directly from your email, or request a fresh reset link.
          </p>
          <Link
            to="/forgot-password"
            className="inline-flex w-full items-center justify-center rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors"
          >
            Request New Reset Link
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Set new password"
      subtitle="Choose a strong password for your TaskSync account"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div className="space-y-1.5">
          <label htmlFor="new-password" className="block text-xs font-medium text-text-secondary">
            New password
          </label>
          <input
            id="new-password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 6 characters"
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="confirm-password"
            className="block text-xs font-medium text-text-secondary"
          >
            Confirm new password
          </label>
          <input
            id="confirm-password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter password"
            className="w-full rounded-lg border border-border-subtle bg-bg-canvas px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none focus:ring-2 focus:ring-accent-primary/20"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <KeyRound className="h-4 w-4" />
          )}
          {submitting ? 'Saving password...' : 'Update Password'}
        </button>
      </form>
    </AuthLayout>
  );
}
