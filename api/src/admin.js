// Admin screen API (/api/admin). Separate login with ADMIN_PASSWORD from api/.env (no user account involved).
// Every admin action is written to the Node log (deploy/logs) with the admin's IP.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';
import { deleteBook } from './auth.js';

const ADMIN_PASSWORD = String(process.env.ADMIN_PASSWORD || '');
const enabled = ADMIN_PASSWORD.length >= 12;
if (!enabled) console.warn('ADMIN_PASSWORD missing or shorter than 12 characters in .env: admin screen is switched off');

const SECRET = process.env.JWT_SECRET;
const COOKIE = 'cb_admin';
const HOURS = 8;
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './data/uploads');
// Changing ADMIN_PASSWORD in .env logs out every admin session.
const pwTag = crypto.createHash('sha256').update(ADMIN_PASSWORD).digest('base64url').slice(0, 12);

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.COOKIE_SECURE === 'true',
  maxAge: HOURS * 3600 * 1000,
  path: '/api/admin',
});

const audit = (req, what) => console.log(`[admin ${new Date().toISOString()} ${req.ip}] ${what}`);

// 5 wrong passwords per IP → 15-minute lockout
const fails = new Map();
const LOCK_MS = 15 * 60 * 1000;
function locked(ip) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > LOCK_MS) { fails.delete(ip); return false; }
  return f.count >= 5;
}
function addFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > LOCK_MS) fails.set(ip, { count: 1, first: Date.now() });
  else f.count++;
}
function samePassword(a, b) {
  const x = crypto.createHash('sha256').update(a).digest();
  const y = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

export const adminRouter = express.Router();

adminRouter.use((req, res, next) => {
  if (!enabled) return res.status(404).json({ error: 'Not found' });
  res.setHeader('Cache-Control', 'no-store');
  next();
});

adminRouter.post('/login', (req, res) => {
  if (locked(req.ip)) return res.status(429).json({ error: 'Too many wrong attempts. Try again in 15 minutes.' });
  if (!samePassword(String(req.body?.password || ''), ADMIN_PASSWORD)) {
    addFail(req.ip);
    audit(req, 'login FAILED');
    return res.status(401).json({ error: 'Wrong admin password.' });
  }
  fails.delete(req.ip);
  res.cookie(COOKIE, jwt.sign({ adm: 1, t: pwTag }, SECRET, { expiresIn: `${HOURS}h`, audience: 'admin' }), cookieOpts());
  audit(req, 'login ok');
  res.json({ ok: true });
});

function requireAdmin(req, res, next) {
  try {
    const p = jwt.verify(req.cookies?.[COOKIE] || '', SECRET, { audience: 'admin' });
    if (p.t !== pwTag) throw new Error('old password');
    next();
  } catch {
    res.status(401).json({ error: 'Please log in as admin.' });
  }
}

adminRouter.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { ...cookieOpts(), maxAge: undefined });
  res.json({ ok: true });
});

adminRouter.get('/me', requireAdmin, (_req, res) => res.json({ ok: true }));

async function folderSize(dir) {
  let total = 0;
  const walk = async (d) => {
    let items = [];
    try { items = await fs.promises.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const it of items) {
      const p = path.join(d, it.name);
      if (it.isDirectory()) await walk(p);
      else total += (await fs.promises.stat(p).catch(() => ({ size: 0 }))).size;
    }
  };
  await walk(dir);
  return total;
}

adminRouter.get('/stats', requireAdmin, async (_req, res) => {
  const day = 86400000;
  const [owners, assistants, disabled, contacts, events, gifts, photos, devices, new7, new30, active7] = await Promise.all([
    prisma.user.count({ where: { ownerId: null } }),
    prisma.user.count({ where: { ownerId: { not: null } } }),
    prisma.user.count({ where: { disabledAt: { not: null } } }),
    prisma.contact.count({ where: { deletedAt: null } }),
    prisma.event.count({ where: { deletedAt: null } }),
    prisma.gift.count({ where: { deletedAt: null } }),
    prisma.attachment.count({ where: { deletedAt: null } }),
    prisma.pushSubscription.count(),
    prisma.user.count({ where: { ownerId: null, createdAt: { gte: new Date(Date.now() - 7 * day) } } }),
    prisma.user.count({ where: { ownerId: null, createdAt: { gte: new Date(Date.now() - 30 * day) } } }),
    prisma.user.count({ where: { lastSeenAt: { gte: new Date(Date.now() - 7 * day) } } }),
  ]);
  res.json({ owners, assistants, disabled, contacts, events, gifts, photos, devices, new7, new30, active7, storageBytes: await folderSize(UPLOAD_DIR) });
});

