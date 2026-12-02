import { useDeferredValue, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Download, Plus, Search, Users, X } from 'lucide-react';
import { useContacts } from '../lib/hooks';
import { matchContact } from '../lib/search';
import { ContactRow } from '../components/rows';
import { Empty } from '../components/ui';

export default function Contacts() {
  const [params] = useSearchParams();
  const contacts = useContacts();
  const [q, setQ] = useState('');
  const [relation, setRelation] = useState('');
  const [keyOnly, setKeyOnly] = useState(false);
  const [tag, setTag] = useState('');
  const dq = useDeferredValue(q);

  const relations = useMemo(() => [...new Set((contacts || []).map((c) => c.relation).filter(Boolean) as string[])].sort(), [contacts]);
  const tags = useMemo(() => [...new Set((contacts || []).flatMap((c) => c.tags))].sort(), [contacts]);

  const list = useMemo(
    () => (contacts || []).filter((c) =>
      (!relation || c.relation === relation) && (!keyOnly || c.priority === 'A') && (!tag || c.tags.includes(tag)) && matchContact(c, dq)),
    [contacts, relation, keyOnly, tag, dq],
  );

  const groups = useMemo(() => {
    const m = new Map<string, typeof list>();
    for (const c of list) {
      const k = /[a-z]/i.test(c.name[0] || '') ? c.name[0].toUpperCase() : '#';
      m.set(k, [...(m.get(k) || []), c]);
    }
    return [...m.entries()].sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
  }, [list]);

  const filtering = !!(relation || keyOnly || tag || dq);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="pt-safe sticky top-0 z-20 bg-canvas/95 px-4 pb-2 backdrop-blur">
        <div className="flex items-baseline justify-between pt-5">
          <h1 className="text-2xl font-bold text-slate-900">Contacts</h1>
          <span className="flex items-center gap-3">
            <span className="text-sm text-slate-500">{filtering ? `${list.length} of ${contacts?.length ?? 0}` : contacts?.length ?? ''}</span>
            <Link to="/contacts/import" className="btn-soft px-3 py-1.5 text-[13px]"><Download size={15} /> Import</Link>
          </span>
        </div>
        <div className="relative mt-3">
          <Search size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
          <input
            className="input pr-10 pl-10"
            placeholder="Search name, mobile, company, city…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus={params.get('search') === '1'}
            type="search"
          />
          {q && (
            <button aria-label="Clear search" onClick={() => setQ('')} className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full p-1.5 text-slate-400">
              <X size={16} />
            </button>
          )}
        </div>
        {(relations.length > 0 || tags.length > 0) && (
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
            <button onClick={() => setKeyOnly(!keyOnly)} className={keyOnly ? 'chip-on' : 'chip-off'}>★ Key (A)</button>
            {relations.map((r) => (
              <button key={r} onClick={() => setRelation(relation === r ? '' : r)} className={relation === r ? 'chip-on' : 'chip-off'}>{r}</button>
            ))}
            {tags.map((t) => (
              <button key={t} onClick={() => setTag(tag === t ? '' : t)} className={tag === t ? 'chip-on' : 'chip-off'}>#{t}</button>
            ))}
          </div>
        )}
      </div>

      <div className="px-4 pt-2">
        {contacts && contacts.length === 0 && (
          <Empty icon={<Users size={26} />} title="No contacts yet" text="Scan a visiting card or add someone manually." action={<div className="flex gap-2"><Link to="/contacts/new" className="btn-primary">Add contact</Link><Link to="/contacts/import" className="btn-soft">Import from phone</Link></div>} />
        )}
        {contacts && contacts.length > 0 && list.length === 0 && <p className="py-12 text-center text-slate-500">No contacts match.</p>}
        {groups.map(([letter, items]) => (
          <div key={letter} className="mb-3">
            <p className="px-1 pb-1 text-[12px] font-bold text-brand-700">{letter}</p>
            <div className="card divide-y divide-slate-100 overflow-hidden">
              {items.map((c) => <ContactRow key={c.id} c={c} />)}
            </div>
          </div>
        ))}
      </div>

      <Link
        to="/contacts/new"
        aria-label="Add contact"
        className="fixed right-4 bottom-24 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-brand-700 shadow-lg ring-1 ring-slate-200 sm:right-[max(1rem,calc(50%-20rem))]"
      >
        <Plus size={26} />
      </Link>
    </div>
  );
}
