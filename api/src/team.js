// Team: the owner adds assistants who log in with their own mobile + password and work in the owner's book.
import express from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from './db.js';
import { requireOwner } from './auth.js';

export const teamRouter = express.Router();

const normMobile = (m) => String(m || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
const out = (u, me) => ({ id: u.id, name: u.name, mobile: u.mobile, role: u.role || 'owner', createdAt: u.createdAt.toISOString(), isMe: u.id === me });

// Everyone in the book can see the team (used to show "edited by" names).
teamRouter.get('/', async (req, res) => {
  const users = await prisma.user.findMany({
    where: { OR: [{ id: req.bookId }, { ownerId: req.bookId }] },
    orderBy: [{ ownerId: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
  });
  res.json({ members: users.map((u) => out(u, req.user.id)) });
});

teamRouter.post('/', requireOwner, async (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 80);
  const mobile = normMobile(req.body?.mobile);
  const password = String(req.body?.password || '');
  if (!name) return res.status(400).json({ error: 'Enter a name.' });
  if (!/^[6-9]\d{9}$/.test(mobile)) return res.status(400).json({ error: 'Enter a valid 10-digit mobile number.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (await prisma.user.findUnique({ where: { mobile } })) return res.status(400).json({ error: 'This mobile number already has an account.' });
  if ((await prisma.user.count({ where: { ownerId: req.user.id } })) >= 10) return res.status(400).json({ error: 'You can add up to 10 team members.' });
  const u = await prisma.user.create({
    data: { name, mobile, passwordHash: await bcrypt.hash(password, 11), ownerId: req.user.id, role: 'assistant' },
  });
  res.json({ member: out(u, req.user.id) });
});

async function myMember(req, res) {
  const u = await prisma.user.findFirst({ where: { id: req.params.id, ownerId: req.user.id } });
  if (!u) res.status(404).json({ error: 'Team member not found.' });
  return u;
}

// Rename or reset password (resetting logs them out of their devices).
teamRouter.patch('/:id', requireOwner, async (req, res) => {
  const u = await myMember(req, res);
  if (!u) return;
  const data = {};
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 80);
    if (!name) return res.status(400).json({ error: 'Enter a name.' });
    data.name = name;
  }
  if (req.body?.password !== undefined) {
    const pw = String(req.body.password);
    if (pw.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    data.passwordHash = await bcrypt.hash(pw, 11);
  }
  const updated = await prisma.user.update({ where: { id: u.id }, data });
  res.json({ member: out(updated, req.user.id) });
});

// Removing a member signs them out everywhere at once (their sessions no longer find a user).
teamRouter.delete('/:id', requireOwner, async (req, res) => {
  const u = await myMember(req, res);
  if (!u) return;
  await prisma.user.delete({ where: { id: u.id } });
  res.json({ ok: true });
});
