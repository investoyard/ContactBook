import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import { clearLocal } from './db';
import { setUnauthorizedHandler, startSync, stopSync } from './sync';
import { removeLock } from './lock';

export interface User { id: string; name: string; mobile: string; role?: 'owner' | 'assistant'; bookOwnerName?: string }
interface AuthCtx {
  user: User | null;
  ready: boolean;
  needsSetup: boolean;
  login: (mobile: string, password: string) => Promise<void>;
  setup: (name: string, mobile: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx);
const KEY = 'cb_user';

export function AuthProvider({ children }: { children: ReactNode }) {
  // Remembered user lets the app open offline; the server cookie is checked when online.
  const [user, setUser] = useState<User | null>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) || 'null');
    } catch {
      return null;
    }
  });
  const [ready, setReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);

  const signedIn = useCallback(async (u: User) => {
    const prev = localStorage.getItem(KEY);
    if (prev && JSON.parse(prev).id !== u.id) await clearLocal(); // different person: don't mix data
    localStorage.setItem(KEY, JSON.stringify(u));
    setUser(u);
  }, []);

  const signedOut = useCallback(async () => {
    stopSync();
    localStorage.removeItem(KEY);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signedOut());
    (async () => {
      try {
        const { user: u } = await api<{ user: User }>('/auth/me');
        await signedIn(u);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await signedOut();
          const s = await api<{ needsSetup: boolean }>('/auth/status').catch(() => ({ needsSetup: false }));
          setNeedsSetup(s.needsSetup);
        }
        // status 0 = offline: keep the remembered user
      } finally {
        setReady(true);
      }
    })();
  }, [signedIn, signedOut]);

  useEffect(() => {
    if (user) startSync();
  }, [user]);

  const login = async (mobile: string, password: string) => {
    const { user: u } = await api<{ user: User }>('/auth/login', { body: { mobile, password } });
    await signedIn(u);
  };
  const setup = async (name: string, mobile: string, password: string) => {
    const { user: u } = await api<{ user: User }>('/auth/register', { body: { name, mobile, password } });
    setNeedsSetup(false);
    await signedIn(u);
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    await signedOut();
    await clearLocal();
    removeLock();
  };

  return <Ctx.Provider value={{ user, ready, needsSetup, login, setup, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
