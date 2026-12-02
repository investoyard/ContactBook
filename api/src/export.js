// Excel exports (SheetJS, same package as ENTRYWEB).
import express from 'express';
import * as XLSX from 'xlsx';
import { prisma } from './db.js';
import { nextOccurrence } from './push.js';

export const exportRouter = express.Router();

const dmy = (d) => (d ? d.toISOString().slice(0, 10).split('-').reverse().join('-') : '');
const ymdToDmy = (s) => (s ? s.split('-').reverse().join('-') : '');
const PHONE = { mobile: 'Mobile', whatsapp: 'WhatsApp', office: 'Office', home: 'Home' };
const TYPE = { birthday: 'Birthday', anniversary: 'Anniversary', wedding: 'Wedding', condolence: 'Condolence', opening: 'Opening', festival: 'Festival', meeting: 'Meeting', other: 'Other' };

function send(res, wb, name) {
  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(buf);
}

function sheet(rows, widths) {
  const ws = XLSX.utils.json_to_sheet(rows);
  if (widths) ws['!cols'] = widths.map((w) => ({ wch: w }));
  return ws;
}

const stamp = () => new Date().toISOString().slice(0, 10);

exportRouter.get('/contacts.xlsx', async (req, res) => {
  const where = { userId: req.bookId, deletedAt: null };
  if (req.query.relation) where.relation = String(req.query.relation);
  if (req.query.tag) where.tags = { has: String(req.query.tag) };
  const contacts = await prisma.contact.findMany({ where, orderBy: { name: 'asc' }, include: { reference: { select: { name: true } } } });
  const rows = contacts.map((c) => {
    const phones = Array.isArray(c.phones) ? c.phones : [];
    return {
      Name: c.name,
      'Mobile 1': phones[0]?.number || '',
      'Mobile 2': phones[1]?.number || '',
      'Other numbers': phones.slice(2).map((p) => `${p.number} (${PHONE[p.type] || p.type})`).join(', '),
      Email: c.email || '',
      Company: c.company || '',
      Designation: c.designation || '',
      Relation: c.relation || '',
      Priority: c.priority || '',
      Tags: (c.tags || []).join(', '),
      City: c.city || '',
      Address: c.address || '',
      'Introduced by': c.reference?.name || '',
      'Last contacted': dmy(c.lastContactedAt),
      Notes: c.notes || '',
    };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(rows, [24, 13, 13, 22, 26, 26, 18, 14, 8, 20, 14, 40, 20, 13, 30]), 'Contacts');
  const suffix = req.query.tag ? `-${String(req.query.tag).replace(/[^\w-]+/g, '_')}` : req.query.relation ? `-${String(req.query.relation).replace(/[^\w-]+/g, '_')}` : '';
  send(res, wb, `contacts${suffix}-${stamp()}.xlsx`);
});

exportRouter.get('/events.xlsx', async (req, res) => {
  const userId = req.bookId;
  const today = new Date().toISOString().slice(0, 10);
  const [events, gifts] = await Promise.all([
    prisma.event.findMany({ where: { userId, deletedAt: null }, include: { contact: { select: { name: true, phones: true, deletedAt: true } } } }),
    prisma.gift.findMany({ where: { userId, deletedAt: null }, orderBy: { giftDate: 'desc' } }),
  ]);
  const evRows = events
    .filter((e) => !e.contact?.deletedAt)
    .map((e) => ({ e, next: nextOccurrence(e.eventDate.toISOString().slice(0, 10), e.repeatsYearly, today) }))
    .sort((a, b) => (a.next && b.next ? a.next.localeCompare(b.next) : a.next ? -1 : b.next ? 1 : 0))
    .map(({ e, next }) => ({
      'Next date': ymdToDmy(next),
      'Event date': dmy(e.eventDate),
      Type: TYPE[e.type] || e.type,
      Event: e.name,
      'Event of': e.eventOf || '',
      Contact: e.contact?.name || '',
      Mobile: (Array.isArray(e.contact?.phones) ? e.contact.phones[0]?.number : '') || '',
      Place: e.place || '',
      'Every year': e.repeatsYearly ? 'Yes' : '',
      Status: e.status ? e.status[0].toUpperCase() + e.status.slice(1) : '',
      Notes: e.notes || '',
    }));

  const contactNames = new Map((await prisma.contact.findMany({ where: { userId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  const eventNames = new Map(events.map((e) => [e.id, e.name]));
  const giftRows = gifts.map((g) => ({
    Date: dmy(g.giftDate),
    Contact: (g.contactId && contactNames.get(g.contactId)) || '',
    Event: (g.eventId && eventNames.get(g.eventId)) || '',
    'Given / Received': g.direction === 'received' ? 'Received' : 'Given',
    Type: g.kind === 'cash' ? 'Cash' : g.kind === 'gift' ? 'Gift' : 'Other',
    Amount: g.amount === null ? '' : Number(g.amount),
    Item: g.item || '',
    Notes: g.notes || '',
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet(evRows, [12, 12, 13, 26, 12, 24, 13, 24, 10, 10, 30]), 'Events');
  XLSX.utils.book_append_sheet(wb, sheet(giftRows, [12, 24, 24, 15, 8, 10, 26, 30]), 'Gifts & Shagun');
  send(res, wb, `events-${stamp()}.xlsx`);
});
