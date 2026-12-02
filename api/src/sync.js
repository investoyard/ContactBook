// Offline-first sync.
//   GET  /api/sync?since=ISO  → every contact/event/attachment changed on the server after `since`
//   POST /api/sync            → client pushes its queued edits; last edit (updatedAt) wins
import express from 'express';
import { prisma } from './db.js';

export const syncRouter = express.Router();

const str = (v, max = 500) => {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().slice(0, max);
  return s || null;
};
const date = (v) => {
  if (!v) return null;
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
};
const stamp = (v) => {
  const d = v ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ymd = (d) => (d ? d.toISOString().slice(0, 10) : null);
const iso = (d) => (d ? d.toISOString() : null);

const EVENT_TYPES = ['birthday', 'anniversary', 'wedding', 'condolence', 'opening', 'festival', 'meeting', 'other'];
const PHONE_TYPES = ['mobile', 'whatsapp', 'office', 'home'];

function cleanContact(r) {
  const phones = Array.isArray(r.phones)
    ? r.phones
        .map((p) => ({ number: str(p?.number, 20), type: PHONE_TYPES.includes(p?.type) ? p.type : 'mobile' }))
        .filter((p) => p.number)
        .slice(0, 6)
    : [];
  const tags = Array.isArray(r.tags) ? [...new Set(r.tags.map((t) => str(t, 40)).filter(Boolean))].slice(0, 20) : [];
  return {
    name: str(r.name, 120) || 'Unnamed',
    company: str(r.company, 160),
    designation: str(r.designation, 120),
    email: str(r.email, 160),
    phones,
    address: str(r.address, 600),
    city: str(r.city, 80),
    relation: str(r.relation, 60),
    priority: ['A', 'B', 'C'].includes(r.priority) ? r.priority : null,
    tags,
    referenceId: r.referenceId && UUID.test(r.referenceId) && r.referenceId !== r.id ? r.referenceId : null,
    notes: str(r.notes, 4000),
    lastContactedAt: date(r.lastContactedAt),
  };
}

function cleanEvent(r) {
  return {
    contactId: r.contactId && UUID.test(r.contactId) ? r.contactId : null,
    type: EVENT_TYPES.includes(r.type) ? r.type : 'other',
    name: str(r.name, 160) || 'Event',
    eventOf: str(r.eventOf, 120),
    eventDate: date(r.eventDate) || new Date(),
    place: str(r.place, 300),
    repeatsYearly: !!r.repeatsYearly,
    status: ['attended', 'wished', 'missed'].includes(r.status) ? r.status : null,
    notes: str(r.notes, 4000),
  };
}

function cleanGift(r) {
  const amt = r.amount === '' || r.amount === null || r.amount === undefined ? null : Number(r.amount);
  return {
    contactId: r.contactId && UUID.test(r.contactId) ? r.contactId : null,
    eventId: r.eventId && UUID.test(r.eventId) ? r.eventId : null,
    direction: r.direction === 'received' ? 'received' : 'given',
    kind: ['cash', 'gift', 'other'].includes(r.kind) ? r.kind : 'gift',
    amount: amt !== null && Number.isFinite(amt) && amt >= 0 && amt < 1e10 ? Math.round(amt * 100) / 100 : null,
    item: str(r.item, 200),
    giftDate: date(r.giftDate) || new Date(),
    notes: str(r.notes, 2000),
  };
}

const outGift = (g) => ({
  id: g.id, contactId: g.contactId, eventId: g.eventId, direction: g.direction, kind: g.kind,
  amount: g.amount === null ? null : Number(g.amount), item: g.item, giftDate: ymd(g.giftDate), notes: g.notes,
  createdAt: iso(g.createdAt), updatedAt: iso(g.updatedAt), deletedAt: iso(g.deletedAt), updatedBy: g.updatedBy,
});

const outContact = (c) => ({
  id: c.id, name: c.name, company: c.company, designation: c.designation, email: c.email,
  phones: c.phones, address: c.address, city: c.city, relation: c.relation, priority: c.priority,
  tags: c.tags, referenceId: c.referenceId, notes: c.notes, lastContactedAt: ymd(c.lastContactedAt),
  createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt), deletedAt: iso(c.deletedAt), updatedBy: c.updatedBy,
});
const outEvent = (e) => ({
  id: e.id, contactId: e.contactId, type: e.type, name: e.name, eventOf: e.eventOf,
  eventDate: ymd(e.eventDate), place: e.place, repeatsYearly: e.repeatsYearly, status: e.status, notes: e.notes,
  createdAt: iso(e.createdAt), updatedAt: iso(e.updatedAt), deletedAt: iso(e.deletedAt), updatedBy: e.updatedBy,
});
export const outAttachment = (a) => ({
  id: a.id, contactId: a.contactId, eventId: a.eventId, kind: a.kind, origName: a.origName, mime: a.mime,
  size: a.size, ocrText: a.ocrText, createdAt: iso(a.createdAt), updatedAt: iso(a.updatedAt), deletedAt: iso(a.deletedAt),
  uploaded: true,
});

