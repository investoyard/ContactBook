import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { prisma } from './db.js';
import { checkKey, freshKeyData } from './recovery.js';

const COOKIE = 'cb_token';
const MAX_AGE_DAYS = 30;
const SECRET = process.env.JWT_SECRET;
if (!SECRET || SECRET.length < 32) throw new Error('JWT_SECRET missing or too short in .env');

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.COOKIE_SECURE === 'true',
  maxAge: MAX_AGE_DAYS * 24 * 3600 * 1000,
  path: '/',
});

const normMobile = (m) => String(m || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
export const publicUser = (u, owner) => ({
  id: u.id, name: u.name, mobile: u.mobile, role: u.role || 'owner',
  bookOwnerName: u.ownerId ? owner?.name || '' : u.name,
  hasRecoveryKey: !!u.recoveryHash,
  recoveryCreatedAt: u.recoveryCreatedAt ? u.recoveryCreatedAt.toISOString() : null,
  mustChangePassword: !!u.mustChangePassword, // set by the admin reset command
});

// Ties a session to the current password: changing or resetting it logs out other devices.
const pv = (u) => crypto.createHash('sha256').update(u.passwordHash).digest('base64url').slice(0, 12);

function issue(res, user) {
  const token = jwt.sign({ sub: user.id, pv: pv(user) }, SECRET, { expiresIn: `${MAX_AGE_DAYS}d` });
  res.cookie(COOKIE, token, cookieOpts());
}

// Simple in-memory brute-force guard: 8 failures per mobile+IP locks for 15 minutes.
const fails = new Map();
const LOCK_MS = 15 * 60 * 1000;
function tooMany(key) {
  const f = fails.get(key);
  if (!f) return false;
  if (Date.now() - f.first > LOCK_MS) { fails.delete(key); return false; }
  return f.count >= 8;
}
function addFail(key) {
  const f = fails.get(key);
  if (!f || Date.now() - f.first > LOCK_MS) fails.set(key, { count: 1, first: Date.now() });
  else f.count++;
}

// Accounts switched off from the admin screen (a disabled owner also blocks their assistants).
const DISABLED_MSG = 'This account has been disabled. Please contact the ContactBook administrator.';
const isDisabled = (u) => !!(u.disabledAt || u.owner?.disabledAt);

export async function requireUser(req, res, next) {
  try {
    const token = req.cookies?.[COOKIE];
    if (!token) return res.status(401).json({ error: 'Please log in.' });
    const { sub, pv: tokenPv } = jwt.verify(token, SECRET);
    const user = await prisma.user.findUnique({ where: { id: sub }, include: { owner: { select: { id: true, name: true, disabledAt: true } } } });
    if (!user || tokenPv !== pv(user)) return res.status(401).json({ error: 'Please log in again.' });
    if (isDisabled(user)) return res.status(401).json({ error: DISABLED_MSG });
    // "last active" for the admin screen, written at most every 10 minutes
    if (!user.lastSeenAt || Date.now() - user.lastSeenAt.getTime() > 10 * 60 * 1000) {
      prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } }).catch(() => {});
    }
    req.user = user;
    req.bookId = user.ownerId || user.id; // all team members work in the owner's book
    req.isOwner = !user.ownerId;
    next();
  } catch {
    res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
}

export function requireOwner(req, res, next) {
  if (!req.isOwner) return res.status(403).json({ error: 'Only the account owner can do this.' });
  next();
}

export const authRouter = express.Router();

// First run: tells the app whether to show "Create account" instead of login.
authRouter.get('/status', async (_req, res) => {
  const count = await prisma.user.count();
  res.json({ needsSetup: count === 0 });
});

// Open registration: anyone can create an owner account, which gets its own private book.
// Limited to 5 new accounts per IP per hour so a script can't flood the server.
const signups = new Map();
const SIGNUP_WINDOW_MS = 60 * 60 * 1000;
function signupAllowed(ip) {
  const now = Date.now();
  const recent = (signups.get(ip) || []).filter((t) => now - t < SIGNUP_WINDOW_MS);
  signups.set(ip, recent);
  return recent.length < 5;
}

async function register(req, res) {
  if (!signupAllowed(req.ip)) return res.status(429).json({ error: 'Too many new accounts from this network. Try again in an hour.' });
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const mobile = normMobile(req.body?.mobile);
  const password = String(req.body?.password || '');
  if (!name) return res.status(400).json({ error: 'Enter your name.' });
  if (!/^[6-9]\d{9}$/.test(mobile)) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (await prisma.user.findUnique({ where: { mobile } })) return res.status(400).json({ error: 'This mobile number already has an account. Please log in.' });
  const rec = await freshKeyData();
  const user = await prisma.user.create({ data: { name, mobile, passwordHash: await bcrypt.hash(password, 11), ...rec.data } });
  signups.get(req.ip).push(Date.now());
  issue(res, user);
  // the recovery key is shown once by the app; only its hash is kept
  res.json({ user: publicUser(user), recoveryKey: rec.key });
}
authRouter.post('/register', register);
authRouter.post('/setup', register); // older app versions call /setup for the first account

