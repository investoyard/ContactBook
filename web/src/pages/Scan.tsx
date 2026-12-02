import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Camera, ChevronRight, FileImage, MailOpen, Plus, RotateCw, ScanLine, Sparkles } from 'lucide-react';
import { readPdf, readText, type OcrProgress } from '../lib/ocr';
import { parseCard, type ParsedCard } from '../lib/cardParser';
import { canvasToJpeg, rotateCanvas, shrinkImage } from '../lib/image';
import { addAttachment, saveContact } from '../lib/repo';
import { ContactFormFields, cleanDraft, emptyContact, type ContactDraft } from '../components/ContactForm';
import { OcrLangPicker } from '../components/OcrLangPicker';
import { PageHeader, Sheet } from '../components/ui';

interface Side { canvas: HTMLCanvasElement; blob: Blob; url: string; text: string; name: string }

type Target = 'name' | 'company' | 'designation' | 'phone' | 'email' | 'city' | 'address' | 'notes';
const TARGETS: { key: Target; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'phone', label: 'Add as mobile' },
  { key: 'company', label: 'Company' },
  { key: 'designation', label: 'Designation' },
  { key: 'email', label: 'Email' },
  { key: 'city', label: 'City' },
  { key: 'address', label: 'Add to address' },
  { key: 'notes', label: 'Add to notes' },
];

/** Puts parsed card fields into the form; with `merge`, only fills what's still empty (used for the back side). */
function applyParsed(d: ContactDraft, p: ParsedCard, merge: boolean): ContactDraft {
  const pick = (cur: string | null | undefined, v: string) => (merge && cur ? cur : v || cur || '');
  const phones = [...d.phones.filter((x) => x.number), ...p.phones.filter((x) => !d.phones.some((y) => y.number.replace(/\D/g, '') === x.number))];
  const web = p.website && !(d.notes || '').includes(p.website) ? `Website: ${p.website}` : '';
  return {
    ...d,
    name: pick(d.name, p.name),
    company: pick(d.company, p.company),
    designation: pick(d.designation, p.designation),
    email: pick(d.email, p.email),
    address: pick(d.address, p.address),
    city: pick(d.city, p.city),
    phones: phones.length ? phones : [{ number: '', type: 'mobile' }],
    notes: [merge ? d.notes : '', web].filter(Boolean).join('\n'),
  };
}

