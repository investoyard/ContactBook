// Local offline database (IndexedDB via Dexie). The app always reads from here;
// sync.ts keeps it in step with the server's PostgreSQL.
import Dexie, { type Table } from 'dexie';

export type PhoneType = 'mobile' | 'whatsapp' | 'office' | 'home';
export interface Phone { number: string; type: PhoneType }

export interface Contact {
  id: string;
  name: string;
  company?: string | null;
  designation?: string | null;
  email?: string | null;
  phones: Phone[];
  address?: string | null;
  city?: string | null;
  relation?: string | null;
  priority?: 'A' | 'B' | 'C' | null;
  tags: string[];
  referenceId?: string | null;
  notes?: string | null;
  lastContactedAt?: string | null; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  updatedBy?: string | null; // team member who last edited (set by server)
}

export type EventType = 'birthday' | 'anniversary' | 'wedding' | 'condolence' | 'opening' | 'festival' | 'meeting' | 'other';
export type EventStatus = 'attended' | 'wished' | 'missed';

export interface CEvent {
  id: string;
  contactId?: string | null;
  type: EventType;
  name: string;
  eventOf?: string | null;
  eventDate: string; // YYYY-MM-DD
  place?: string | null;
  repeatsYearly: boolean;
  status?: EventStatus | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  updatedBy?: string | null;
}

export type AttachmentKind = 'card_front' | 'card_back' | 'invitation' | 'photo';

export interface Attachment {
  id: string;
  contactId?: string | null;
  eventId?: string | null;
  kind: AttachmentKind;
  origName?: string | null;
  mime: string;
  size: number;
  ocrText?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  uploaded: boolean; // false until the file reaches the server
}

export type GiftDirection = 'given' | 'received';
export type GiftKind = 'cash' | 'gift' | 'other';

export interface Gift {
  id: string;
  contactId?: string | null;
  eventId?: string | null;
  direction: GiftDirection;
  kind: GiftKind;
  amount?: number | null;
  item?: string | null;
  giftDate: string; // YYYY-MM-DD
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  updatedBy?: string | null;
}

export type SyncTable = 'contacts' | 'events' | 'attachments' | 'gifts';

export interface LocalBlob { id: string; blob: Blob }
export interface OutboxItem { key: string; table: SyncTable; id: string }
export interface Meta { key: string; value: unknown }

class ContactBookDB extends Dexie {
  contacts!: Table<Contact, string>;
  events!: Table<CEvent, string>;
  attachments!: Table<Attachment, string>;
  gifts!: Table<Gift, string>;
  blobs!: Table<LocalBlob, string>;
  outbox!: Table<OutboxItem, string>;
  meta!: Table<Meta, string>;

  constructor() {
    super('contactbook');
    this.version(1).stores({
      contacts: 'id, name, updatedAt, relation, city, referenceId, *tags',
      events: 'id, contactId, eventDate, type',
      attachments: 'id, contactId, eventId',
      blobs: 'id',
      outbox: 'key, table',
      meta: 'key',
    });
    this.version(2).stores({ gifts: 'id, contactId, eventId' });
  }
}

export const db = new ContactBookDB();

export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value as T | undefined;
}
export function setMeta(key: string, value: unknown) {
  return db.meta.put({ key, value });
}

/** Wipes everything local (used on logout so the next user starts clean). */
export async function clearLocal() {
  await Promise.all([db.contacts.clear(), db.events.clear(), db.attachments.clear(), db.gifts.clear(), db.blobs.clear(), db.outbox.clear(), db.meta.clear()]);
}
