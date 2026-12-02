import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import type { Contact, Phone } from '../lib/db';
import type { ContactInput } from '../lib/repo';
import { PHONE_TYPES, PRIORITY, RELATIONS } from '../lib/constants';
import { useContacts } from '../lib/hooks';
import { ContactPicker } from './ContactPicker';
import { Field } from './ui';

export type ContactDraft = ContactInput;

export const emptyContact = (): ContactDraft => ({
  name: '', company: '', designation: '', email: '', phones: [{ number: '', type: 'mobile' }],
  address: '', city: '', relation: '', priority: null, tags: [], referenceId: null, notes: '', lastContactedAt: null,
});

export const draftFrom = (c: Contact): ContactDraft => ({
  id: c.id, name: c.name, company: c.company || '', designation: c.designation || '', email: c.email || '',
  phones: c.phones.length ? c.phones : [{ number: '', type: 'mobile' }], address: c.address || '', city: c.city || '',
  relation: c.relation || '', priority: c.priority || null, tags: c.tags || [], referenceId: c.referenceId || null,
  notes: c.notes || '', lastContactedAt: c.lastContactedAt || null,
});

/** Tidies a draft before saving: drops empty phones, trims text, empties → null. */
export function cleanDraft(d: ContactDraft): ContactDraft {
  const t = (s?: string | null) => (s || '').trim() || null;
  return {
    ...d,
    name: d.name.trim(),
    company: t(d.company), designation: t(d.designation), email: t(d.email)?.toLowerCase() ?? null,
    address: t(d.address), city: t(d.city), relation: t(d.relation), notes: t(d.notes),
    phones: d.phones.map((p) => ({ ...p, number: p.number.trim() })).filter((p) => p.number),
  };
}

const digits = (s: string) => s.replace(/\D/g, '').slice(-10);

