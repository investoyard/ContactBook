import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertCircle, ChevronRight, PhoneOff } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../lib/db';
import { useContacts, useEvents } from '../lib/hooks';
import { daysUntil, fmtDate, inr, parseYmd } from '../lib/dates';
import { PRIORITY } from '../lib/constants';
import { Avatar, PageHeader, Section } from '../components/ui';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FOLLOW_UP = [30, 60, 90, 180];

/** Vertical bars, one series (events per month). Value shows on hover/tap and above the tallest bars. */
function MonthBars({ data }: { data: { label: string; value: number; title: string }[] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="card p-4">
      <div className="relative flex h-40 items-end gap-[2px]" onMouseLeave={() => setActive(null)}>
        {data.map((d, i) => (
          <button
            key={d.label + i}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onClick={() => setActive(i === active ? null : i)}
            aria-label={`${d.title}: ${d.value} events`}
            className="group relative flex h-full flex-1 items-end justify-center"
          >
            {/* bar: thin, 4px rounded top, anchored to the baseline */}
            <span
              className={`w-full max-w-[22px] rounded-t-[4px] transition-colors ${active === i ? 'bg-brand-700' : 'bg-brand-500'}`}
              style={{ height: d.value ? `${Math.max(4, (d.value / max) * 100)}%` : 0 }}
            />
            {active === i && (
              <span className="absolute bottom-full z-10 mb-1 rounded-lg bg-slate-900 px-2 py-1 text-[11px] font-medium whitespace-nowrap text-white shadow">
                {d.title}: {d.value}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[2px] border-t border-slate-200 pt-1.5">
        {data.map((d, i) => (
          <span key={i} className="flex-1 text-center text-[10px] text-slate-500">{d.label}</span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars with the count written beside each (category breakdowns). */
function Breakdown({ rows, empty }: { rows: { label: string; value: number }[]; empty: string }) {
  if (!rows.length) return <p className="card px-4 py-4 text-center text-sm text-slate-500">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value));
  return (
    <div className="card space-y-2.5 p-4">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-3">
          <span className="w-24 shrink-0 truncate text-[13px] text-slate-600" title={r.label}>{r.label}</span>
          <span className="h-3 flex-1">
            <span className="block h-full rounded-r-[4px] bg-brand-500" style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} />
          </span>
          <span className="w-8 shrink-0 text-right text-[13px] font-semibold text-slate-800">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

const countBy = (items: (string | null | undefined)[], top = 8) => {
  const m = new Map<string, number>();
  for (const i of items) if (i) m.set(i, (m.get(i) || 0) + 1);
  return [...m.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, top);
};

export default function Reports() {
  const contacts = useContacts();
  const events = useEvents();
  const gifts = useLiveQuery(() => db.gifts.filter((g) => !g.deletedAt).toArray(), []);
  const [days, setDays] = useState(90);
  const [keyOnly, setKeyOnly] = useState(true);

  const today = new Date();

  // People not contacted in N days (never-contacted ones count from when they were added).
  const followUp = useMemo(() => {
    if (!contacts) return [];
    return contacts
      .filter((c) => !keyOnly || c.priority === 'A' || c.priority === 'B')
      .map((c) => {
        const since = c.lastContactedAt ? parseYmd(c.lastContactedAt) : new Date(c.createdAt);
        return { c, gap: -daysUntil(since, today), never: !c.lastContactedAt };
      })
      .filter((x) => x.gap >= days)
      .sort((a, b) => (a.c.priority || 'Z').localeCompare(b.c.priority || 'Z') || b.gap - a.gap);
  }, [contacts, days, keyOnly]);

  const months = useMemo(() => {
    // 12 buckets from this month; yearly events counted on their date in the window, one-time events if they fall in it
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 12, 1);
    const buckets = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth() + i, 1);
      return { label: MONTHS[d.getMonth()], title: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`, value: 0 };
    });
    const add = (d: Date) => {
      if (d >= start && d < end) buckets[(d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth()].value++;
    };
    for (const e of events || []) {
      const base = parseYmd(e.eventDate);
      if (!e.repeatsYearly) add(base);
      else for (const y of [start.getFullYear(), start.getFullYear() + 1]) add(new Date(y, base.getMonth(), Math.min(base.getDate(), new Date(y, base.getMonth() + 1, 0).getDate())));
    }
    return buckets;
  }, [events]);

  const missing = useMemo(() => {
    if (!contacts || !events) return null;
    const withBirthday = new Set(events.filter((e) => e.type === 'birthday' && e.contactId && (!e.eventOf || e.eventOf === 'Self')).map((e) => e.contactId));
    return {
      keyNoBirthday: contacts.filter((c) => c.priority === 'A' && !withBirthday.has(c.id)),
      noMobile: contacts.filter((c) => !c.phones.length),
      noRelation: contacts.filter((c) => !c.relation),
    };
  }, [contacts, events]);

  const year = today.getFullYear();
  const giftStats = useMemo(() => {
    const thisYear = (gifts || []).filter((g) => g.giftDate.startsWith(String(year)));
    const sum = (dir: string) => thisYear.filter((g) => g.direction === dir).reduce((s, g) => s + (g.amount || 0), 0);
    const byContact = new Map<string, { given: number; received: number }>();
    for (const g of gifts || []) {
      if (!g.contactId) continue;
      const v = byContact.get(g.contactId) || { given: 0, received: 0 };
      if (g.direction === 'given') v.given += g.amount || 0;
      else v.received += g.amount || 0;
      byContact.set(g.contactId, v);
    }
    const names = new Map((contacts || []).map((c) => [c.id, c.name]));
    const top = [...byContact.entries()]
      .map(([id, v]) => ({ id, name: names.get(id) || '—', ...v }))
      .filter((x) => names.has(x.id))
      .sort((a, b) => b.given + b.received - (a.given + a.received))
      .slice(0, 5);
    return { given: sum('given'), received: sum('received'), top, count: thisYear.length };
  }, [gifts, contacts, year]);

  if (!contacts || !events) return <PageHeader title="Reports" />;

  return (
    <div className="min-h-dvh pb-12">
      <PageHeader title="Reports" />
      <div className="mx-auto max-w-2xl px-4">
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[
            { n: contacts.length, l: 'Contacts' },
            { n: contacts.filter((c) => c.priority === 'A').length, l: 'Key (A)' },
            { n: events.length, l: 'Events' },
          ].map((s) => (
            <div key={s.l} className="card px-3 py-3 text-center">
              <p className="text-xl font-bold text-slate-900">{s.n}</p>
              <p className="text-[12px] text-slate-500">{s.l}</p>
            </div>
          ))}
        </div>

        <Section title="Follow up">
          <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4">
            {FOLLOW_UP.map((d) => (
              <button key={d} onClick={() => setDays(d)} className={days === d ? 'chip-on' : 'chip-off'}>{d}+ days</button>
            ))}
            <button onClick={() => setKeyOnly(!keyOnly)} className={keyOnly ? 'chip-on' : 'chip-off'}>Priority A & B only</button>
          </div>
          {followUp.length ? (
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {followUp.slice(0, 30).map(({ c, gap, never }) => (
                <Link key={c.id} to={`/contacts/${c.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                  <Avatar name={c.name} size={38} />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 truncate font-semibold text-slate-800">
                      <span className="truncate">{c.name}</span>
                      {c.priority && <span className={`rounded px-1 text-[10px] font-bold leading-4 ${PRIORITY[c.priority].cls}`}>{c.priority}</span>}
                    </p>
                    <p className="text-[12px] text-slate-500">{never ? `Never recorded · added ${fmtDate(c.createdAt.slice(0, 10))}` : `Last contacted ${fmtDate(c.lastContactedAt)}`}</p>
                  </div>
                  <span className="shrink-0 text-[13px] font-semibold text-amber-700">{gap}d</span>
                </Link>
              ))}
              {followUp.length > 30 && <p className="px-4 py-2 text-center text-[12px] text-slate-500">+{followUp.length - 30} more</p>}
            </div>
          ) : (
            <p className="card flex items-center justify-center gap-2 px-4 py-4 text-sm text-slate-500"><PhoneOff size={16} /> Everyone {keyOnly ? 'important ' : ''}was contacted in the last {days} days 👍</p>
          )}
          <p className="mt-1.5 px-1 text-[12px] text-slate-500">Calling or WhatsApp-ing from a contact's page updates their "last contacted" date.</p>
        </Section>

        <Section title="Events in the next 12 months">
          <MonthBars data={months} />
        </Section>

        {missing && (missing.keyNoBirthday.length > 0 || missing.noMobile.length > 0 || missing.noRelation.length > 0) && (
          <Section title="Missing details">
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {[
                { list: missing.keyNoBirthday, label: 'Key contacts without a birthday', hint: 'Add birthdays so you never miss a wish' },
                { list: missing.noMobile, label: 'Contacts without a mobile number', hint: '' },
                { list: missing.noRelation, label: 'Contacts without a relation', hint: 'Helps with filters and Excel lists' },
              ].filter((m) => m.list.length).map((m) => (
                <details key={m.label} className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3">
                    <AlertCircle size={18} className="shrink-0 text-amber-500" />
                    <span className="flex-1">
                      <span className="block font-medium text-slate-800">{m.label}</span>
                      {m.hint && <span className="block text-[12px] text-slate-500">{m.hint}</span>}
                    </span>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[12px] font-semibold text-amber-800">{m.list.length}</span>
                    <ChevronRight size={18} className="text-slate-300 transition group-open:rotate-90" />
                  </summary>
                  <div className="border-t border-slate-100 bg-slate-50/50">
                    {m.list.slice(0, 25).map((c) => (
                      <Link key={c.id} to={`/contacts/${c.id}/edit`} className="block px-12 py-2 text-[14px] text-slate-700 hover:bg-slate-100">{c.name}</Link>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </Section>
        )}

        <Section title={`Gifts & Shagun – ${year}`}>
          <div className="grid grid-cols-2 gap-3">
            <div className="card px-4 py-3"><p className="text-[12px] text-slate-500">Given</p><p className="text-xl font-bold text-slate-900">{inr(giftStats.given)}</p></div>
            <div className="card px-4 py-3"><p className="text-[12px] text-slate-500">Received</p><p className="text-xl font-bold text-slate-900">{inr(giftStats.received)}</p></div>
          </div>
          {giftStats.top.length > 0 && (
            <div className="card mt-3 divide-y divide-slate-100 overflow-hidden">
              <p className="px-4 py-2 text-[12px] font-semibold text-slate-500 uppercase">Most exchanged (all years)</p>
              {giftStats.top.map((t) => (
                <Link key={t.id} to={`/contacts/${t.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{t.name}</span>
                  <span className="text-[12px] text-slate-500">gave <b className="text-slate-800">{inr(t.given)}</b> · got <b className="text-slate-800">{inr(t.received)}</b></span>
                </Link>
              ))}
            </div>
          )}
        </Section>

        <Section title="By relation"><Breakdown rows={countBy(contacts.map((c) => c.relation))} empty="No relations set yet" /></Section>
        <Section title="By city"><Breakdown rows={countBy(contacts.map((c) => c.city))} empty="No cities set yet" /></Section>
        <Section title="By tag"><Breakdown rows={countBy(contacts.flatMap((c) => c.tags))} empty="No tags yet" /></Section>
      </div>
    </div>
  );
}
