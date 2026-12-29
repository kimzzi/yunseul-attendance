import { createContext, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const Auth = createContext(null);
const Workspace = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, value) => setSession(value));
    return () => data.subscription.unsubscribe();
  }, []);
  return <Auth.Provider value={{ session, configured: Boolean(supabase) }}>{children}</Auth.Provider>;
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
