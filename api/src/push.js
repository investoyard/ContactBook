// Push reminders: devices subscribe, and a job checks every minute whether it's reminder time
// in the user's timezone, then sends one notification per "today / tomorrow / in N days" group.
import express from 'express';
import * as webpush from 'web-push';
import { prisma } from './db.js';
import { mergeSettings } from './settings.js';

const PUB = process.env.VAPID_PUBLIC_KEY;
const PRIV = process.env.VAPID_PRIVATE_KEY;
const enabled = !!(PUB && PRIV);
if (enabled) webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'https://contacts.finwave.co', PUB, PRIV);
else console.warn('VAPID keys missing in .env: push reminders are off');

export const pushRouter = express.Router();

pushRouter.get('/key', (_req, res) => res.json({ key: enabled ? PUB : null }));

pushRouter.post('/subscribe', async (req, res) => {
  const s = req.body?.subscription;
  if (!s?.endpoint || !/^https:\/\//.test(s.endpoint) || !s.keys?.p256dh || !s.keys?.auth) return res.status(400).json({ error: 'Bad subscription' });
  await prisma.pushSubscription.upsert({
    where: { endpoint: s.endpoint },
    create: { userId: req.user.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) },
    update: { userId: req.user.id, p256dh: s.keys.p256dh, auth: s.keys.auth },
  });
  res.json({ ok: true });
});

pushRouter.post('/unsubscribe', async (req, res) => {
  const endpoint = String(req.body?.endpoint || '');
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: req.user.id } });
  res.json({ ok: true });
});

pushRouter.post('/test', async (req, res) => {
  const sent = await sendToUser(req.user.id, { title: 'ContactBook reminders are on ✅', body: 'You will get event reminders on this device.', url: '/', tag: 'cb-test' });
  if (!sent) return res.status(400).json({ error: 'This device is not subscribed. Turn reminders on first.' });
  res.json({ ok: true, sent });
});

/** Sends to one person's devices, or with { book: true } to every team member's devices in that book. */
async function sendToUser(userId, payload, { book = false } = {}) {
  if (!enabled) return 0;
  const where = book ? { user: { OR: [{ id: userId }, { ownerId: userId }] } } : { userId };
  const subs = await prisma.pushSubscription.findMany({ where });
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 6 * 3600 });
      await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastSuccessAt: new Date() } });
      sent++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {});
      else console.error('push failed', err.statusCode, err.body || err.message);
    }
  }
  return sent;
}

// ---- date helpers on YYYY-MM-DD strings ----
const pad = (n) => String(n).padStart(2, '0');
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = 1..12
function addDays(ymd, n) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function nextOccurrence(eventYmd, yearly, todayYmd) {
  if (!yearly) return eventYmd >= todayYmd ? eventYmd : null;
  const [, m, d] = eventYmd.split('-').map(Number);
  const ty = Number(todayYmd.slice(0, 4));
  const make = (y) => `${y}-${pad(m)}-${pad(Math.min(d, daysIn(y, m)))}`;
  const o = make(ty);
  return o >= todayYmd ? o : make(ty + 1);
}
function nowIn(tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { today: `${p.year}-${p.month}-${p.day}`, hhmm: `${p.hour}:${p.minute}` };
}

const EMOJI = { birthday: '🎂', anniversary: '💐', wedding: '💍', condolence: '🕯️', opening: '🎉', festival: '🪔', meeting: '🤝', other: '📌' };
const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

function line(e, occ) {
  const who = e.contact?.name;
  let what = e.name;
  if ((e.type === 'birthday' || e.type === 'anniversary') && e.repeatsYearly) {
    const y = Number(occ.slice(0, 4)) - e.eventDate.getUTCFullYear();
    if (e.eventDate.getUTCFullYear() > 1904 && y > 0) what = `${ordinal(y)} ${e.type}`;
  }
  const of = e.eventOf && e.eventOf !== 'Self' ? ` of ${e.eventOf}` : '';
  return `${EMOJI[e.type] || '📌'} ${who ? `${who} – ` : ''}${what}${of}`;
}

/** Sends due reminders for one user. Exported for testing. */
export async function remindUser(user, { force = false } = {}) {
  const st = mergeSettings(user.settings?.data);
  if (!st.reminders.enabled) return 0;
  const { today, hhmm } = nowIn(st.timezone);
  if (!force && hhmm < st.reminders.time) return 0;

  const events = await prisma.event.findMany({ where: { userId: user.id, deletedAt: null }, include: { contact: { select: { name: true, deletedAt: true } } } });
  let total = 0;
  for (const off of st.reminders.daysBefore) {
    const target = addDays(today, off);
    const due = events.filter((e) => !e.contact?.deletedAt && nextOccurrence(e.eventDate.toISOString().slice(0, 10), e.repeatsYearly, today) === target);
    const fresh = [];
    for (const e of due) {
      try {
        await prisma.reminderLog.create({ data: { userId: user.id, eventId: e.id, occurrence: new Date(`${target}T00:00:00Z`), daysBefore: off } });
        fresh.push(e);
      } catch (err) {
        if (err.code !== 'P2002') throw err; // P2002 = already reminded
      }
    }
    if (!fresh.length) continue;
    const title = off === 0 ? `🎉 Today – ${fresh.length} event${fresh.length > 1 ? 's' : ''}` : off === 1 ? `Tomorrow – ${fresh.length} event${fresh.length > 1 ? 's' : ''}` : `In ${off} days – ${fresh.length} event${fresh.length > 1 ? 's' : ''}`;
    const lines = fresh.slice(0, 4).map((e) => line(e, target));
    if (fresh.length > 4) lines.push(`+${fresh.length - 4} more`);
    const sent = await sendToUser(user.id, { title, body: lines.join('\n'), url: off === 0 ? '/' : '/events', tag: `cb-${target}-${off}` }, { book: true });
    if (!sent) {
      // no device got it (push service down?): forget the log so the next tick tries again
      await prisma.reminderLog.deleteMany({ where: { eventId: { in: fresh.map((e) => e.id) }, occurrence: new Date(`${target}T00:00:00Z`), daysBefore: off } });
    }
    total += sent;
  }
  return total;
}

let busy = false;
async function tick() {
  if (busy || !enabled) return;
  busy = true;
  try {
    // book owners where the owner or any team member has a device subscribed
    const users = await prisma.user.findMany({
      where: { ownerId: null, OR: [{ subscriptions: { some: {} } }, { members: { some: { subscriptions: { some: {} } } } }] },
      include: { settings: true },
    });
    for (const u of users) await remindUser(u).catch((err) => console.error('reminder error', u.id, err.message));
  } catch (err) {
    console.error('reminder tick failed', err.message);
  } finally {
    busy = false;
  }
}

export function startReminderJob() {
  setTimeout(tick, 15000);
  setInterval(tick, 60000);
}