export default function Scan() {
  const nav = useNavigate();
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [sides, setSides] = useState<Side[]>([]);
  const [busy, setBusy] = useState<OcrProgress | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<ContactDraft>(emptyContact());
  const [chip, setChip] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const nextIsBack = useRef(false);

  // free preview images when leaving the page
  const sidesRef = useRef(sides);
  sidesRef.current = sides;
  useEffect(() => () => sidesRef.current.forEach((s) => URL.revokeObjectURL(s.url)), []);

  const lines = [...new Set(sides.flatMap((s) => parseCard(s.text).lines))];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const back = nextIsBack.current && sides.length > 0;
    setError('');
    setBusy({ stage: 'loading', progress: 0 });
    try {
      let canvas: HTMLCanvasElement;
      let blob: Blob;
      let text = '';
      if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
        const pdf = await readPdf(file);
        canvas = pdf.canvas;
        blob = await canvasToJpeg(canvas);
        if (pdf.text.replace(/\s/g, '').length > 20) text = pdf.text; // real text inside the PDF – no OCR needed
      } else {
        ({ canvas, blob } = await shrinkImage(file));
      }
      if (!text) text = await readText(canvas, setBusy);
      const side: Side = { canvas, blob, url: URL.createObjectURL(blob), text, name: file.name };
      const parsed = parseCard(text);
      if (back) {
        setSides((s) => [...s.slice(0, 1), side]);
        setDraft((d) => applyParsed(d, parsed, true));
      } else {
        setSides([side]);
        setDraft(applyParsed(emptyContact(), parsed, false));
      }
      if (!text.trim()) setError('No text could be read. Try a clearer, well-lit photo, or type the details below.');
    } catch (err) {
      setError((err as Error).message || 'Could not read this file.');
    } finally {
      setBusy(null);
      nextIsBack.current = false;
    }
  };

  const rotate = async () => {
    const front = sides[0];
    if (!front) return;
    setBusy({ stage: 'loading', progress: 0 });
    try {
      const canvas = rotateCanvas(front.canvas);
      const blob = await canvasToJpeg(canvas);
      const text = await readText(canvas, setBusy);
      URL.revokeObjectURL(front.url);
      setSides((s) => [{ ...front, canvas, blob, text, url: URL.createObjectURL(blob) }, ...s.slice(1)]);
      setDraft(applyParsed(emptyContact(), parseCard(text), false));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const assign = (t: Target, text: string) => {
    setDraft((d) => {
      switch (t) {
        case 'phone': {
          const num = text.replace(/[^\d+]/g, '');
          const phones = d.phones.filter((p) => p.number);
          return { ...d, phones: [...phones, { number: num || text, type: 'mobile' }] };
        }
        case 'address':
          return { ...d, address: [d.address, text].filter(Boolean).join(', ') };
        case 'notes':
          return { ...d, notes: [d.notes, text].filter(Boolean).join('\n') };
        case 'email':
          return { ...d, email: text.replace(/\s+/g, '').toLowerCase() };
        default:
          return { ...d, [t]: text };
      }
    });
    setChip(null);
  };

  const save = async () => {
    const d = cleanDraft(draft);
    if (!d.name) return setError('Please enter a name before saving.');
    setSaving(true);
    try {
      const id = await saveContact(d);
      for (const [i, s] of sides.entries()) {
        await addAttachment(s.blob, { kind: i === 0 ? 'card_front' : 'card_back', contactId: id, ocrText: s.text, origName: s.name.replace(/\.[^.]+$/, '') + '.jpg' });
      }
      nav(`/contacts/${id}`, { replace: true });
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

  // Step 1: choose a photo
  if (!sides.length && !busy) {
    return (
      <div className="min-h-dvh">
        <PageHeader title="Scan visiting card" />
        {pickers}
        <div className="mx-auto max-w-md p-5">
          <div className="card flex flex-col items-center px-6 py-8 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><ScanLine size={32} /></div>
            <h2 className="mt-4 text-lg font-bold text-slate-900">Add a contact from a card</h2>
            <p className="mt-1 text-[15px] text-slate-500">The card is read on your phone. You check the details and fix anything before saving.</p>
            <button onClick={() => camRef.current?.click()} className="btn-primary mt-6 w-full py-3.5"><Camera size={20} /> Take photo</button>
            <button onClick={() => fileRef.current?.click()} className="btn-soft mt-3 w-full py-3.5"><FileImage size={20} /> Choose photo or PDF</button>
          </div>
          <OcrLangPicker />
          {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          <Link to="/scan/invite" replace className="card mt-4 flex items-center gap-3 px-4 py-3.5">
            <MailOpen size={22} className="text-amber-600" />
            <span className="flex-1"><span className="block font-semibold text-slate-800">Scanning an invitation?</span><span className="block text-[13px] text-slate-500">Wedding, opening, besnu → adds an event</span></span>
            <ChevronRight size={18} className="text-slate-300" />
          </Link>
          <div className="mt-5 space-y-2 px-1 text-[13px] text-slate-500">
            <p className="font-semibold text-slate-600">For best results</p>
            <p>• Put the card flat on a plain, dark surface</p>
            <p>• Good light, no shadow or glare</p>
            <p>• Fill the frame with the card and keep it straight</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh pb-28">
      <PageHeader title="Check details" right={<button onClick={save} disabled={saving || !!busy} className="btn-primary mr-1 px-4 py-2">Save</button>} />
      {pickers}
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <div className="grid grid-cols-2 gap-3">
          {sides.map((s, i) => (
            <div key={s.url} className="relative overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
              <img src={s.url} alt={i === 0 ? 'Card front' : 'Card back'} className="aspect-[1.6] w-full object-contain" />
              <span className="absolute top-1.5 left-1.5 rounded-md bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{i === 0 ? 'Front' : 'Back'}</span>
            </div>
          ))}
          {sides.length === 1 && !busy && (
            <button onClick={() => { nextIsBack.current = true; camRef.current?.click(); }} className="flex aspect-[1.6] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 text-[13px] font-semibold text-slate-500">
              <Plus size={20} /> Add back side
            </button>
          )}
        </div>

        {busy && (
          <div className="card p-4">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-slate-800">
              <Sparkles size={18} className="text-brand-600" />
              {busy.stage === 'loading' ? 'Starting card reader…' : `Reading card… ${Math.round(busy.progress * 100)}%`}
            </p>
            {busy.stage === 'loading' && <p className="mt-1 text-[12px] text-slate-500">First time can take a little longer while the reader downloads.</p>}
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-100">
              <div className={`h-full rounded-full bg-brand-600 transition-all ${busy.stage === 'loading' ? 'w-1/4 animate-pulse' : ''}`} style={busy.stage === 'reading' ? { width: `${Math.max(5, busy.progress * 100)}%` } : undefined} />
            </div>
          </div>
        )}

        {!busy && sides.length > 0 && (
          <div className="flex gap-2">
            <button onClick={rotate} className="btn-ghost flex-1 py-2 text-[13px] ring-1 ring-slate-200"><RotateCw size={16} /> Rotate & read again</button>
            <button onClick={() => { setSides([]); setDraft(emptyContact()); setError(''); }} className="btn-ghost flex-1 py-2 text-[13px] ring-1 ring-slate-200"><Camera size={16} /> New photo</button>
          </div>
        )}

        {error && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{error}</p>}

        {lines.length > 0 && !busy && (
          <div className="card p-4">
            <p className="text-[13px] font-semibold text-slate-700">Text found on card</p>
            <p className="mb-2.5 text-[12px] text-slate-500">Something in the wrong box? Tap a line to put it in the right field.</p>
            <div className="flex flex-wrap gap-1.5">
              {lines.map((l) => (
                <button key={l} onClick={() => setChip(l)} className="max-w-full truncate rounded-lg bg-slate-100 px-2.5 py-1.5 text-left text-[13px] text-slate-700 hover:bg-brand-50 hover:text-brand-800">{l}</button>
              ))}
            </div>
          </div>
        )}

        {!busy && (
          <>
            <div className="card p-4"><ContactFormFields value={draft} onChange={setDraft} /></div>
            <button onClick={save} disabled={saving} className="btn-primary w-full py-3">{saving ? 'Saving…' : 'Save contact'}</button>
          </>
        )}
      </div>

      <Sheet open={!!chip} onClose={() => setChip(null)} title="Put this text in…">
        <p className="mx-5 mt-4 rounded-xl bg-slate-50 px-3 py-2 text-[15px] text-slate-800">{chip}</p>
        <div className="grid grid-cols-2 gap-2 p-5">
          {TARGETS.map((t) => (
            <button key={t.key} onClick={() => chip && assign(t.key, chip)} className="btn-soft py-3">{t.label}</button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
