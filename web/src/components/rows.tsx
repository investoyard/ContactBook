import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Check, MessageCircle, Phone } from 'lucide-react';
import type { CEvent, Contact } from '../lib/db';
import { eventType } from '../lib/constants';
import { fmtShort, ordinal, whenLabel, yearsCount } from '../lib/dates';
import { primaryPhone, telHref, whatsappPhone } from '../lib/phone';
import { WishSheet } from './WishSheet';
import { Avatar } from './ui';

export function EventRow({ event, contact, date, days, showActions }: { event: CEvent; contact?: Contact; date: Date; days?: number; showActions?: boolean }) {
  const nav = useNavigate();
  const t = eventType(event.type);
  const years = event.type === 'birthday' || event.type === 'anniversary' ? (event.repeatsYearly ? yearsCount(event.eventDate, date) : null) : null;
  const title = contact?.name || event.name;
  const sub = [
    years ? `${ordinal(years)} ${t.label.toLowerCase()}` : contact ? event.name : t.label,
    event.eventOf && event.eventOf !== 'Self' ? `of ${event.eventOf}` : '',
  ].filter(Boolean).join(' ');
  const wa = whatsappPhone(contact);
  const tel = primaryPhone(contact);
  const [wishOpen, setWishOpen] = useState(false);
  // 'wished' counts for this occurrence only if it was set within ~2 weeks of it (yearly events repeat)
  const wished = event.status === 'wished' && Math.abs(new Date(event.updatedAt).getTime() - date.getTime()) < 14 * 86400000;
  const soon = days !== undefined && days <= 1;

  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <button onClick={() => nav(contact ? `/contacts/${contact.id}` : `/events/${event.id}/edit`)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ${t.color}`}>{t.emoji}</div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-slate-900">{title}</p>
          <p className="truncate text-[13px] text-slate-500">
            {sub}
            {event.place ? ` · ${event.place}` : ''}
          </p>
        </div>
      </button>
      {showActions && (wa || tel) ? (
        <div className="flex shrink-0 gap-1.5">
          {tel && (
            <a href={telHref(tel)} aria-label="Call" className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <Phone size={17} />
            </a>
          )}
          {wa && (
            <button onClick={() => setWishOpen(true)} aria-label="Send WhatsApp wish" className={`flex h-9 items-center justify-center gap-1 rounded-full px-2.5 text-[12px] font-semibold ${wished ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'}`}>
              {wished ? <Check size={16} /> : <MessageCircle size={17} />}{wished ? 'Wished' : 'Wish'}
            </button>
          )}
        </div>
      ) : (
        <div className="shrink-0 text-right">
          {days !== undefined && <p className={`text-[13px] font-semibold ${soon ? 'text-brand-700' : 'text-slate-700'}`}>{whenLabel(days)}</p>}
          <p className="text-[12px] text-slate-400">{fmtShort(date)}</p>
        </div>
      )}
      {wa && <WishSheet event={event} contact={contact} date={date} open={wishOpen} onClose={() => setWishOpen(false)} />}
    </div>
  );
}

export function ContactRow({ c, onClick }: { c: Contact; onClick?: () => void }) {
  const sub = [c.designation, c.company].filter(Boolean).join(' · ') || c.city || c.phones[0]?.number || '';
  const tel = primaryPhone(c);
  const inner = (
    <>
      <Avatar name={c.name} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate font-semibold text-slate-900">
          <span className="truncate">{c.name}</span>
          {c.priority === 'A' && <span className="rounded bg-brand-600 px-1 text-[10px] font-bold leading-4 text-white">A</span>}
        </p>
        <p className="truncate text-[13px] text-slate-500">{sub}</p>
      </div>
      {c.relation && <span className="hidden shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 min-[380px]:inline">{c.relation}</span>}
    </>
  );
  return (
    <div className="flex items-center gap-2 px-4 py-2.5">
      {onClick ? (
        <button onClick={onClick} className="flex min-w-0 flex-1 items-center gap-3 text-left">{inner}</button>
      ) : (
        <Link to={`/contacts/${c.id}`} className="flex min-w-0 flex-1 items-center gap-3">{inner}</Link>
      )}
      {!onClick && tel && (
        <a href={telHref(tel)} aria-label={`Call ${c.name}`} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-brand-600 hover:bg-brand-50">
          <Phone size={18} />
        </a>
      )}
    </div>
  );
}
