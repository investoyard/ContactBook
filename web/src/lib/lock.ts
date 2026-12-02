// App lock: a PIN (and optionally fingerprint / Face ID) asked when the app opens or comes back
// after a while. It guards this phone only; the server login stays as it is.
import { useEffect, useState } from 'react';

const KEY = 'cb_lock';

export interface LockConfig {
  pinHash: string;
  salt: string;
  timeoutSec: number; // 0 = lock every time the app is left
  bioId?: string | null; // WebAuthn credential id (base64url)
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export function getLock(): LockConfig | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}
function setLock(c: LockConfig | null) {
  if (c) localStorage.setItem(KEY, JSON.stringify(c));
  else localStorage.removeItem(KEY);
  emit();
}

async function hashPin(pin: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 150000 }, key, 256);
  return b64(bits);
}

export async function setPin(pin: string, timeoutSec?: number) {
  const salt = b64(rand(16));
  const cur = getLock();
  setLock({ pinHash: await hashPin(pin, salt), salt, timeoutSec: timeoutSec ?? cur?.timeoutSec ?? 60, bioId: cur?.bioId ?? null });
}

export async function verifyPin(pin: string) {
  const c = getLock();
  return !!c && (await hashPin(pin, c.salt)) === c.pinHash;
}

export function setTimeoutSec(timeoutSec: number) {
  const c = getLock();
  if (c) setLock({ ...c, timeoutSec });
}

export function removeLock() {
  setLock(null);
  locked = false;
  emit();
}

// ---- fingerprint / Face ID (WebAuthn platform authenticator) ----
export async function bioAvailable() {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

export async function enableBio(userName: string) {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: rand(32),
      rp: { name: 'ContactBook', id: location.hostname },
      user: { id: rand(16), name: userName, displayName: userName },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Fingerprint setup was cancelled.');
  const c = getLock();
  if (c) setLock({ ...c, bioId: b64(cred.rawId) });
}

export function disableBio() {
  const c = getLock();
  if (c) setLock({ ...c, bioId: null });
}

export async function unlockWithBio() {
  const c = getLock();
  if (!c?.bioId) return false;
  const res = await navigator.credentials.get({
    publicKey: { challenge: rand(32), rpId: location.hostname, allowCredentials: [{ type: 'public-key', id: unb64(c.bioId) }], userVerification: 'required', timeout: 60000 },
  });
  return !!res;
}

// ---- locked state ----
let locked = !!getLock(); // locked when the app starts
let hiddenAt = 0;
const listeners = new Set<() => void>();
function emit() {
  listeners.forEach((fn) => fn());
}
export function unlock() {
  locked = false;
  emit();
}
export function lockNow() {
  if (getLock()) {
    locked = true;
    emit();
  }
}

document.addEventListener('visibilitychange', () => {
  const c = getLock();
  if (!c) return;
  if (document.visibilityState === 'hidden') hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt >= c.timeoutSec * 1000) lockNow();
});

export function useLock() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, []);
  return { locked: locked && !!getLock(), config: getLock() };
}
