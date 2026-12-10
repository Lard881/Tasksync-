import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { clearPendingInviteCode, getPendingInviteCode } from '../lib/inviteStorage';
import type { Profile } from '../types/database';

export interface InviteNotice {
  type: 'success' | 'error';
  message: string;
}

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  isPasswordRecovery: boolean;
  inviteNotice: InviteNotice | null;
  clearInviteNotice: () => void;
  clearPasswordRecovery: () => void;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<InviteNotice | null>(null);
  const joiningInviteRef = useRef(false);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!error && data) {
      setProfile(data as Profile);
    }
  }, []);

  const processPendingInvite = useCallback(async () => {
    const code = getPendingInviteCode();
    if (!code || joiningInviteRef.current) return;

    joiningInviteRef.current = true;
    try {
      const { data, error } = await supabase.rpc('join_workspace_by_code', { code });
      clearPendingInviteCode();

      if (error) {
        setInviteNotice({
          type: 'error',
          message: error.message || `Could not join workspace with code ${code}.`,
        });
        return;
      }

      const joined = Array.isArray(data) ? data[0] : data;
      const workspaceName = joined?.workspace_name ?? code;
      setInviteNotice({
        type: 'success',
        message: `You joined "${workspaceName}"!`,
      });
    } finally {
      joiningInviteRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!isMounted) return;
      const currentSession = data.session ?? null;
      setSession(currentSession);
      if (currentSession?.user) {
        loadProfile(currentSession.user.id);
        processPendingInvite();
      }
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      setSession(nextSession);

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (nextSession?.user) {
        loadProfile(nextSession.user.id);
        if (event !== 'PASSWORD_RECOVERY') {
          processPendingInvite();
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadProfile, processPendingInvite]);

  const refreshProfile = useCallback(async () => {
    if (session?.user) {
      await loadProfile(session.user.id);
    }
  }, [session?.user, loadProfile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setIsPasswordRecovery(false);
  }, []);

  const clearInviteNotice = useCallback(() => setInviteNotice(null), []);
  const clearPasswordRecovery = useCallback(() => setIsPasswordRecovery(false), []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        loading,
        isPasswordRecovery,
        inviteNotice,
        clearInviteNotice,
        clearPasswordRecovery,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
