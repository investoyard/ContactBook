import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  Building2, CalendarPlus, Share2, Camera, CheckCircle2, ChevronRight, Mail, MapPin, MessageCircle, MessageSquare, Pencil, Phone, StickyNote, Trash2, UserRound, Users,
} from 'lucide-react';
import type { Attachment } from '../lib/db';
import { useAttachmentUrl, useAttachments, useContact, useContactEvents, useContacts } from '../lib/hooks';
import { addAttachment, deleteAttachment, deleteContact, touchContact } from '../lib/repo';
import { fmtPhone, mapsHref, primaryPhone, smsHref, telHref, waHref, whatsappPhone } from '../lib/phone';
import { PRIORITY, PHONE_TYPES, eventType } from '../lib/constants';
import { daysUntil, fmtDate, nextOccurrence, whenLabel } from '../lib/dates';
import { shrinkImage } from '../lib/image';
import { shareContact } from '../lib/vcard';
import { Avatar, Confirm, PageHeader, Section, Sheet } from '../components/ui';
import { GiftSection } from '../components/Gifts';
import { memberName, useTeam } from '../lib/team';

function Thumb({ a, onOpen }: { a: Attachment; onOpen: () => void }) {
  const url = useAttachmentUrl(a);
  return (
    <button onClick={onOpen} className="aspect-[1.6] overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
      {a.mime === 'application/pdf' ? (
        <span className="flex h-full items-center justify-center text-sm font-semibold text-slate-500">PDF</span>
      ) : (
        url && <img src={url} alt={a.kind.replace('_', ' ')} className="h-full w-full object-cover" />
      )}
    </button>
  );
}

function Viewer({ a, onClose, onDelete }: { a: Attachment; onClose: () => void; onDelete: () => void }) {
  const url = useAttachmentUrl(a);
  const [showText, setShowText] = useState(false);
  return (
    <Sheet open onClose={onClose} title={a.kind === 'card_back' ? 'Card – back' : a.kind === 'card_front' ? 'Visiting card' : 'Photo'}>
      <div className="p-4">
        {a.mime === 'application/pdf' ? (
          <a href={url} target="_blank" rel="noreferrer" className="btn-soft w-full">Open PDF</a>
        ) : (
          url && <img src={url} alt="" className="w-full rounded-xl ring-1 ring-slate-200" />
        )}
        {a.ocrText && (
          <button onClick={() => setShowText(!showText)} className="mt-3 text-sm font-semibold text-brand-700">{showText ? 'Hide' : 'Show'} scanned text</button>
        )}
        {showText && <pre className="mt-2 rounded-xl bg-slate-50 p-3 text-[13px] whitespace-pre-wrap text-slate-600">{a.ocrText}</pre>}
        <button onClick={onDelete} className="btn-danger mt-4 w-full"><Trash2 size={18} /> Delete photo</button>
      </div>
    </Sheet>
  );
}

function Row({ icon, children, href, external }: { icon: React.ReactNode; children: React.ReactNode; href?: string; external?: boolean }) {
  const body = (
    <>
      <span className="mt-0.5 shrink-0 text-slate-400">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
      {href && <ChevronRight size={18} className="mt-0.5 shrink-0 text-slate-300" />}
    </>
  );
  return href ? (
    <a href={href} target={external ? '_blank' : undefined} rel="noreferrer" className="flex items-start gap-3 px-4 py-3 hover:bg-slate-50">{body}</a>
  ) : (
    <div className="flex items-start gap-3 px-4 py-3">{body}</div>
  );
}

