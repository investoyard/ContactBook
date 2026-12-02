import { Link, useNavigate } from 'react-router';
import { CalendarPlus, ChevronRight, CloudOff, PartyPopper, PhoneCall, ScanLine, Search, ShieldAlert, UserPlus } from 'lucide-react';
import { daysUntil, parseYmd } from '../lib/dates';
import { useAuth } from '../lib/auth';
import { useContacts, useSyncStatus, useUpcoming, type Upcoming } from '../lib/hooks';
import { EventRow } from '../components/rows';
import { Avatar, Empty, Section } from '../components/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function List({ items, actions }: { items: Upcoming[]; actions?: boolean }) {
  return (
    <div className="card divide-y divide-slate-100 overflow-hidden">
      {items.map((u) => <EventRow key={u.event.id} {...u} showActions={actions} />)}
    </div>
  );
}

export default function Home() {
  const { user } = useAuth();
  const nav = useNavigate();
  const contacts = useContacts();
  const upcoming = useUpcoming(30);
  const sync = useSyncStatus();

  const today = upcoming?.filter((u) => u.days === 0) || [];
  const tomorrow = upcoming?.filter((u) => u.days === 1) || [];
  const week = upcoming?.filter((u) => u.days > 1 && u.days <= 7) || [];
  const month = upcoming?.filter((u) => u.days > 7) || [];
  const recent = [...(contacts || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const first = user?.name.split(' ')[0];
  // key contacts not called / messaged for 90+ days
  const overdue = (contacts || []).filter((c) => c.priority === 'A' && -daysUntil(c.lastContactedAt ? parseYmd(c.lastContactedAt) : new Date(c.createdAt)) >= 90).length;
  const dateStr = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="mx-auto max-w-2xl px-4">
      <header className="pt-safe">
        <div className="flex items-start justify-between pt-5">
          <div>
            <p className="text-[13px] font-medium text-slate-500">{dateStr}</p>
            <h1 className="mt-0.5 text-2xl font-bold text-slate-900">{greeting()}{first ? `, ${first}` : ''}</h1>
          </div>
          {(sync.state === 'offline' || sync.pending > 0) && (
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[12px] font-medium text-amber-700">
              <CloudOff size={14} /> {sync.state === 'offline' ? 'Offline' : `${sync.pending} to sync`}
            </span>
          )}
        </div>
        <button onClick={() => nav('/contacts?search=1')} className="input mt-4 flex items-center gap-2.5 text-left text-slate-400">
          <Search size={18} /> Search name, mobile, company…
        </button>
      </header>

      <div className="mt-4 grid grid-cols-3 gap-3">
        {[
          { to: '/scan', icon: <ScanLine size={22} />, label: 'Scan card', cls: 'bg-brand-600 text-white shadow-md shadow-brand-600/25' },
          { to: '/contacts/new', icon: <UserPlus size={22} />, label: 'Add contact', cls: 'card text-slate-700' },
          { to: '/events/new', icon: <CalendarPlus size={22} />, label: 'Add event', cls: 'card text-slate-700' },
        ].map((a) => (
          <Link key={a.to} to={a.to} className={`flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3.5 text-[13px] font-semibold transition active:scale-[0.98] ${a.cls}`}>
            {a.icon}
            {a.label}
          </Link>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-3">
        {[
          { n: contacts?.length ?? '–', l: 'Contacts', to: '/contacts' },
          { n: today.length, l: 'Today', to: '/events' },
          { n: upcoming?.length ?? '–', l: 'Next 30 days', to: '/events' },
        ].map((s) => (
          <Link key={s.l} to={s.to} className="card px-3 py-3 text-center">
            <p className="text-xl font-bold text-slate-900">{s.n}</p>
            <p className="text-[12px] text-slate-500">{s.l}</p>
          </Link>
        ))}
      </div>

      {contacts && contacts.length === 0 ? (
        <div className="mt-6">
          <Empty
            icon={<ScanLine size={26} />}
            title="Add your first contact"
            text="Scan a visiting card to fill the details automatically, or type them in."
            action={
              <div className="flex gap-2">
                <Link to="/scan" className="btn-primary">Scan card</Link>
                <Link to="/contacts/new" className="btn-soft">Add manually</Link>
                <Link to="/contacts/import" className="btn-soft">Import</Link>
              </div>
            }
          />
        </div>
      ) : (
        <>
          {today.length > 0 && <Section title="🎉 Today"><List items={today} actions /></Section>}
          {tomorrow.length > 0 && <Section title="Tomorrow"><List items={tomorrow} actions /></Section>}
          {week.length > 0 && <Section title="This week"><List items={week} /></Section>}
          {month.length > 0 && <Section title="Later this month"><List items={month} /></Section>}
          {upcoming && upcoming.length === 0 && (
            <Section title="Upcoming">
              <Empty icon={<PartyPopper size={26} />} title="No events in the next 30 days" text="Add birthdays, anniversaries and functions to get reminders here." action={<Link to="/events/new" className="btn-soft">Add event</Link>} />
            </Section>
          )}
          {user && user.role !== 'assistant' && user.hasRecoveryKey === false && (
            <Link to="/more" className="card mt-6 flex items-center gap-3 px-4 py-3.5 ring-amber-200">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600"><ShieldAlert size={19} /></span>
              <span className="flex-1"><span className="block font-semibold text-slate-800">Save a recovery key</span><span className="block text-[13px] text-slate-500">So you can reset your password if you forget it</span></span>
              <ChevronRight size={18} className="text-slate-300" />
            </Link>
          )}
          {overdue > 0 && (
            <Link to="/reports" className="card mt-6 flex items-center gap-3 px-4 py-3.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600"><PhoneCall size={19} /></span>
              <span className="flex-1"><span className="block font-semibold text-slate-800">{overdue} key contact{overdue > 1 ? 's' : ''} to follow up</span><span className="block text-[13px] text-slate-500">Not contacted in 90+ days</span></span>
              <ChevronRight size={18} className="text-slate-300" />
            </Link>
          )}
          {recent.length > 0 && (
            <Section title="Recently added" action={<Link to="/contacts" className="text-[13px] font-semibold text-brand-700">See all</Link>}>
              <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
                {recent.map((c) => (
                  <Link key={c.id} to={`/contacts/${c.id}`} className="card flex w-24 shrink-0 flex-col items-center px-2 py-3 text-center">
                    <Avatar name={c.name} size={48} />
                    <p className="mt-2 line-clamp-2 text-[12px] font-semibold leading-tight text-slate-800">{c.name}</p>
                  </Link>
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  );
}
