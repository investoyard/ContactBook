import { useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useContacts, useOnline } from '../lib/hooks';
import { syncNow } from '../lib/sync';
import { PageHeader } from '../components/ui';

function download(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function Export() {
  const contacts = useContacts();
  const online = useOnline();
  const [tag, setTag] = useState('');
  const [relation, setRelation] = useState('');
  const [busy, setBusy] = useState('');
  const tags = useMemo(() => [...new Set((contacts || []).flatMap((c) => c.tags))].sort(), [contacts]);
  const relations = useMemo(() => [...new Set((contacts || []).map((c) => c.relation).filter(Boolean) as string[])].sort(), [contacts]);
  const count = (contacts || []).filter((c) => (!tag || c.tags.includes(tag)) && (!relation || c.relation === relation)).length;

  const go = async (key: string, url: string) => {
    setBusy(key);
    try {
      await syncNow(); // make sure the latest edits are on the server first
      download(url);
    } finally {
      setTimeout(() => setBusy(''), 1500);
    }
  };

  const q = new URLSearchParams({ ...(tag ? { tag } : {}), ...(relation ? { relation } : {}) }).toString();

  return (
    <div className="min-h-dvh pb-10">
      <PageHeader title="Export to Excel" />
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        {!online && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">You're offline. Export needs an internet connection.</p>}

        <div className="card space-y-4 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><FileSpreadsheet size={22} /></span>
            <div>
              <p className="font-semibold text-slate-800">Contacts</p>
              <p className="text-[13px] text-slate-500">Name, numbers, company, address, tags… — e.g. a Diwali greeting or invitation list</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="label">Tag</span>
              <select className="input" value={tag} onChange={(e) => setTag(e.target.value)}>
                <option value="">All</option>
                {tags.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="label">Relation</span>
              <select className="input" value={relation} onChange={(e) => setRelation(e.target.value)}>
                <option value="">All</option>
                {relations.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
          </div>
          <button disabled={!online || !count || !!busy} onClick={() => go('c', `/api/export/contacts.xlsx${q ? `?${q}` : ''}`)} className="btn-primary w-full">
            {busy === 'c' ? 'Preparing…' : `Download ${count} contact${count === 1 ? '' : 's'}`}
          </button>
        </div>

        <div className="card space-y-4 p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><FileSpreadsheet size={22} /></span>
            <div>
              <p className="font-semibold text-slate-800">Events and gifts</p>
              <p className="text-[13px] text-slate-500">All events sorted by next date, plus a Gifts &amp; Shagun sheet</p>
            </div>
          </div>
          <button disabled={!online || !!busy} onClick={() => go('e', '/api/export/events.xlsx')} className="btn-primary w-full">{busy === 'e' ? 'Preparing…' : 'Download events'}</button>
        </div>
      </div>
    </div>
  );
}
