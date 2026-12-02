import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CalendarDays, MailOpen, Plus } from 'lucide-react';
import { useContacts, useEvents, useUpcoming } from '../lib/hooks';
import { EVENT_TYPES } from '../lib/constants';
import { monthLabel, parseYmd } from '../lib/dates';
import { EventRow } from '../components/rows';
import { Empty } from '../components/ui';

export default function Events() {
  const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming');
  const [type, setType] = useState('');
  const upcoming = useUpcoming(366);
  const events = useEvents();
  const contacts = useContacts();

  const filtered = useMemo(() => (upcoming || []).filter((u) => !type || u.event.type === type), [upcoming, type]);
  const months = useMemo(() => {
    const m = new Map<string, typeof filtered>();
    for (const u of filtered) {
      const k = monthLabel(u.date);
      m.set(k, [...(m.get(k) || []), u]);
    }
    return [...m.entries()];
  }, [filtered]);

  // One-time events already over (yearly ones never become "past").
  const past = useMemo(() => {
    if (!events || !contacts) return [];
    const byId = new Map(contacts.map((c) => [c.id, c]));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return events
      .filter((e) => !e.repeatsYearly && parseYmd(e.eventDate) < today && (!type || e.type === type))
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate))
      .map((e) => ({ event: e, contact: e.contactId ? byId.get(e.contactId) : undefined, date: parseYmd(e.eventDate) }));
  }, [events, contacts, type]);

  const usedTypes = EVENT_TYPES.filter((t) => events?.some((e) => e.type === t.value));

  return (
    <div className="mx-auto max-w-2xl">
      <div className="pt-safe sticky top-0 z-20 bg-canvas/95 px-4 pb-2 backdrop-blur">
        <div className="flex items-center justify-between pt-5">
          <h1 className="text-2xl font-bold text-slate-900">Events</h1>
          <Link to="/scan/invite" className="btn-soft px-3 py-2 text-[13px]"><MailOpen size={16} /> Scan invitation</Link>
        </div>
        <div className="mt-3 grid grid-cols-2 rounded-xl bg-slate-200/60 p-1">
          {(['upcoming', 'past'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg py-2 text-sm font-semibold transition ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
              {t === 'upcoming' ? 'Upcoming' : 'Past'}
            </button>
          ))}
        </div>
        {usedTypes.length > 1 && (
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
            <button onClick={() => setType('')} className={!type ? 'chip-on' : 'chip-off'}>All</button>
            {usedTypes.map((t) => (
              <button key={t.value} onClick={() => setType(type === t.value ? '' : t.value)} className={type === t.value ? 'chip-on' : 'chip-off'}>{t.emoji} {t.label}</button>
            ))}
          </div>
        )}
      </div>

      <div className="px-4 pt-2">
        {events && events.length === 0 && (
          <Empty icon={<CalendarDays size={26} />} title="No events yet" text="Add birthdays, anniversaries, weddings and functions. Yearly ones repeat automatically." action={<Link to="/events/new" className="btn-primary">Add event</Link>} />
        )}
        {tab === 'upcoming' && events && events.length > 0 && months.length === 0 && <p className="py-12 text-center text-slate-500">No upcoming events.</p>}
        {tab === 'upcoming' && months.map(([label, items]) => (
          <div key={label} className="mb-4">
            <p className="px-1 pb-1.5 text-[13px] font-semibold text-slate-500">{label}</p>
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {items.map((u) => <EventRow key={u.event.id} {...u} />)}
            </div>
          </div>
        ))}
        {tab === 'past' && (past.length ? (
          <div className="card divide-y divide-slate-100 overflow-hidden">
            {past.map((p) => <EventRow key={p.event.id} {...p} />)}
          </div>
        ) : events && events.length > 0 && <p className="py-12 text-center text-slate-500">No past one-time events.</p>)}
      </div>

      <Link to="/events/new" aria-label="Add event" className="fixed right-4 bottom-24 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-lg ring-1 ring-slate-200 sm:right-[max(1rem,calc(50%-20rem))]">
        <Plus size={26} />
      </Link>
    </div>
  );
}