const iso = (d) => (d ? d.toISOString() : null);

// All owners with their team and data counts (newest first). ?q= filters by name or mobile.
adminRouter.get('/users', requireAdmin, async (req, res) => {
  const q = String(req.query.q || '').trim();
  const where = { ownerId: null, ...(q ? { OR: [{ name: { contains: q, mode: 'insensitive' } }, { mobile: { contains: q.replace(/\D/g, '') || q } }] } : {}) };
  const owners = await prisma.user.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 500,
    include: { members: { orderBy: { createdAt: 'asc' } }, _count: { select: { subscriptions: true } } },
  });
  const ids = owners.map((o) => o.id);
  const count = async (model) => Object.fromEntries((await model.groupBy({ by: ['userId'], where: { userId: { in: ids }, deletedAt: null }, _count: { _all: true } })).map((r) => [r.userId, r._count._all]));
  const [c, e, g, a] = await Promise.all([count(prisma.contact), count(prisma.event), count(prisma.gift), count(prisma.attachment)]);
  const person = (u) => ({
    id: u.id, name: u.name, mobile: u.mobile, role: u.role || (u.ownerId ? 'assistant' : 'owner'),
    createdAt: iso(u.createdAt), lastSeenAt: iso(u.lastSeenAt), disabledAt: iso(u.disabledAt),
    hasRecoveryKey: !!u.recoveryHash, mustChangePassword: u.mustChangePassword,
  });
  res.json({
    users: owners.map((o) => ({
      ...person(o),
      devices: o._count.subscriptions,
      counts: { contacts: c[o.id] || 0, events: e[o.id] || 0, gifts: g[o.id] || 0, photos: a[o.id] || 0 },
      members: o.members.map(person),
    })),
  });
});

async function findUser(req, res) {
  const u = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!u) res.status(404).json({ error: 'User not found.' });
  return u;
}

// Temporary password; the user must choose a new one after logging in. Logs out all their devices.
adminRouter.post('/users/:id/reset-password', requireAdmin, async (req, res) => {
  const u = await findUser(req, res);
  if (!u) return;
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const temp = Array.from(crypto.randomBytes(8), (b) => chars[b % chars.length]).join('');
  await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(temp, 11), mustChangePassword: true } });
  audit(req, `reset password for ${u.mobile} (${u.id})`);
  res.json({ tempPassword: temp });
});

// Switch an account off / on. A disabled owner also blocks their assistants.
adminRouter.post('/users/:id/disable', requireAdmin, async (req, res) => {
  const u = await findUser(req, res);
  if (!u) return;
  await prisma.user.update({ where: { id: u.id }, data: { disabledAt: new Date() } });
  audit(req, `disabled ${u.mobile} (${u.id})`);
  res.json({ ok: true });
});
adminRouter.post('/users/:id/enable', requireAdmin, async (req, res) => {
  const u = await findUser(req, res);
  if (!u) return;
  await prisma.user.update({ where: { id: u.id }, data: { disabledAt: null } });
  audit(req, `enabled ${u.mobile} (${u.id})`);
  res.json({ ok: true });
});

// Delete: owner → the whole book (same as the user's own Delete account); assistant → just that login.
// The request must repeat the account's mobile number as confirmation.
adminRouter.post('/users/:id/delete', requireAdmin, async (req, res) => {
  const u = await findUser(req, res);
  if (!u) return;
  if (String(req.body?.confirmMobile || '').replace(/\D/g, '').slice(-10) !== u.mobile)
    return res.status(400).json({ error: "Type the account's mobile number to confirm." });
  if (u.ownerId) await prisma.user.delete({ where: { id: u.id } });
  else await deleteBook(u.id);
  audit(req, `DELETED ${u.ownerId ? 'assistant' : 'owner'} ${u.mobile} (${u.id})`);
  res.json({ ok: true });
});