authRouter.post('/login', async (req, res) => {
  const mobile = normMobile(req.body?.mobile);
  const password = String(req.body?.password || '');
  const key = `${mobile}|${req.ip}`;
  if (tooMany(key)) return res.status(429).json({ error: 'Too many wrong attempts. Try again in 15 minutes.' });
  const user = mobile ? await prisma.user.findUnique({ where: { mobile }, include: { owner: { select: { name: true, disabledAt: true } } } }) : null;
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    addFail(key);
    return res.status(401).json({ error: 'Wrong mobile number or password.' });
  }
  fails.delete(key);
  if (isDisabled(user)) return res.status(403).json({ error: DISABLED_MSG });
  issue(res, user);
  res.json({ user: publicUser(user, user.owner) });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
  res.json({ ok: true });
});

authRouter.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user, req.user.owner) }));

authRouter.post('/password', requireUser, async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await bcrypt.compare(String(current || ''), req.user.passwordHash)))
    return res.status(400).json({ error: 'Current password is wrong.' });
  if (String(next || '').length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  const updated = await prisma.user.update({
    where: { id: req.user.id },
    data: { passwordHash: await bcrypt.hash(String(next), 11), mustChangePassword: false },
    include: { owner: { select: { name: true } } },
  });
  issue(res, updated); // keep this device logged in; other devices must log in again
  res.json({ ok: true, user: publicUser(updated, updated.owner) });
});

// ---- Forgot password (owners): recovery key ----
// New key (replaces the old one). Needs the current password.
authRouter.post('/recovery-key', requireUser, async (req, res) => {
  if (!req.isOwner) return res.status(403).json({ error: `Only the account owner has a recovery key. Ask ${req.user.owner?.name || 'your owner'} if you forget your password.` });
  if (!(await bcrypt.compare(String(req.body?.password || ''), req.user.passwordHash)))
    return res.status(400).json({ error: 'Password is wrong.' });
  const rec = await freshKeyData();
  const updated = await prisma.user.update({ where: { id: req.user.id }, data: rec.data });
  res.json({ recoveryKey: rec.key, user: publicUser(updated) });
});

// Mobile + recovery key + new password → password changed, logged in, and a NEW key (the old one is used up).
authRouter.post('/recover', async (req, res) => {
  const mobile = normMobile(req.body?.mobile);
  const next = String(req.body?.newPassword || '');
  const key = `recover|${mobile}|${req.ip}`;
  if (tooMany(key)) return res.status(429).json({ error: 'Too many wrong attempts. Try again in 15 minutes.' });
  if (next.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters.' });
  const user = mobile ? await prisma.user.findUnique({ where: { mobile }, include: { owner: { select: { name: true } } } }) : null;
  if (user?.ownerId) return res.status(400).json({ error: `Ask ${user.owner?.name || 'your account owner'} to reset your password from More → Team.` });
  if (!user || !(await checkKey(req.body?.recoveryKey, user.recoveryHash))) {
    addFail(key);
    return res.status(401).json({ error: user && !user.recoveryHash
      ? 'This account has no recovery key yet. Contact your administrator to reset the password.'
      : 'Wrong mobile number or recovery key.' });
  }
  fails.delete(key);
  if (user.disabledAt) return res.status(403).json({ error: DISABLED_MSG });
  const rec = await freshKeyData();
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await bcrypt.hash(next, 11), mustChangePassword: false, ...rec.data },
  });
  console.log(`password recovered with recovery key: ${user.id}`);
  issue(res, updated); // also logs out every other device (token is tied to the password)
  res.json({ user: publicUser(updated), recoveryKey: rec.key });
});

// ---- Delete account (with all data) ----
// Works from the More screen or the login page: needs mobile + password + the word DELETE, so no session is required.
// Owner: erases the whole book (contacts, events, gifts, photos on disk, settings, reminders, team logins).
// Assistant: removes only their own login; the owner's book stays.
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './data/uploads');

export async function deleteBook(ownerId) {
  await prisma.$transaction([
    prisma.reminderLog.deleteMany({ where: { userId: ownerId } }),
    prisma.gift.deleteMany({ where: { userId: ownerId } }),
    prisma.attachment.deleteMany({ where: { userId: ownerId } }),
    prisma.event.deleteMany({ where: { userId: ownerId } }),
    prisma.contact.updateMany({ where: { userId: ownerId }, data: { referenceId: null } }),
    prisma.contact.deleteMany({ where: { userId: ownerId } }),
    // settings, push subscriptions and team members are removed with the user (onDelete: Cascade)
    prisma.user.delete({ where: { id: ownerId } }),
  ]);
  // card / invitation photos
  const dir = path.join(UPLOAD_DIR, ownerId);
  if (path.dirname(dir) === UPLOAD_DIR) await fs.promises.rm(dir, { recursive: true, force: true });
}

authRouter.post('/delete-account', async (req, res) => {
  const mobile = normMobile(req.body?.mobile);
  const password = String(req.body?.password || '');
  if (String(req.body?.confirm || '').trim().toUpperCase() !== 'DELETE') return res.status(400).json({ error: 'Type DELETE to confirm.' });
  const key = `${mobile}|${req.ip}`;
  if (tooMany(key)) return res.status(429).json({ error: 'Too many wrong attempts. Try again in 15 minutes.' });
  const user = mobile ? await prisma.user.findUnique({ where: { mobile } }) : null;
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    addFail(key);
    return res.status(401).json({ error: 'Wrong mobile number or password.' });
  }
  fails.delete(key);
  if (user.ownerId) await prisma.user.delete({ where: { id: user.id } }); // assistant: only their login
  else await deleteBook(user.id);
  console.log(`account deleted: ${user.ownerId ? 'assistant' : 'owner'} ${user.id}`);
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
  res.json({ ok: true, role: user.ownerId ? 'assistant' : 'owner' });
});
