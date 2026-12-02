import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Contact as ContactIcon, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { FIELDS, guessField, importRows, markDuplicates, parseVcf, pickFromPhone, pickerSupported, rowsFromSheet, type Field, type ImportRow } from '../lib/importer';
import { fmtDate } from '../lib/dates';
import { fmtPhone } from '../lib/phone';
import { useOnline } from '../lib/hooks';
import { PageHeader } from '../components/ui';

interface Sheet { headers: string[]; rows: string[][]; total: number }

export default function Import() {
  const nav = useNavigate();
  const online = useOnline();
  const vcfRef = useRef<HTMLInputElement>(null);
  const xlsRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [map, setMap] = useState<Field[]>([]);
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<{ contacts: number; events: number } | null>(null);

  const load = async (list: ImportRow[]) => {
    if (!list.length) return setError('No contacts found in that file.');
    const marked = await markDuplicates(list);
    setRows(marked);
    setSelected(new Set(marked.filter((r) => !r.duplicateOf).map((r) => r.key)));
    setError('');
  };

  const fromPicker = async () => {
    try {
      await load(await pickFromPhone());
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message || 'Could not open phone contacts.');
    }
  };

  const fromVcf = async (f?: File) => {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return setError('File is larger than 10 MB.');
    await load(parseVcf(await f.text()));
  };

  const fromSheet = async (f?: File) => {
    if (!f) return;
    setBusy('Reading file…');
    try {
      const form = new FormData();
      form.append('file', f, f.name);
      const s = await api<Sheet>('/import/sheet', { form });
      setSheet(s);
      setMap(s.headers.map(guessField));
      setError('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  };

  const applyMap = async () => {
    if (!sheet) return;
    if (!map.some((m) => m === 'name' || m === 'firstName' || m === 'company')) return setError('Choose which column has the name.');
    await load(rowsFromSheet(sheet.rows, map));
    setSheet(null);
  };

  const run = async () => {
    if (!rows) return;
    setBusy('Importing…');
    try {
      setDone(await importRows(rows.filter((r) => selected.has(r.key)), tag.trim() || undefined));
    } finally {
      setBusy('');
    }
  };

  const dupCount = useMemo(() => rows?.filter((r) => r.duplicateOf).length || 0, [rows]);
  const toggle = (k: string) => setSelected((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  if (done) {
    return (
      <div className="min-h-dvh">
        <PageHeader title="Import contacts" back="/contacts" />
        <div className="mx-auto max-w-md p-5">
          <div className="card flex flex-col items-center px-6 py-8 text-center">
            <p className="text-4xl">✅</p>
            <h2 className="mt-3 text-lg font-bold text-slate-900">{done.contacts} contact{done.contacts === 1 ? '' : 's'} imported</h2>
            {done.events > 0 && <p className="mt-1 text-slate-500">plus {done.events} birthday / anniversary reminder{done.events === 1 ? '' : 's'}</p>}
            <button onClick={() => nav('/contacts', { replace: true })} className="btn-primary mt-6 w-full">See contacts</button>
          </div>
        </div>
      </div>
    );
  }

  // Step 2b: map Excel columns
  if (sheet) {
    return (
      <div className="min-h-dvh pb-24">
        <PageHeader title="Match columns" />
        <div className="mx-auto max-w-2xl space-y-3 p-4">
          <p className="px-1 text-sm text-slate-500">{sheet.total} rows found. Check what each column contains — we guessed from the headings.</p>
          <div className="card divide-y divide-slate-100 overflow-hidden">
            {sheet.headers.map((h, i) => (
              <div key={i} className="flex items-center gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-800">{h || `Column ${i + 1}`}</p>
                  <p className="truncate text-[12px] text-slate-500">e.g. {sheet.rows.find((r) => r[i])?.[i] || '—'}</p>
                </div>
                <select className="input w-40 shrink-0 py-2" value={map[i]} onChange={(e) => setMap(map.map((m, j) => (j === i ? (e.target.value as Field) : m)))}>
                  {FIELDS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                </select>
              </div>
            ))}
          </div>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          <button onClick={applyMap} className="btn-primary w-full py-3">Continue</button>
        </div>
      </div>
    );
  }

  // Step 3: preview and choose
  if (rows) {
    const count = selected.size;
    return (
      <div className="min-h-dvh pb-28">
        <PageHeader title={`${rows.length} contacts found`} />
        <div className="mx-auto max-w-2xl space-y-3 p-4">
          {dupCount > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{dupCount} already in ContactBook (same mobile number) — left unticked.</p>}
          <div className="flex items-center justify-between px-1">
            <button onClick={() => setSelected(new Set(rows.map((r) => r.key)))} className="text-sm font-semibold text-brand-700">Select all</button>
            <button onClick={() => setSelected(new Set())} className="text-sm font-semibold text-slate-500">Clear</button>
          </div>
          <div className="card divide-y divide-slate-100 overflow-hidden">
            {rows.slice(0, 1000).map((r) => (
              <label key={r.key} className="flex cursor-pointer items-center gap-3 px-4 py-2.5">
                <input type="checkbox" className="h-5 w-5 shrink-0 accent-brand-600" checked={selected.has(r.key)} onChange={() => toggle(r.key)} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-800">{r.name}</p>
                  <p className="truncate text-[12px] text-slate-500">
                    {[r.phones.map((p) => fmtPhone(p.number)).join(', '), r.company, r.birthday && `🎂 ${fmtDate(r.birthday)}`].filter(Boolean).join(' · ') || 'No number'}
                  </p>
                  {r.duplicateOf && <p className="text-[12px] font-medium text-amber-700">Already saved as {r.duplicateOf}</p>}
                </div>
              </label>
            ))}
          </div>
          <label className="block">
            <span className="label">Add a tag to all imported (optional)</span>
            <input className="input" value={tag} onChange={(e) => setTag(e.target.value)} placeholder="e.g. Phone import, Diwali list" />
          </label>
        </div>
        <div className="pb-safe fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
          <button onClick={run} disabled={!count || !!busy} className="btn-primary mx-auto flex w-full max-w-2xl py-3">{busy || `Import ${count} contact${count === 1 ? '' : 's'}`}</button>
        </div>
      </div>
    );
  }

  // Step 1: choose a source
  return (
    <div className="min-h-dvh">
      <PageHeader title="Import contacts" />
      <input ref={vcfRef} type="file" accept=".vcf,text/vcard,text/x-vcard" className="hidden" onChange={(e) => { void fromVcf(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={xlsRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { void fromSheet(e.target.files?.[0]); e.target.value = ''; }} />
      <div className="mx-auto max-w-md space-y-3 p-5">
        {pickerSupported() && (
          <button onClick={fromPicker} className="card flex w-full items-center gap-4 px-4 py-4 text-left">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><ContactIcon size={24} /></span>
            <span className="flex-1"><span className="block font-semibold text-slate-800">Choose from phone contacts</span><span className="block text-[13px] text-slate-500">Pick the people you want — numbers and emails come across</span></span>
          </button>
        )}
        <button onClick={() => vcfRef.current?.click()} className="card flex w-full items-center gap-4 px-4 py-4 text-left">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600"><FileText size={24} /></span>
          <span className="flex-1"><span className="block font-semibold text-slate-800">Contacts file (.vcf)</span><span className="block text-[13px] text-slate-500">Export from your phone's Contacts app. Includes birthdays if saved.</span></span>
        </button>
        <button onClick={() => xlsRef.current?.click()} disabled={!online} className="card flex w-full items-center gap-4 px-4 py-4 text-left disabled:opacity-50">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><FileSpreadsheet size={24} /></span>
          <span className="flex-1"><span className="block font-semibold text-slate-800">Excel or CSV list</span><span className="block text-[13px] text-slate-500">Name, mobile, company… Birthday and anniversary columns become reminders.</span></span>
        </button>
        {busy && <p className="flex items-center gap-2 px-1 text-sm text-slate-600"><Upload size={16} className="animate-pulse" /> {busy}</p>}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="space-y-1.5 px-1 pt-2 text-[13px] text-slate-500">
          <p className="font-semibold text-slate-600">How to get a .vcf file</p>
          <p>• <b>Android:</b> Contacts app → ⋮ menu → Manage contacts → Export → .vcf file</p>
          <p>• <b>iPhone:</b> on a computer, iCloud.com → Contacts → select → Export vCard. Or share single contacts from the Contacts app.</p>
          <p>Contacts already saved here (same mobile number) are skipped automatically.</p>
        </div>
      </div>
    </div>
  );
}
