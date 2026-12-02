import { useMemo, useState } from 'react';
import { Search, UserRound, X } from 'lucide-react';
import { useContacts } from '../lib/hooks';
import { matchContact } from '../lib/search';
import { ContactRow } from './rows';
import { Sheet } from './ui';

/** A field that opens a searchable contact list. */
export function ContactPicker({ value, onChange, placeholder = 'Choose contact', exclude, title = 'Choose contact' }: {
  value?: string | null; onChange: (id: string | null) => void; placeholder?: string; exclude?: string; title?: string;
}) {
  const contacts = useContacts();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const selected = contacts?.find((c) => c.id === value);
  const list = useMemo(() => (contacts || []).filter((c) => c.id !== exclude && matchContact(c, q)).slice(0, 100), [contacts, q, exclude]);

  return (
    <>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(true)} className="input flex items-center gap-2 text-left">
          <UserRound size={18} className="shrink-0 text-slate-400" />
          <span className={`truncate ${selected ? 'text-slate-800' : 'text-slate-400'}`}>{selected?.name || placeholder}</span>
        </button>
        {value && (
          <button type="button" aria-label="Clear" onClick={() => onChange(null)} className="flex w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 ring-1 ring-slate-200">
            <X size={18} />
          </button>
        )}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={title}>
        <div className="sticky top-0 bg-white p-3">
          <div className="relative">
            <Search size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
            <input autoFocus className="input pl-10" placeholder="Search name, mobile, company" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div className="divide-y divide-slate-100 pb-3">
          {list.map((c) => (
            <ContactRow key={c.id} c={c} onClick={() => { onChange(c.id); setOpen(false); setQ(''); }} />
          ))}
          {!list.length && <p className="px-5 py-8 text-center text-sm text-slate-500">No contacts found</p>}
        </div>
      </Sheet>
    </>
  );
}
