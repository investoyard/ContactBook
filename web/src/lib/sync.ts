// Two-way sync between the local DB and the server.
// push: queued edits → POST /api/sync, then pending photo uploads.
// pull: GET /api/sync?since=<last pull> → merge into the local DB (local unsent edits win).
import { db, getMeta, setMeta, type Attachment, type CEvent, type Contact, type Gift, type SyncTable } from './db';
import { pullSettings, pushSettingsIfPending } from './settings';
import { api, ApiError } from './api';

export type SyncState = 'idle' | 'syncing' | 'offline' | 'error';
export interface SyncStatus { state: SyncState; lastSync?: string; pending: number; message?: string }

let status: SyncStatus = { state: 'idle', pending: 0 };
const listeners = new Set<(s: SyncStatus) => void>();
export const getSyncStatus = () => status;
export function onSyncStatus(fn: (s: SyncStatus) => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
function setStatus(s: Partial<SyncStatus>) {
  status = { ...status, ...s };
  listeners.forEach((fn) => fn(status));
}

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let enabled = false;

/** Debounced sync after a local change. */
export function requestSync(delay = 600) {
  if (!enabled) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

export function syncNow(): Promise<void> {
  if (!enabled) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await runOnce();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

async function runOnce() {
  if (!navigator.onLine) {
    setStatus({ state: 'offline', pending: await db.outbox.count() });
    return;
  }
  setStatus({ state: 'syncing' });
  try {
    const needFull = await push();
    await pull(needFull);
    await pushSettingsIfPending();
    await pullSettings();
    setStatus({ state: 'idle', lastSync: new Date().toISOString(), pending: await db.outbox.count(), message: undefined });
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      setStatus({ state: 'error', message: 'Logged out' });
      onUnauthorized();
      return;
    }
    const offline = err instanceof ApiError && err.status === 0;
    setStatus({ state: offline ? 'offline' : 'error', pending: await db.outbox.count(), message: (err as Error).message });
  }
}

/** Returns true if the server refused some edits (it had newer copies) so a full pull is needed. */
async function push(): Promise<boolean> {
  const items = await db.outbox.toArray();
  if (!items.length) return false;
  const ids = (t: string) => items.filter((i) => i.table === t).map((i) => i.id);

  const contacts = (await db.contacts.bulkGet(ids('contacts'))).filter(Boolean) as Contact[];
  const events = (await db.events.bulkGet(ids('events'))).filter(Boolean) as CEvent[];
  const atts = (await db.attachments.bulkGet(ids('attachments'))).filter(Boolean) as Attachment[];
  const gifts = (await db.gifts.bulkGet(ids('gifts'))).filter(Boolean) as Gift[];

  // Remember versions we sent; only clear the queue entry if nothing changed meanwhile.
  const sent = new Map<string, string>();
  contacts.forEach((c) => sent.set(`contacts:${c.id}`, c.updatedAt));
  events.forEach((e) => sent.set(`events:${e.id}`, e.updatedAt));
  gifts.forEach((g) => sent.set(`gifts:${g.id}`, g.updatedAt));
  let rejected = 0;

  const clearSent = async (keys: string[]) => {
    for (const key of keys) {
      const [table, id] = key.split(':') as [SyncTable, string];
      const cur = await db[table].get(id);
      if (!cur || cur.updatedAt === sent.get(key)) await db.outbox.delete(key);
    }
  };

  // Queue entries whose record is gone locally are dead.
  for (const i of items) {
    const exists = await db[i.table].get(i.id);
    if (!exists) await db.outbox.delete(i.key);
  }

  if (contacts.length || events.length || gifts.length) {
    const res = await api<{ applied: string[]; rejected: string[] }>('/sync', {
      body: { contacts, events, gifts },
    });
    rejected += res.rejected.length;
    await clearSent([...contacts.map((c) => `contacts:${c.id}`), ...events.map((e) => `events:${e.id}`), ...gifts.map((g) => `gifts:${g.id}`)]);
  }

  // New photos: upload the file.
  for (const a of atts.filter((x) => !x.uploaded)) {
    const blob = (await db.blobs.get(a.id))?.blob;
    if (!blob) {
      await db.outbox.delete(`attachments:${a.id}`);
      continue;
    }
    const form = new FormData();
    form.append('id', a.id);
    form.append('kind', a.kind);
    if (a.contactId) form.append('contactId', a.contactId);
    if (a.eventId) form.append('eventId', a.eventId);
    if (a.ocrText) form.append('ocrText', a.ocrText);
    if (a.origName) form.append('origName', a.origName);
    form.append('createdAt', a.createdAt);
    form.append('file', blob, a.origName || 'photo.jpg');
    try {
      await api('/attachments', { form });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) {
        // file refused (bad type/too big): don't retry forever
        console.warn('upload refused', a.id, err.message);
        await db.outbox.delete(`attachments:${a.id}`);
        continue;
      }
      throw err;
    }
    // It's on the server now. Keep the local copy of the image so it still shows offline.
    await db.attachments.update(a.id, { uploaded: true });
    // If it was deleted or relinked while waiting, send that change below.
    const cur = await db.attachments.get(a.id);
    if (cur && !cur.deletedAt) await db.outbox.delete(`attachments:${a.id}`);
    else if (cur) atts.push({ ...cur, uploaded: true });
  }

  // Already-uploaded photos that were deleted or relinked.
  const changed = atts.filter((x) => x.uploaded);
  if (changed.length) {
    changed.forEach((a) => sent.set(`attachments:${a.id}`, a.updatedAt));
    const res = await api<{ applied: string[]; rejected: string[] }>('/sync', { body: { attachments: changed } });
    rejected += res.rejected.length;
    await clearSent(changed.map((a) => `attachments:${a.id}`));
  }
  return rejected > 0;
}

async function pull(full: boolean) {
  const last = full ? undefined : await getMeta<string>('lastPull');
  // small overlap so nothing committed during the previous pull is missed
  const since = last ? new Date(new Date(last).getTime() - 30000).toISOString() : '';
  const res = await api<{ serverTime: string; contacts: Contact[]; events: CEvent[]; attachments: Attachment[]; gifts?: Gift[] }>(
    `/sync${since ? `?since=${encodeURIComponent(since)}` : ''}`,
  );
  const dirty = new Set((await db.outbox.toArray()).map((i) => i.key));

  await db.transaction('rw', [db.contacts, db.events, db.attachments, db.gifts, db.meta], async () => {
    const merge = async <T extends { id: string; updatedAt: string }>(table: SyncTable, rows: T[], fix: (r: T) => T = (r) => r) => {
      for (const r of rows) {
        if (dirty.has(`${table}:${r.id}`)) {
          const local = await (db[table] as unknown as { get(id: string): Promise<T | undefined> }).get(r.id);
          if (local && local.updatedAt >= r.updatedAt) continue; // our unsent edit is newer
        }
        await (db[table] as unknown as { put(r: T): Promise<unknown> }).put(fix(r));
      }
    };
    await merge('contacts', res.contacts, (c) => ({ ...c, phones: c.phones || [], tags: c.tags || [] }));
    await merge('events', res.events);
    await merge('attachments', res.attachments, (a) => ({ ...a, uploaded: true }));
    await merge('gifts', res.gifts || []);
    await setMeta('lastPull', res.serverTime);
  });
}

let intervalId: ReturnType<typeof setInterval> | undefined;

export function startSync() {
  if (enabled) return;
  enabled = true;
  void syncNow();
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  intervalId = setInterval(() => document.visibilityState === 'visible' && void syncNow(), 60000);
}

export function stopSync() {
  enabled = false;
  clearTimeout(timer);
  clearInterval(intervalId);
  window.removeEventListener('online', onOnline);
  window.removeEventListener('offline', onOffline);
  document.removeEventListener('visibilitychange', onVisible);
}

const onOnline = () => void syncNow();
const onOffline = () => setStatus({ state: 'offline' });
const onVisible = () => document.visibilityState === 'visible' && void syncNow();
