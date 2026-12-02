import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { Trash2 } from 'lucide-react';
import { db } from '../lib/db';
import { deleteEvent, saveEvent, saveGift, type EventInput } from '../lib/repo';
import { GiftSection } from '../components/Gifts';
import { EventPhotos } from '../components/EventPhotos';
import { EventFormFields, blankEvent, cleanEvent } from '../components/EventForm';
import { Confirm, PageHeader } from '../components/ui';

export default function EventEdit() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const existing = useLiveQuery(async () => (id ? (await db.events.get(id)) ?? null : null), [id]);
  const [ev, setEv] = useState<EventInput | null>(id ? null : blankEvent(params.get('contact')));
  const [nameTouched, setNameTouched] = useState(!!id);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (id && existing && !ev) setEv({ ...existing, place: existing.place || '', notes: existing.notes || '', eventOf: existing.eventOf || '' });
  }, [id, existing, ev]);

  if (id && existing === null) return <><PageHeader title="Event" /><p className="p-8 text-center text-slate-500">Event not found.</p></>;
  if (!ev) return <PageHeader title="Edit event" />;

  const save = async () => {
    const clean = cleanEvent(ev);
    if (typeof clean === 'string') return setError(clean);
    const eid = await saveEvent(clean);
    // keep gifts pointing at the event's contact
    for (const g of await db.gifts.where('eventId').equals(eid).toArray()) {
      if (!g.deletedAt && g.contactId !== (ev.contactId || null)) await saveGift({ ...g, contactId: ev.contactId || null });
    }
    nav(-1);
  };

  return (
    <div className="min-h-dvh pb-28">
      <PageHeader title={id ? 'Edit event' : 'New event'} right={<button onClick={save} className="btn-primary mr-1 px-4 py-2">Save</button>} />
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <div className="card p-4">
          <EventFormFields value={ev} onChange={(v) => { setEv(v); setError(''); }} nameTouched={nameTouched} onNameTouched={() => setNameTouched(true)} />
        </div>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button onClick={save} className="btn-primary w-full py-3">Save event</button>
        {id && <GiftSection eventId={id} contactId={ev.contactId} eventDate={ev.eventDate} />}
        {id && <EventPhotos eventId={id} />}
        {id && <button onClick={() => setConfirm(true)} className="btn-danger w-full"><Trash2 size={18} /> Delete event</button>}
      </div>
      <Confirm open={confirm} onClose={() => setConfirm(false)} title="Delete event?" onConfirm={async () => { await deleteEvent(id!); nav(-1); }} />
    </div>
  );
}
