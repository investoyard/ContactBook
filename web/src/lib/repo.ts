// All writes go through here: save to the local DB, queue for the server, kick a sync.
import { db, type Attachment, type AttachmentKind, type CEvent, type Contact, type Gift, type SyncTable } from './db';
import { requestSync } from './sync';
import { todayYmd } from './dates';

export function uuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const now = () => new Date().toISOString();
const queue = (table: SyncTable, id: string) => db.outbox.put({ key: `${table}:${id}`, table, id });

export type ContactInput = Omit<Contact, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string };
export type EventInput = Omit<CEvent, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string };
export type GiftInput = Omit<Gift, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'> & { id?: string };

export async function saveContact(input: ContactInput): Promise<string> {
  const id = input.id || uuid();
  await db.transaction('rw', db.contacts, db.outbox, async () => {
    const existing = await db.contacts.get(id);
    await db.contacts.put({
      ...input,
      id,
      name: input.name.trim() || 'Unnamed',
      createdAt: existing?.createdAt || now(),
      updatedAt: now(),
      deletedAt: null,
    });
    await queue('contacts', id);
  });
  requestSync();
  return id;
}

export async function touchContact(id: string) {
  await db.transaction('rw', db.contacts, db.outbox, async () => {
    await db.contacts.update(id, { lastContactedAt: todayYmd(), updatedAt: now() });
    await queue('contacts', id);
  });
  requestSync();
}

/** Soft-deletes the contact together with its events and card photos. */
export async function deleteContact(id: string) {
  const t = now();
  await db.transaction('rw', [db.contacts, db.events, db.attachments, db.gifts, db.outbox], async () => {
    await db.contacts.update(id, { deletedAt: t, updatedAt: t });
    await queue('contacts', id);
    for (const e of await db.events.where('contactId').equals(id).toArray()) {
      if (e.deletedAt) continue;
      await db.events.update(e.id, { deletedAt: t, updatedAt: t });
      await queue('events', e.id);
    }
    for (const g of await db.gifts.where('contactId').equals(id).toArray()) {
      if (g.deletedAt) continue;
      await db.gifts.update(g.id, { deletedAt: t, updatedAt: t });
      await queue('gifts', g.id);
    }
    for (const a of await db.attachments.where('contactId').equals(id).toArray()) {
      if (a.deletedAt) continue;
      await db.attachments.update(a.id, { deletedAt: t, updatedAt: t });
      await queue('attachments', a.id);
    }
  });
  requestSync();
}

export async function saveEvent(input: EventInput): Promise<string> {
  const id = input.id || uuid();
  await db.transaction('rw', db.events, db.outbox, async () => {
    const existing = await db.events.get(id);
    await db.events.put({ ...input, id, name: input.name.trim() || 'Event', createdAt: existing?.createdAt || now(), updatedAt: now(), deletedAt: null });
    await queue('events', id);
  });
  requestSync();
  return id;
}

export async function deleteEvent(id: string) {
  const t = now();
  await db.transaction('rw', db.events, db.gifts, db.outbox, async () => {
    await db.events.update(id, { deletedAt: t, updatedAt: t });
    await queue('events', id);
    for (const g of await db.gifts.where('eventId').equals(id).toArray()) {
      if (g.deletedAt) continue;
      await db.gifts.update(g.id, { deletedAt: t, updatedAt: t });
      await queue('gifts', g.id);
    }
  });
  requestSync();
}

export async function addAttachment(blob: Blob, meta: { kind: AttachmentKind; contactId?: string | null; eventId?: string | null; origName?: string; ocrText?: string }) {
  const id = uuid();
  const a: Attachment = {
    id,
    kind: meta.kind,
    contactId: meta.contactId ?? null,
    eventId: meta.eventId ?? null,
    origName: meta.origName ?? null,
    ocrText: meta.ocrText ?? null,
    mime: blob.type || 'image/jpeg',
    size: blob.size,
    createdAt: now(),
    updatedAt: now(),
    deletedAt: null,
    uploaded: false,
  };
  await db.transaction('rw', db.attachments, db.blobs, db.outbox, async () => {
    await db.attachments.put(a);
    await db.blobs.put({ id, blob });
    await queue('attachments', id);
  });
  requestSync();
  return id;
}

export async function deleteAttachment(id: string) {
  const t = now();
  await db.transaction('rw', db.attachments, db.blobs, db.outbox, async () => {
    const a = await db.attachments.get(id);
    if (!a) return;
    if (!a.uploaded) {
      // never reached the server: just drop it locally
      await db.attachments.delete(id);
      await db.blobs.delete(id);
      await db.outbox.delete(`attachments:${id}`);
      return;
    }
    await db.attachments.update(id, { deletedAt: t, updatedAt: t });
    await queue('attachments', id);
  });
  requestSync();
}

export async function saveGift(input: GiftInput): Promise<string> {
  const id = input.id || uuid();
  await db.transaction('rw', db.gifts, db.outbox, async () => {
    const existing = await db.gifts.get(id);
    await db.gifts.put({ ...input, id, createdAt: existing?.createdAt || now(), updatedAt: now(), deletedAt: null });
    await queue('gifts', id);
  });
  requestSync();
  return id;
}

export async function deleteGift(id: string) {
  const t = now();
  await db.transaction('rw', db.gifts, db.outbox, async () => {
    await db.gifts.update(id, { deletedAt: t, updatedAt: t });
    await queue('gifts', id);
  });
  requestSync();
}

/** Marks an event as wished (after sending a WhatsApp wish). */
export async function markWished(eventId: string) {
  await db.transaction('rw', db.events, db.outbox, async () => {
    const e = await db.events.get(eventId);
    if (!e || e.status === 'attended') return;
    await db.events.update(eventId, { status: 'wished', updatedAt: now() });
    await queue('events', eventId);
  });
  requestSync();
}
