import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Camera, FileImage, MailOpen, Plus, Sparkles } from 'lucide-react';
import type { OcrProgress } from '../lib/ocr';
import { scanFile, type ScannedPage } from '../lib/scanFile';
import { parseInvite } from '../lib/inviteParser';
import { addAttachment, saveEvent, type EventInput } from '../lib/repo';
import { EventFormFields, blankEvent, cleanEvent } from '../components/EventForm';
import { OcrLangPicker } from '../components/OcrLangPicker';
import { PageHeader, Sheet } from '../components/ui';

type Target = 'name' | 'place' | 'placeAdd' | 'eventOf' | 'notes';
const TARGETS: { key: Target; label: string }[] = [
  { key: 'name', label: 'Event name' },
  { key: 'place', label: 'Place / Venue' },
  { key: 'placeAdd', label: 'Add to venue' },
  { key: 'eventOf', label: 'Event of' },
  { key: 'notes', label: 'Add to notes' },
];

function fromText(text: string, base: EventInput): EventInput {
  const p = parseInvite(text);
  return {
    ...base,
    type: p.type,
    name: p.name,
    eventOf: p.eventOf || base.eventOf || '',
    eventDate: p.date || base.eventDate,
    place: p.place,
    notes: p.notes,
    repeatsYearly: false, // an invitation is for one date
  };
}

export default function ScanInvite() {
  const nav = useNavigate();
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pages, setPages] = useState<ScannedPage[]>([]);
  const [busy, setBusy] = useState<OcrProgress | null>(null);
  const [error, setError] = useState('');
  const [ev, setEv] = useState<EventInput>({ ...blankEvent(null), type: 'wedding', name: 'Wedding', eventOf: '', repeatsYearly: false });
  const [nameTouched, setNameTouched] = useState(false);
  const [chip, setChip] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  useEffect(() => () => pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const lines = [...new Set(pages.flatMap((p) => parseInvite(p.text).lines))];

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setBusy({ stage: 'loading', progress: 0 });
    try {
      const page = await scanFile(file, setBusy);
      const next = [...pages, page].slice(0, 4);
      setPages(next);
      // re-read all pages together; keep the contact the user already picked
      setEv((cur) => fromText(next.map((p) => p.text).join('\n'), { ...cur }));
      if (!page.text.trim()) setError('No text could be read. Try a clearer photo, or fill in the details below.');
    } catch (err) {
      setError((err as Error).message || 'Could not read this file.');
    } finally {
      setBusy(null);
    }
  };

  const assign = (t: Target, text: string) => {
    setEv((e) => {
      switch (t) {
        case 'name': setNameTouched(true); return { ...e, name: text };
        case 'place': return { ...e, place: text };
        case 'placeAdd': return { ...e, place: [e.place, text].filter(Boolean).join(', ') };
        case 'eventOf': return { ...e, eventOf: text };
        case 'notes': return { ...e, notes: [e.notes, text].filter(Boolean).join('\n') };
      }
    });
    setChip(null);
  };

  const save = async () => {
    const clean = cleanEvent(ev);
    if (typeof clean === 'string') return setError(clean);
    setSaving(true);
    try {
      const id = await saveEvent(clean);
      for (const p of pages) {
        await addAttachment(p.blob, { kind: 'invitation', eventId: id, ocrText: p.text, origName: p.name.replace(/\.[^.]+$/, '') + '.jpg' });
      }
      nav(`/events/${id}/edit`, { replace: true });
    } finally {
      setSaving(false);
    }
  };

  const pickers = (
    <>
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void handleFile(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { void handleFile(e.target.files?.[0]); e.target.value = ''; }} />
    </>
  );

  if (!pages.length && !busy) {
    return (
      <div className="min-h-dvh">
        <PageHeader title="Scan invitation" />
        {pickers}
        <div className="mx-auto max-w-md p-5">
          <div className="card flex flex-col items-center px-6 py-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-50 text-amber-600"><MailOpen size={32} /></div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">Add an event from an invitation</h2>
            <p className="mt-1 text-[15px] text-slate-500">Wedding card, opening, besnu or any function. Date, venue and type are filled in — you check before saving.</p>
            <button onClick={() => camRef.current?.click()} className="btn-primary mt-6 w-full py-3.5"><Camera size={20} /> Take photo</button>
            <button onClick={() => fileRef.current?.click()} className="btn-soft mt-3 w-full py-3.5"><FileImage size={20} /> Choose photo or PDF</button>
          </div>
          <OcrLangPicker />
          {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          <p className="mt-5 px-1 text-[13px] text-slate-500">Tip: WhatsApp invitations can be shared straight from the gallery. For a card with several pages, add each page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh pb-28">
      <PageHeader title="Check event" right={<button onClick={save} disabled={saving || !!busy} className="btn-primary mr-1 px-4 py-2">Save</button>} />
      {pickers}
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <div className="grid grid-cols-3 gap-3">
          {pages.map((p, i) => (
            <div key={p.url} className="relative overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
              <img src={p.url} alt={`Page ${i + 1}`} className="aspect-[0.75] w-full object-cover" />
              <span className="absolute top-1.5 left-1.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">Page {i + 1}</span>
            </div>
          ))}
          {pages.length < 4 && !busy && (
            <button onClick={() => camRef.current?.click()} className="flex aspect-[0.75] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-[13px] font-semibold text-slate-500">
              <Plus size={20} /> Add page
            </button>
          )}
        </div>

        {busy && (
          <div className="card p-4">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-slate-800">
              <Sparkles size={18} className="text-brand-600" />
              {busy.stage === 'loading' ? 'Starting reader…' : `Reading invitation… ${Math.round(busy.progress * 100)}%`}
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-100">
              <div className={`h-full rounded-full bg-brand-600 transition-all ${busy.stage === 'loading' ? 'w-1/4 animate-pulse' : ''}`} style={busy.stage === 'reading' ? { width: `${Math.max(5, busy.progress * 100)}%` } : undefined} />
            </div>
          </div>
        )}

        {error && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p>}

        {lines.length > 0 && !busy && (
          <div className="card p-4">
            <p className="text-[13px] font-semibold text-slate-700">Text found on invitation</p>
            <p className="mb-2.5 text-[12px] text-slate-500">Tap a line to put it in the right field.</p>
            <div className="flex flex-wrap gap-1.5">
              {lines.map((l) => (
                <button key={l} onClick={() => setChip(l)} className="max-w-full truncate rounded-lg bg-slate-100 px-2.5 py-1.5 text-left text-[13px] text-slate-700 hover:bg-brand-50">{l}</button>
              ))}
            </div>
          </div>
        )}

        {!busy && (
          <>
            <div className="card p-4">
              <EventFormFields value={ev} onChange={setEv} nameTouched={nameTouched} onNameTouched={() => setNameTouched(true)} contactLabel="Invited by / whose event" />
            </div>
            <button onClick={save} disabled={saving} className="btn-primary w-full py-3">{saving ? 'Saving…' : 'Save event'}</button>
          </>
        )}
      </div>

      <Sheet open={!!chip} onClose={() => setChip(null)} title="Put this text in…">
        <p className="mx-5 mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[15px] text-slate-800">{chip}</p>
        <div className="grid grid-cols-2 gap-2 p-5">
          {TARGETS.map((t) => <button key={t.key} onClick={() => chip && assign(t.key, chip)} className="btn-soft py-3">{t.label}</button>)}
        </div>
      </Sheet>
    </div>
  );
}
