import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, LogIn, UserPlus } from 'lucide-react';
import { AuthLayout } from '../../components/auth/AuthLayout';
import { useAuth } from '../../context/AuthContext';
import { clearPendingInviteCode, savePendingInviteCode } from '../../lib/inviteStorage';
import { supabase } from '../../lib/supabase';

export function JoinInvitePage() {
  const { inviteCode = '' } = useParams();
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  const normalizedCode = inviteCode.trim().toUpperCase();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [joinedWorkspaceName, setJoinedWorkspaceName] = useState<string | null>(null);

  useEffect(() => {
    if (loading) return;

    // Logged out: persist invite code in sessionStorage so login/signup completes the join.
    if (!user) {
      if (normalizedCode) {
        savePendingInviteCode(normalizedCode);
      }
      return;
    }

    // Logged in: join workspace immediately via security-definer RPC.
    let active = true;
    const joinNow = async () => {
      if (!normalizedCode) {
        setError('Missing invite code in URL.');
        return;
      }

      setJoining(true);
      setError(null);
      const { data, error: rpcError } = await supabase.rpc('join_workspace_by_code', {
        code: normalizedCode,
      });

      if (!active) return;
      clearPendingInviteCode();
      setJoining(false);

      if (rpcError) {
        setError(rpcError.message || 'Could not join workspace with this invite code.');
        return;
      }

      const joined = Array.isArray(data) ? data[0] : data;
      setJoinedWorkspaceName(joined?.workspace_name ?? normalizedCode);
    };

    joinNow();
    return () => {
      active = false;
    };
  }, [loading, user, normalizedCode]);

  if (loading || joining) {
    return (
      <AuthLayout
        title="Joining workspace"
        subtitle={`Processing invite code ${normalizedCode}...`}
      >
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-accent-primary" />
          <p className="text-sm text-text-muted">Connecting you to the workspace...</p>
        </div>
      </AuthLayout>
    );
  }

  if (user && joinedWorkspaceName) {
    return (
      <AuthLayout
        title="Workspace joined!"
        subtitle="You now have member access to tasks and documents"
      >
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <p className="text-sm text-text-secondary">
            Welcome to <strong className="text-text-primary">{joinedWorkspaceName}</strong>.
          </p>
          <button
            type="button"
            onClick={() => navigate('/tasks', { replace: true })}
            className="w-full rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors cursor-pointer"
          >
            Open Workspace
          </button>
        </div>
      </AuthLayout>
    );
  }

  if (user && error) {
    return (
      <AuthLayout
        title="Unable to join workspace"
        subtitle="We couldn't verify this invite link"
      >
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400">
            <AlertCircle className="h-6 w-6" />
          </div>
          <p className="text-sm text-text-secondary">{error}</p>
          <Link
            to="/tasks"
            className="inline-flex w-full items-center justify-center rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors"
          >
            Go to Dashboard
          </Link>
        </div>
      </AuthLayout>
    );
  }

  // Logged-out view: guide user to Sign In or Sign Up while code stays saved in sessionStorage.
  return (
    <AuthLayout
      title="You're invited!"
      subtitle={`Sign in or create an account to join workspace ${normalizedCode}`}
    >
      <div className="space-y-3">
        <Link
          to="/login"
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent-primary px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-primary-hover transition-colors"
        >
          <LogIn className="h-4 w-4" />
          Sign In to Join
        </Link>

        <Link
          to="/signup"
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-border-subtle bg-bg-canvas px-4 py-2.5 text-sm font-medium text-text-primary hover:bg-bg-subtle transition-colors"
        >
          <UserPlus className="h-4 w-4" />
          Create New Account
        </Link>
      </div>
    </AuthLayout>
  );
}
