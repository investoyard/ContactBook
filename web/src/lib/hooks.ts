import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type Attachment, type CEvent, type Contact } from './db';
import { daysUntil, nextOccurrence } from './dates';
import { getSyncStatus, onSyncStatus } from './sync';

export function useContacts(): Contact[] | undefined {
  return useLiveQuery(() => db.contacts.filter((c) => !c.deletedAt).sortBy('name'), []);
}

export function useContact(id?: string) {
  return useLiveQuery(async () => (id ? (await db.contacts.get(id)) ?? null : null), [id]);
}

export function useEvents(): CEvent[] | undefined {
  return useLiveQuery(() => db.events.filter((e) => !e.deletedAt).toArray(), []);
}

export function useContactEvents(contactId?: string) {
  return useLiveQuery(
    async () => (contactId ? (await db.events.where('contactId').equals(contactId).toArray()).filter((e) => !e.deletedAt) : []),
    [contactId],
  );
}

export function useAttachments(contactId?: string): Attachment[] | undefined {
  return useLiveQuery(
    async () => (contactId ? (await db.attachments.where('contactId').equals(contactId).toArray()).filter((a) => !a.deletedAt) : []),
    [contactId],
  );
}

export interface Upcoming { event: CEvent; contact?: Contact; date: Date; days: number }

/** Events happening in the next `days` days (yearly ones rolled forward), soonest first. */
export function useUpcoming(days: number): Upcoming[] | undefined {
  const events = useEvents();
  const contacts = useContacts();
  return useMemo(() => {
    if (!events || !contacts) return undefined;
    const byId = new Map(contacts.map((c) => [c.id, c]));
    const out: Upcoming[] = [];
    for (const e of events) {
      const d = nextOccurrence(e.eventDate, e.repeatsYearly);
      if (!d) continue;
      const n = daysUntil(d);
      if (n <= days) out.push({ event: e, contact: e.contactId ? byId.get(e.contactId) : undefined, date: d, days: n });
    }
    return out.sort((a, b) => a.days - b.days || a.event.name.localeCompare(b.event.name));
  }, [events, contacts, days]);
}

/** Object URL for a photo: local copy if we have it, otherwise the server file (cached by the service worker). */
export function useAttachmentUrl(a?: Attachment) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!a) return;
    let revoke: string | undefined;
    let alive = true;
    db.blobs.get(a.id).then((b) => {
      if (!alive) return;
      if (b) {
        revoke = URL.createObjectURL(b.blob);
        setUrl(revoke);
      } else setUrl(`/api/attachments/${a.id}/file`);
    });
    return () => {
      alive = false;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [a]);
  return url;
}

export function useSyncStatus() {
  const [s, setS] = useState(getSyncStatus());
  useEffect(() => onSyncStatus(setS), []);
  return s;
}

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true);
    const b = () => setOn(false);
    window.addEventListener('online', a);
    window.addEventListener('offline', b);
    return () => {
      window.removeEventListener('online', a);
      window.removeEventListener('offline', b);
    };
  }, []);
  return on;
}

export function useGifts(by: { contactId?: string; eventId?: string }) {
  const { contactId, eventId } = by;
  return useLiveQuery(async () => {
    if (!contactId && !eventId) return [];
    const rows = eventId ? await db.gifts.where('eventId').equals(eventId).toArray() : await db.gifts.where('contactId').equals(contactId!).toArray();
    return rows.filter((g) => !g.deletedAt).sort((a, b) => b.giftDate.localeCompare(a.giftDate));
  }, [contactId, eventId]);
}

export function useEventAttachments(eventId?: string): Attachment[] | undefined {
  return useLiveQuery(
    async () => (eventId ? (await db.attachments.where('eventId').equals(eventId).toArray()).filter((a) => !a.deletedAt) : []),
    [eventId],
  );
}
