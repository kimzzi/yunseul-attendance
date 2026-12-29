import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { getProfile } from '../lib/work';
import { useResource } from './useResource';

const Auth = createContext(null);
const Workspace = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, value) => setSession(value));
    return () => data.subscription.unsubscribe();
  }, []);
  const userId = session?.user.id;
  const requestProfile = useCallback((signal) => userId ? getProfile(userId, signal) : Promise.resolve(null), [userId]);
  const profileResult = useResource(requestProfile);
  return <Auth.Provider value={{ session, profileResult, configured: Boolean(supabase) }}>{children}</Auth.Provider>;
}

export function useAuth() {
  return useContext(Auth);
}

export function WorkspaceProvider({ profile, clock, retryClock, reloadProfile, children }) {
  return <Workspace.Provider value={{ profile, admin: profile.role === 'admin', clock, retryClock, reloadProfile }}>{children}</Workspace.Provider>;
}

export function useWorkspace() {
  return useContext(Workspace);
}
