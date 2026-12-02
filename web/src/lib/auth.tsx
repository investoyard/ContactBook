import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from './api';
import { clearLocal } from './db';
import { setUnauthorizedHandler, startSync, stopSync } from './sync';
import { removeLock } from './lock';

export interface User {
  id: string; name: string; mobile: string; role?: 'owner' | 'assistant'; bookOwnerName?: string;
  hasRecoveryKey?: boolean; recoveryCreatedAt?: string | null; mustChangePassword?: boolean;
}
interface AuthCtx {
  user: User | null;
  ready: boolean;
  needsSetup: boolean;
  login: (mobile: string, password: string) => Promise<void>;
  setup: (name: string, mobile: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: (mobile: string, password: string, confirm: string) => Promise<void>;
  /** recovery key to show once (after sign-up, recovery or creating a new one) */
  pendingKey: string | null;
  clearPendingKey: () => void;
  recover: (mobile: string, recoveryKey: string, newPassword: string) => Promise<void>;
  createRecoveryKey: (password: string) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  /** password typed at login this session (used when a temporary password must be changed) */
  lastPassword: () => string;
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
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const typedPassword = useRef('');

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
    typedPassword.current = password;
    await signedIn(u);
  };
  const setup = async (name: string, mobile: string, password: string) => {
    const { user: u, recoveryKey } = await api<{ user: User; recoveryKey: string }>('/auth/register', { body: { name, mobile, password } });
    setNeedsSetup(false);
    setPendingKey(recoveryKey); // shown before the app opens
    await signedIn(u);
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    await signedOut();
    await clearLocal();
    removeLock();
  };

  // Deletes the account on the server (owner: all data), then wipes everything on this phone.
  const deleteAccount = async (mobile: string, password: string, confirm: string) => {
    await api('/auth/delete-account', { body: { mobile, password, confirm } });
    // set before signing out: the login page reads it as soon as it appears
    sessionStorage.setItem('cb_notice', 'Your account and all its data have been deleted.');
    await signedOut();
    await clearLocal();
    removeLock();
    localStorage.removeItem('cb_ocr_lang');
  };

  const updateUser = (u: User) => {
    localStorage.setItem(KEY, JSON.stringify(u));
    setUser(u);
  };

  // Forgot password: mobile + recovery key → new password, logged in, and a fresh key to save
  const recover = async (mobile: string, recoveryKey: string, newPassword: string) => {
    const { user: u, recoveryKey: fresh } = await api<{ user: User; recoveryKey: string }>('/auth/recover', { body: { mobile, recoveryKey, newPassword } });
    setPendingKey(fresh);
    await signedIn(u);
  };
  const createRecoveryKey = async (password: string) => {
    const { user: u, recoveryKey } = await api<{ user: User; recoveryKey: string }>('/auth/recovery-key', { body: { password } });
    setPendingKey(recoveryKey);
    updateUser({ ...user!, ...u });
  };
  const changePassword = async (current: string, next: string) => {
    const { user: u } = await api<{ user: User }>('/auth/password', { body: { current, next } });
    typedPassword.current = '';
    if (u) updateUser({ ...user!, ...u });
  };

  return (
    <Ctx.Provider value={{
      user, ready, needsSetup, login, setup, logout, deleteAccount,
      pendingKey, clearPendingKey: () => setPendingKey(null), recover, createRecoveryKey, changePassword,
      lastPassword: () => typedPassword.current,
    }}>
      {children}
    </Ctx.Provider>
  );
}

export const useAuth = () => useContext(Ctx);
