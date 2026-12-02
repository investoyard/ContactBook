// Per-user preferences, shared by all of the user's devices.
import express from 'express';
import { prisma } from './db.js';
import { requireOwner } from './auth.js';

// WhatsApp template keys (birthday_family = birthday of a family member, etc.)
const TYPES = ['birthday', 'birthday_family', 'anniversary', 'anniversary_family', 'wedding', 'condolence', 'opening', 'festival', 'meeting', 'other'];

export const DEFAULT_SETTINGS = {
  templates: {},           // eventType -> message; empty = app's built-in message
  reminders: { enabled: true, time: '08:00', daysBefore: [0, 1, 7] },
  timezone: 'Asia/Kolkata',
};

export function mergeSettings(data) {
  const d = data && typeof data === 'object' ? data : {};
  return {
    templates: { ...(d.templates || {}) },
    reminders: { ...DEFAULT_SETTINGS.reminders, ...(d.reminders || {}) },
    timezone: d.timezone || DEFAULT_SETTINGS.timezone,
  };
}

function clean(body) {
  const b = body && typeof body === 'object' ? body : {};
  const templates = {};
  for (const t of TYPES) {
    const v = b.templates?.[t];
    if (typeof v === 'string' && v.trim()) templates[t] = v.slice(0, 1000);
  }
  const r = b.reminders || {};
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time : DEFAULT_SETTINGS.reminders.time;
  const daysBefore = Array.isArray(r.daysBefore)
    ? [...new Set(r.daysBefore.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 30))].sort((a, b) => a - b).slice(0, 5)
    : DEFAULT_SETTINGS.reminders.daysBefore;
  let timezone = DEFAULT_SETTINGS.timezone;
  try {
    if (b.timezone) { new Intl.DateTimeFormat('en', { timeZone: b.timezone }); timezone = b.timezone; }
  } catch { /* keep default */ }
  return { templates, reminders: { enabled: r.enabled !== false, time, daysBefore }, timezone };
}

export const settingsRouter = express.Router();

settingsRouter.get('/', async (req, res) => {
  const s = await prisma.userSettings.findUnique({ where: { userId: req.bookId } });
  res.json({ settings: mergeSettings(s?.data), updatedAt: s?.updatedAt?.toISOString() || null });
});

settingsRouter.put('/', requireOwner, async (req, res) => {
  const data = clean(req.body?.settings);
  const s = await prisma.userSettings.upsert({
    where: { userId: req.bookId },
    create: { userId: req.bookId, data },
    update: { data },
  });
  res.json({ settings: mergeSettings(s.data), updatedAt: s.updatedAt.toISOString() });
});