export function ContactFormFields({ value, onChange }: { value: ContactDraft; onChange: (v: ContactDraft) => void }) {
  const contacts = useContacts();
  const [tagInput, setTagInput] = useState('');
  const set = <K extends keyof ContactDraft>(k: K, v: ContactDraft[K]) => onChange({ ...value, [k]: v });
  const setPhone = (i: number, p: Partial<Phone>) => set('phones', value.phones.map((x, j) => (j === i ? { ...x, ...p } : x)));

  // Warn if a mobile number is already saved on another contact.
  const duplicates = useMemo(() => {
    const mine = value.phones.map((p) => digits(p.number)).filter((d) => d.length >= 10);
    if (!mine.length || !contacts) return [];
    return contacts.filter((c) => c.id !== value.id && c.phones.some((p) => mine.includes(digits(p.number))));
  }, [value.phones, value.id, contacts]);

  const allTags = useMemo(() => [...new Set((contacts || []).flatMap((c) => c.tags || []))].sort(), [contacts]);
  const cities = useMemo(() => [...new Set((contacts || []).map((c) => c.city).filter(Boolean) as string[])].sort(), [contacts]);

  const addTag = (t: string) => {
    const tag = t.trim().replace(/,$/, '');
    if (tag && !value.tags.includes(tag)) set('tags', [...value.tags, tag]);
    setTagInput('');
  };

  return (
    <div className="space-y-4">
      <Field label="Name *">
        <input className="input" value={value.name} onChange={(e) => set('name', e.target.value)} placeholder="Full name" autoCapitalize="words" />
      </Field>

      <div>
        <span className="label">Mobile / Phone</span>
        <div className="space-y-2">
          {value.phones.map((p, i) => (
            <div key={i} className="flex gap-2">
              <input
                className="input min-w-0 flex-1"
                inputMode="tel"
                value={p.number}
                onChange={(e) => setPhone(i, { number: e.target.value })}
                placeholder="98765 43210"
              />
              <select className="input w-[7.5rem] shrink-0" value={p.type} onChange={(e) => setPhone(i, { type: e.target.value as Phone['type'] })}>
                {PHONE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
              {value.phones.length > 1 && (
                <button type="button" aria-label="Remove number" onClick={() => set('phones', value.phones.filter((_, j) => j !== i))} className="flex w-10 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-red-50 hover:text-red-500">
                  <Trash2 size={18} />
                </button>
              )}
            </div>
          ))}
        </div>
        {value.phones.length < 6 && (
          <button type="button" onClick={() => set('phones', [...value.phones, { number: '', type: 'mobile' }])} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
            <Plus size={16} /> Add another number
          </button>
        )}
        {duplicates.length > 0 && (
          <div className="mt-2 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            <span>
              This number is already saved for{' '}
              {duplicates.map((d, i) => (
                <span key={d.id}>{i > 0 && ', '}<Link className="font-semibold underline" to={`/contacts/${d.id}`}>{d.name}</Link></span>
              ))}
            </span>
          </div>
        )}
      </div>

      <Field label="Email">
        <input className="input" type="email" inputMode="email" autoCapitalize="none" value={value.email || ''} onChange={(e) => set('email', e.target.value)} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company / Firm">
          <input className="input" value={value.company || ''} onChange={(e) => set('company', e.target.value)} />
        </Field>
        <Field label="Designation">
          <input className="input" value={value.designation || ''} onChange={(e) => set('designation', e.target.value)} placeholder="Director, Proprietor…" />
        </Field>
      </div>

      <div>
        <span className="label">Relation</span>
        <div className="flex flex-wrap gap-2">
          {RELATIONS.map((r) => (
            <button type="button" key={r} onClick={() => set('relation', value.relation === r ? '' : r)} className={value.relation === r ? 'chip-on' : 'chip-off'}>
              {r}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="label">Priority</span>
        <div className="grid grid-cols-3 gap-2">
          {(['A', 'B', 'C'] as const).map((p) => (
            <button type="button" key={p} onClick={() => set('priority', value.priority === p ? null : p)}
              className={`rounded-xl px-2 py-2 text-[13px] font-semibold ring-1 transition ${value.priority === p ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200'}`}>
              {PRIORITY[p].label}
            </button>
          ))}
        </div>
      </div>

      <Field label="Reference (introduced by)">
        <ContactPicker value={value.referenceId} onChange={(id) => set('referenceId', id)} exclude={value.id} placeholder="Choose who referred" title="Introduced by" />
      </Field>

      <Field label="City / Place">
        <input className="input" list="cb-cities" value={value.city || ''} onChange={(e) => set('city', e.target.value)} autoCapitalize="words" />
        <datalist id="cb-cities">{cities.map((c) => <option key={c} value={c} />)}</datalist>
      </Field>

      <Field label="Full address">
        <textarea className="input min-h-[84px]" value={value.address || ''} onChange={(e) => set('address', e.target.value)} />
      </Field>

      <div>
        <span className="label">Tags</span>
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
          {value.tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pr-1 pl-2.5 text-[13px] font-medium text-brand-700">
              {t}
              <button type="button" aria-label={`Remove ${t}`} onClick={() => set('tags', value.tags.filter((x) => x !== t))} className="rounded-full p-0.5 hover:bg-brand-100"><X size={14} /></button>
            </span>
          ))}
          <input
            className="min-w-[8rem] flex-1 bg-transparent px-1 py-1 outline-none placeholder:text-slate-400"
            list="cb-tags"
            placeholder={value.tags.length ? 'Add tag' : 'VIP, Diwali list…'}
            value={tagInput}
            onChange={(e) => (e.target.value.endsWith(',') ? addTag(e.target.value) : setTagInput(e.target.value))}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addTag(tagInput); } }}
            onBlur={() => tagInput && addTag(tagInput)}
          />
          <datalist id="cb-tags">{allTags.filter((t) => !value.tags.includes(t)).map((t) => <option key={t} value={t} />)}</datalist>
        </div>
      </div>

      <Field label="Notes">
        <textarea className="input min-h-[84px]" value={value.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="Anything to remember about this person" />
      </Field>
    </div>
  );
}