syncRouter.get('/', async (req, res) => {
  const serverTime = new Date();
  const since = stamp(req.query.since) || new Date(0);
  const where = { userId: req.bookId, syncedAt: { gt: since } };
  const [contacts, events, attachments, gifts] = await Promise.all([
    prisma.contact.findMany({ where }),
    prisma.event.findMany({ where }),
    prisma.attachment.findMany({ where }),
    prisma.gift.findMany({ where }),
  ]);
  res.json({
    serverTime: serverTime.toISOString(),
    contacts: contacts.map(outContact),
    events: events.map(outEvent),
    attachments: attachments.map(outAttachment),
    gifts: gifts.map(outGift),
  });
});

// Upsert one record with last-write-wins. Returns true if the client's version was stored.
async function upsert(model, userId, rec, clean, by) {
  if (!rec || !UUID.test(rec.id || '')) return false;
  const updatedAt = stamp(rec.updatedAt) || new Date();
  const existing = await model.findUnique({ where: { id: rec.id } });
  if (existing && existing.userId !== userId) return false;
  if (existing && existing.updatedAt > updatedAt) return false; // server copy is newer
  const data = { ...clean(rec), updatedAt, deletedAt: stamp(rec.deletedAt), syncedAt: new Date(), updatedBy: by || null };
  if (existing) await model.update({ where: { id: rec.id }, data });
  else await model.create({ data: { ...data, id: rec.id, userId, createdAt: stamp(rec.createdAt) || new Date() } });
  return true;
}

syncRouter.post('/', async (req, res) => {
  const userId = req.bookId; // the shared book (owner's id)
  const by = req.user.id;    // who is editing
  const body = req.body || {};
  const applied = [];
  const rejected = [];
  const pendingRefs = []; // contacts whose reference is created later in the same batch
  const run = async (list, fn) => {
    for (const rec of (Array.isArray(list) ? list : []).slice(0, 500)) {
      try {
        ((await fn(rec)) ? applied : rejected).push(rec.id);
      } catch (err) {
        console.error('sync push error', rec?.id, err.message);
        rejected.push(rec?.id);
      }
    }
  };

  // Contacts first (events may point at them). A reference to a contact that doesn't exist yet is dropped.
  await run(body.contacts, async (rec) => {
    if (rec.referenceId) {
      const ref = await prisma.contact.findFirst({ where: { id: rec.referenceId, userId }, select: { id: true } });
      const inBatch = (body.contacts || []).some((c) => c.id === rec.referenceId);
      if (!ref && !inBatch) rec = { ...rec, referenceId: null };
      if (!ref && inBatch) {
        // create without the link now, link on a second pass
        const ok = await upsert(prisma.contact, userId, { ...rec, referenceId: null }, cleanContact, by);
        if (ok) pendingRefs.push(rec);
        return ok;
      }
    }
    return upsert(prisma.contact, userId, rec, cleanContact, by);
  });
  for (const rec of pendingRefs.splice(0)) {
    await prisma.contact.updateMany({ where: { id: rec.id, userId }, data: { referenceId: rec.referenceId, syncedAt: new Date() } });
  }

  await run(body.events, async (rec) => {
    if (rec.contactId) {
      const c = await prisma.contact.findFirst({ where: { id: rec.contactId, userId }, select: { id: true } });
      if (!c) rec = { ...rec, contactId: null };
    }
    return upsert(prisma.event, userId, rec, cleanEvent, by);
  });

  await run(body.gifts, async (rec) => {
    const r = { ...rec };
    if (r.contactId && !(await prisma.contact.count({ where: { id: r.contactId, userId } }))) r.contactId = null;
    if (r.eventId && !(await prisma.event.count({ where: { id: r.eventId, userId } }))) r.eventId = null;
    return upsert(prisma.gift, userId, r, cleanGift, by);
  });

  // Attachments are created by the upload endpoint; sync may only relink or delete them.
  await run(body.attachments, async (rec) => {
    const a = await prisma.attachment.findFirst({ where: { id: rec.id, userId } });
    if (!a) return false;
    const updatedAt = stamp(rec.updatedAt) || new Date();
    if (a.updatedAt > updatedAt) return false;
    await prisma.attachment.update({
      where: { id: a.id },
      data: {
        contactId: rec.contactId && UUID.test(rec.contactId) ? rec.contactId : null,
        eventId: rec.eventId && UUID.test(rec.eventId) ? rec.eventId : null,
        deletedAt: stamp(rec.deletedAt),
        updatedAt,
        syncedAt: new Date(),
      },
    });
    return true;
  });

  res.json({ applied, rejected });
});
