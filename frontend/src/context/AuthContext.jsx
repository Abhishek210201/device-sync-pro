import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, refreshSession, refreshStore, tokenStore } from "../lib/api";

const AuthContext = createContext(null);
const ANON = { status: "anon", user: null, device: null };

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ status: "loading", user: null, device: null });

  // Restore the session from the refresh cookie when the app loads.
  useEffect(() => {
    let active = true;
    refreshSession()
      .then((data) => {
        if (active) setSession({ status: "ready", user: data.user, device: data.device });
      })
      .catch(() => {
        if (active) setSession(ANON);
      });

    const expired = () => setSession(ANON);
    window.addEventListener("dsp:session-expired", expired);
    return () => {
      active = false;
      window.removeEventListener("dsp:session-expired", expired);
    };
  }, []);

  const signIn = useCallback((data) => {
    tokenStore.set(data.accessToken);
    refreshStore.set(data.refreshToken);
    setSession({ status: "ready", user: data.user, device: data.device });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      // Even if the request fails, clear local state so the user is signed out here.
    }
    tokenStore.set(null);
    refreshStore.set(null);
    setSession(ANON);
  }, []);

  const renameDevice = useCallback((name) => {
    setSession((s) => (s.device ? { ...s, device: { ...s.device, name } } : s));
  }, []);

  const value = useMemo(() => ({ ...session, signIn, signOut, renameDevice }), [session, signIn, signOut, renameDevice]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
