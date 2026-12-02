// One-time recovery keys for "Forgot password" (owners). Only a bcrypt hash is stored.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

// No 0/O, 1/I/L, so it's easy to read out and type. 12 characters ≈ 59 bits.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function newRecoveryKey() {
  const bytes = crypto.randomBytes(12);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

/** "k7qm 2xpa-9rtd" → "K7QM2XPA9RTD" (spaces, dashes and case don't matter when typing it back). */
export const normalizeKey = (k) => String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export const hashKey = (k) => bcrypt.hash(normalizeKey(k), 11);
export const checkKey = (k, hash) => !!hash && bcrypt.compare(normalizeKey(k), hash);

/** Data to store on the user for a freshly generated key; returns { key, data }. */
export async function freshKeyData() {
  const key = newRecoveryKey();
  return { key, data: { recoveryHash: await hashKey(key), recoveryCreatedAt: new Date() } };
}