export default function ContactDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const c = useContact(id);
  const all = useContacts();
  const events = useContactEvents(id);
  const atts = useAttachments(id);
  const [confirm, setConfirm] = useState(false);
  const [viewing, setViewing] = useState<Attachment | null>(null);
  const [delPhoto, setDelPhoto] = useState<Attachment | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const team = useTeam();

  const ref = all?.find((x) => x.id === c?.referenceId);
  const referred = useMemo(() => (all || []).filter((x) => x.referenceId === id), [all, id]);
  const evs = useMemo(
    () => (events || [])
      .map((e) => ({ e, d: nextOccurrence(e.eventDate, e.repeatsYearly) }))
      .sort((a, b) => (a.d && b.d ? a.d.getTime() - b.d.getTime() : a.d ? -1 : b.d ? 1 : b.e.eventDate.localeCompare(a.e.eventDate))),
    [events],
  );

  if (c === undefined) return <PageHeader title="" />;
  if (c === null || c.deletedAt) return <><PageHeader title="Contact" /><p className="p-8 text-center text-slate-500">This contact was deleted.</p></>;

  const tel = primaryPhone(c);
  const wa = whatsappPhone(c);
  const actions = [
    { label: 'Call', icon: <Phone size={20} />, href: tel && telHref(tel), onClick: () => touchContact(c.id) },
    { label: 'WhatsApp', icon: <MessageCircle size={20} />, href: wa && waHref(wa), external: true, onClick: () => touchContact(c.id) },
    { label: 'SMS', icon: <MessageSquare size={20} />, href: tel && smsHref(tel) },
    { label: 'Email', icon: <Mail size={20} />, href: c.email ? `mailto:${c.email}` : undefined },
    { label: 'Map', icon: <MapPin size={20} />, href: c.address || c.city ? mapsHref([c.address, c.city].filter(Boolean).join(', ')) : undefined, external: true },
  ];

  const onPhoto = async (f?: File) => {
    if (!f) return;
    const { blob } = await shrinkImage(f);
    await addAttachment(blob, { kind: 'photo', contactId: c.id, origName: f.name });
  };

  return (
    <div className="min-h-dvh pb-16">
      <PageHeader
        title=""
        right={
          <div className="mr-1 flex items-center gap-1">
            <button onClick={() => void shareContact(c)} aria-label="Share contact" className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100"><Share2 size={19} /></button>
            <Link to={`/contacts/${c.id}/edit`} className="btn-soft px-3 py-2"><Pencil size={16} /> Edit</Link>
          </div>
        }
      />
      <div className="mx-auto max-w-2xl px-4">
        <div className="card mt-4 flex flex-col items-center px-4 pt-6 pb-5 text-center">
          <Avatar name={c.name} size={76} />
          <h1 className="mt-3 text-xl font-bold text-slate-900">{c.name}</h1>
          {(c.designation || c.company) && <p className="mt-0.5 text-[15px] text-slate-500">{[c.designation, c.company].filter(Boolean).join(' · ')}</p>}
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {c.priority && <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${PRIORITY[c.priority].cls}`}>{PRIORITY[c.priority].label}</span>}
            {c.relation && <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[12px] font-medium text-slate-600">{c.relation}</span>}
            {c.tags.map((t) => <span key={t} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[12px] font-medium text-brand-700">#{t}</span>)}
          </div>
          <div className="mt-5 grid w-full grid-cols-5 gap-1">
            {actions.map((a) => a.href ? (
              <a key={a.label} href={a.href} onClick={a.onClick} target={a.external ? '_blank' : undefined} rel="noreferrer" className="flex flex-col items-center gap-1 text-[12px] font-medium text-brand-700">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50">{a.icon}</span>{a.label}
              </a>
            ) : (
              <span key={a.label} className="flex flex-col items-center gap-1 text-[12px] font-medium text-slate-300">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-50">{a.icon}</span>{a.label}
              </span>
            ))}
          </div>
        </div>

        <div className="card mt-4 divide-y divide-slate-100 overflow-hidden">
          {c.phones.map((p, i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-3">
              <Phone size={18} className="shrink-0 text-slate-400" />
              <a href={telHref(p.number)} className="min-w-0 flex-1">
                <p className="font-medium text-slate-800">{fmtPhone(p.number)}</p>
                <p className="text-[12px] text-slate-500">{PHONE_TYPES.find((t) => t.value === p.type)?.label}</p>
              </a>
              <a href={waHref(p.number)} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 text-emerald-600"><MessageCircle size={17} /></a>
            </div>
          ))}
          {c.email && <Row icon={<Mail size={18} />} href={`mailto:${c.email}`}><p className="break-all text-slate-800">{c.email}</p></Row>}
          {c.company && <Row icon={<Building2 size={18} />}><p className="text-slate-800">{c.company}</p>{c.designation && <p className="text-[12px] text-slate-500">{c.designation}</p>}</Row>}
          {(c.address || c.city) && (
            <Row icon={<MapPin size={18} />} href={mapsHref([c.address, c.city].filter(Boolean).join(', '))} external>
              {c.address && <p className="whitespace-pre-line text-slate-800">{c.address}</p>}
              {c.city && <p className={c.address ? 'text-[12px] text-slate-500' : 'text-slate-800'}>{c.city}</p>}
            </Row>
          )}
          {ref && (
            <Link to={`/contacts/${ref.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <UserRound size={18} className="shrink-0 text-slate-400" />
              <div className="flex-1"><p className="text-[12px] text-slate-500">Introduced by</p><p className="font-medium text-slate-800">{ref.name}</p></div>
              <ChevronRight size={18} className="text-slate-300" />
            </Link>
          )}
          {c.notes && <Row icon={<StickyNote size={18} />}><p className="whitespace-pre-line text-slate-700">{c.notes}</p></Row>}
          <div className="flex items-center gap-3 px-4 py-3">
            <CheckCircle2 size={18} className="shrink-0 text-slate-400" />
            <div className="flex-1">
              <p className="text-[12px] text-slate-500">Last contacted</p>
              <p className="font-medium text-slate-800">{c.lastContactedAt ? fmtDate(c.lastContactedAt) : 'Not recorded'}</p>
            </div>
            <button onClick={() => touchContact(c.id)} className="btn-soft px-3 py-1.5 text-[13px]">Today</button>
          </div>
        </div>

        <Section title="Events" action={<Link to={`/events/new?contact=${c.id}`} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700"><CalendarPlus size={16} /> Add</Link>}>
          {evs.length ? (
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {evs.map(({ e, d }) => (
                <Link key={e.id} to={`/events/${e.id}/edit`} className="block">
                  <EventRowStatic eventName={e.name} type={e.type} eventOf={e.eventOf} date={e.eventDate} next={d} yearly={e.repeatsYearly} />
                </Link>
              ))}
            </div>
          ) : (
            <Link to={`/events/new?contact=${c.id}`} className="card flex items-center justify-center gap-2 px-4 py-4 text-sm font-semibold text-brand-700">
              <CalendarPlus size={18} /> Add birthday, anniversary or function
            </Link>
          )}
        </Section>

        <GiftSection contactId={c.id} eventNames={new Map((events || []).map((e) => [e.id, e.name]))} />

        <Section title="Cards & photos" action={<button onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700"><Camera size={16} /> Add</button>}>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ''; }} />
          {atts && atts.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{atts.map((a) => <Thumb key={a.id} a={a} onOpen={() => setViewing(a)} />)}</div>
          ) : (
            <p className="card px-4 py-4 text-center text-sm text-slate-500">No card photos yet</p>
          )}
        </Section>

        {referred.length > 0 && (
          <Section title={`Introduced ${referred.length} ${referred.length === 1 ? 'person' : 'people'}`}>
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {referred.map((r) => (
                <Link key={r.id} to={`/contacts/${r.id}`} className="flex items-center gap-3 px-4 py-2.5">
                  <Users size={18} className="text-slate-400" /><span className="flex-1 font-medium text-slate-800">{r.name}</span><ChevronRight size={18} className="text-slate-300" />
                </Link>
              ))}
            </div>
          </Section>
        )}

        <button onClick={() => setConfirm(true)} className="btn-danger mt-8 w-full"><Trash2 size={18} /> Delete contact</button>
        <p className="mt-3 text-center text-[12px] text-slate-400">
          Added {fmtDate(c.createdAt.slice(0, 10))}
          {team.length > 1 && memberName(team, c.updatedBy) ? ` · Last edited by ${memberName(team, c.updatedBy)} on ${fmtDate(c.updatedAt.slice(0, 10))}` : ''}
        </p>
      </div>

      <Confirm open={confirm} onClose={() => setConfirm(false)} title="Delete contact?" text={`${c.name}, their events and card photos will be removed.`}
        onConfirm={async () => { await deleteContact(c.id); nav('/contacts', { replace: true }); }} />
      {viewing && <Viewer a={viewing} onClose={() => setViewing(null)} onDelete={() => { setDelPhoto(viewing); setViewing(null); }} />}
      <Confirm open={!!delPhoto} onClose={() => setDelPhoto(null)} title="Delete photo?" onConfirm={() => delPhoto && deleteAttachment(delPhoto.id)} />
    </div>
  );
}

function EventRowStatic({ eventName, type, eventOf, date, next, yearly }: { eventName: string; type: string; eventOf?: string | null; date: string; next: Date | null; yearly: boolean }) {
  const t = eventType(type);
  const days = next ? daysUntil(next) : null;
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-lg ${t.color}`}>{t.emoji}</div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-slate-900">{eventName}{eventOf && eventOf !== 'Self' ? ` · ${eventOf}` : ''}</p>
        <p className="text-[13px] text-slate-500">{fmtDate(date)}{yearly ? ' · every year' : ''}</p>
      </div>
      {days !== null && <span className={`shrink-0 text-[13px] font-semibold ${days <= 1 ? 'text-brand-700' : 'text-slate-500'}`}>{whenLabel(days)}</span>}
    </div>
  );
}

