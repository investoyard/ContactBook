import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { saveSettings, useSettings } from '../lib/settings';
import { DEFAULT_TEMPLATES, PLACEHOLDERS, TEMPLATE_INFO, renderWish, type TemplateKey } from '../lib/wish';
import type { CEvent, Contact } from '../lib/db';
import { PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';

// Sample data for the live preview
const SAMPLE_CONTACT = { id: 'x', name: 'Rameshbhai Patel', company: 'Shree Ganesh Traders', phones: [], tags: [], createdAt: '', updatedAt: '' } as Contact;
function sampleEvent(key: TemplateKey): CEvent {
  const type = key.replace('_family', '') as CEvent['type'];
  const names: Record<string, string> = { opening: 'new showroom', festival: 'Diwali', meeting: 'GST review', wedding: 'Wedding', condolence: 'Besnu', other: 'Note' };
  return {
    id: 'x', type, name: names[type] || type, eventOf: key.endsWith('_family') ? 'Son' : 'Self',
    eventDate: '1975-01-01', repeatsYearly: true, createdAt: '', updatedAt: '',
  };
}

function Editor({ k, label, value, onSave, readOnly }: { k: TemplateKey; label: string; value?: string; onSave: (v: string) => void; readOnly?: boolean }) {
  const [text, setText] = useState(value || DEFAULT_TEMPLATES[k]);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setText(value || DEFAULT_TEMPLATES[k]), [value, k]);
  const changed = text.trim() !== (value || DEFAULT_TEMPLATES[k]).trim();
  const custom = !!value && value.trim() !== DEFAULT_TEMPLATES[k];

  const insert = (tag: string) => {
    const el = ref.current;
    if (!el) return setText(text + tag);
    const s = el.selectionStart ?? text.length;
    const e = el.selectionEnd ?? text.length;
    const next = text.slice(0, s) + tag + text.slice(e);
    setText(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + tag.length, s + tag.length); });
  };

  return (
    <div className="card p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="font-semibold text-slate-800">{label}</p>
        {custom && !readOnly && (
          <button onClick={() => onSave('')} className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500"><RotateCcw size={13} /> Default</button>
        )}
      </div>
      <textarea ref={ref} readOnly={readOnly} className="input min-h-[92px] text-[15px] read-only:bg-slate-50" value={text} onChange={(e) => setText(e.target.value)} />
      <div className={`no-scrollbar mt-2 flex gap-1.5 overflow-x-auto ${readOnly ? 'hidden' : ''}`}>
        {PLACEHOLDERS.map((p) => (
          <button key={p.tag} onClick={() => insert(p.tag)} title={p.help} className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[12px] font-medium text-slate-600">{p.tag}</button>
        ))}
      </div>
      <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900">{renderWish(sampleEvent(k), SAMPLE_CONTACT, { [k]: text })}</p>
      {changed && !readOnly && <button onClick={() => onSave(text.trim() === DEFAULT_TEMPLATES[k] ? '' : text)} className="btn-primary mt-3 w-full">Save</button>}
    </div>
  );
}

export default function Messages() {
  const settings = useSettings();
  const { user } = useAuth();
  const readOnly = user?.role === 'assistant';
  const save = (k: TemplateKey, v: string) => {
    const templates = { ...settings.templates };
    if (v.trim()) templates[k] = v;
    else delete templates[k];
    void saveSettings({ ...settings, templates });
  };
  return (
    <div className="min-h-dvh pb-10">
      <PageHeader title="WhatsApp messages" />
      <div className="mx-auto max-w-2xl space-y-3 p-4">
        <p className="px-1 text-sm text-slate-500">
          These messages open in WhatsApp when you tap <b>Wish</b>. You can change the text before sending each time. Write in any language — Gujarati and Hindi work too.
        </p>
        {readOnly && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">Only {user?.bookOwnerName} can change these messages. You can still edit the text each time before sending.</p>}
        {TEMPLATE_INFO.map((t) => <Editor key={t.key} k={t.key} label={t.label} value={settings.templates[t.key]} onSave={(v) => save(t.key, v)} readOnly={readOnly} />)}
      </div>
    </div>
  );
}
