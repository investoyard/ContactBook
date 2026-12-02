import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Gift as GiftIcon, Plus, Trash2 } from 'lucide-react';
import type { Gift, GiftDirection, GiftKind } from '../lib/db';
import { useGifts } from '../lib/hooks';
import { deleteGift, saveGift, type GiftInput } from '../lib/repo';
import { fmtDate, inr, todayYmd } from '../lib/dates';
import { Field, Section, Sheet } from './ui';

const KINDS: { value: GiftKind; label: string }[] = [
  { value: 'cash', label: '💵 Cash / Shagun' },
  { value: 'gift', label: '🎁 Gift' },
  { value: 'other', label: '📦 Other' },
];

function GiftForm({ initial, onClose }: { initial: GiftInput; onClose: () => void }) {
  const [g, setG] = useState<GiftInput>(initial);
  const set = <K extends keyof GiftInput>(k: K, v: GiftInput[K]) => setG({ ...g, [k]: v });
  const save = async () => {
    await saveGift({ ...g, item: g.item?.trim() || null, notes: g.notes?.trim() || null });
    onClose();
  };
  return (
    <div className="space-y-4 p-5">
      <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
        {(['given', 'received'] as GiftDirection[]).map((d) => (
          <button key={d} type="button" onClick={() => set('direction', d)}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold ${g.direction === d ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
            {d === 'given' ? <ArrowUpRight size={16} /> : <ArrowDownLeft size={16} />} {d === 'given' ? 'We gave' : 'We received'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {KINDS.map((k) => (
          <button key={k.value} type="button" onClick={() => set('kind', k.value)}
            className={`rounded-xl px-1 py-2 text-[12px] font-semibold ring-1 ${g.kind === k.value ? 'bg-brand-50 text-brand-800 ring-brand-500' : 'bg-white text-slate-600 ring-slate-200'}`}>{k.label}</button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (₹)">
          <input className="input" inputMode="decimal" value={g.amount ?? ''} placeholder={g.kind === 'cash' ? '1100' : 'Approx. value'}
            onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, ''); set('amount', v === '' ? null : Number(v)); }} />
        </Field>
        <Field label="Date">
          <input className="input" type="date" value={g.giftDate} onChange={(e) => set('giftDate', e.target.value || todayYmd())} />
        </Field>
      </div>
      <Field label={g.kind === 'cash' ? 'Details' : 'What was it?'}>
        <input className="input" value={g.item || ''} onChange={(e) => set('item', e.target.value)} placeholder={g.kind === 'cash' ? 'Envelope, cheque…' : 'Silver coin, sweets box…'} />
      </Field>
      <Field label="Notes">
        <input className="input" value={g.notes || ''} onChange={(e) => set('notes', e.target.value)} />
      </Field>
      <button onClick={save} className="btn-primary w-full py-3">Save</button>
      {initial.id && (
        <button onClick={async () => { await deleteGift(initial.id!); onClose(); }} className="btn-danger w-full"><Trash2 size={18} /> Delete</button>
      )}
    </div>
  );
}

function GiftRow({ g, onClick, showEvent }: { g: Gift; onClick: () => void; showEvent?: string }) {
  const given = g.direction === 'given';
  return (
    <button onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${given ? 'bg-orange-50 text-orange-600' : 'bg-emerald-50 text-emerald-600'}`}>
        {given ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-800">{g.item || (g.kind === 'cash' ? 'Cash / Shagun' : g.kind === 'gift' ? 'Gift' : 'Other')}</p>
        <p className="truncate text-[12px] text-slate-500">{given ? 'Given' : 'Received'} · {fmtDate(g.giftDate)}{showEvent ? ` · ${showEvent}` : ''}</p>
      </div>
      {g.amount != null && <span className={`shrink-0 font-semibold ${given ? 'text-orange-700' : 'text-emerald-700'}`}>{inr(g.amount)}</span>}
    </button>
  );
}

/** Gifts list with totals. Pass eventId (event screen) or contactId (contact screen). */
export function GiftSection({ contactId, eventId, eventDate, eventNames }: {
  contactId?: string | null; eventId?: string; eventDate?: string; eventNames?: Map<string, string>;
}) {
  const gifts = useGifts(eventId ? { eventId } : { contactId: contactId || undefined });
  const [editing, setEditing] = useState<GiftInput | null>(null);
  const given = (gifts || []).filter((g) => g.direction === 'given').reduce((s, g) => s + (g.amount || 0), 0);
  const received = (gifts || []).filter((g) => g.direction === 'received').reduce((s, g) => s + (g.amount || 0), 0);

  const blank = (): GiftInput => ({
    contactId: contactId || null, eventId: eventId || null, direction: 'given', kind: 'cash', amount: null, item: '',
    giftDate: eventDate && eventDate <= todayYmd() ? eventDate : todayYmd(), notes: '',
  });

  return (
    <Section title="Gifts & Shagun" action={<button onClick={() => setEditing(blank())} className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700"><Plus size={16} /> Add</button>}>
      {gifts && gifts.length > 0 ? (
        <div className="card overflow-hidden">
          {(given > 0 || received > 0) && (
            <div className="grid grid-cols-2 divide-x divide-slate-100 border-b border-slate-100 text-center">
              <div className="py-2.5"><p className="text-[11px] font-medium text-slate-500 uppercase">Given</p><p className="font-bold text-orange-700">{inr(given)}</p></div>
              <div className="py-2.5"><p className="text-[11px] font-medium text-slate-500 uppercase">Received</p><p className="font-bold text-emerald-700">{inr(received)}</p></div>
            </div>
          )}
          <div className="divide-y divide-slate-100">
            {gifts.map((g) => (
              <GiftRow key={g.id} g={g} showEvent={!eventId && g.eventId ? eventNames?.get(g.eventId) : undefined}
                onClick={() => setEditing({ ...g })} />
            ))}
          </div>
        </div>
      ) : (
        <button onClick={() => setEditing(blank())} className="card flex w-full items-center justify-center gap-2 px-4 py-4 text-sm font-semibold text-brand-700">
          <GiftIcon size={18} /> Note a gift or shagun
        </button>
      )}
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? 'Edit gift' : 'Add gift / shagun'}>
        {editing && <GiftForm key={editing.id || 'new'} initial={editing} onClose={() => setEditing(null)} />}
      </Sheet>
    </Section>
  );
}
