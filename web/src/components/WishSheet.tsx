import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Copy, MessageCircle } from 'lucide-react';
import type { CEvent, Contact } from '../lib/db';
import { useSettings } from '../lib/settings';
import { renderWish } from '../lib/wish';
import { fmtPhone, waHref, whatsappPhone } from '../lib/phone';
import { markWished, touchContact } from '../lib/repo';
import { Sheet } from './ui';

/** Shows the wish message (editable) and opens WhatsApp. Sending marks the event as "wished". */
export function WishSheet({ event, contact, date, open, onClose }: { event: CEvent; contact?: Contact; date: Date; open: boolean; onClose: () => void }) {
  const settings = useSettings();
  const [text, setText] = useState('');
  const [num, setNum] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText(renderWish(event, contact, settings.templates, date));
    setNum(whatsappPhone(contact) || '');
    setCopied(false);
  }, [open, event, contact, date, settings.templates]);

  const send = () => {
    if (!num) return;
    window.open(waHref(num, text), '_blank', 'noopener');
    void markWished(event.id);
    if (contact) void touchContact(contact.id);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={`Wish ${contact?.name.split(' ')[0] || ''}`.trim()}>
      <div className="space-y-4 p-5">
        <textarea className="input min-h-[130px] text-[15px] leading-relaxed" value={text} onChange={(e) => setText(e.target.value)} />
        {contact && contact.phones.length > 1 && (
          <div className="flex flex-wrap gap-2">
            {contact.phones.map((p) => (
              <button key={p.number} onClick={() => setNum(p.number)} className={num === p.number ? 'chip-on' : 'chip-off'}>{fmtPhone(p.number)}</button>
            ))}
          </div>
        )}
        <button onClick={send} disabled={!num} className="btn w-full bg-emerald-600 py-3 text-white hover:bg-emerald-700">
          <MessageCircle size={20} /> Send on WhatsApp
        </button>
        <div className="flex items-center justify-between">
          <button onClick={async () => { await navigator.clipboard?.writeText(text); setCopied(true); }} className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600">
            <Copy size={16} /> {copied ? 'Copied' : 'Copy text'}
          </button>
          <Link to="/settings/messages" onClick={onClose} className="text-sm font-semibold text-brand-700">Edit default messages</Link>
        </div>
        {!num && <p className="text-sm text-amber-700">No mobile number saved for this contact.</p>}
      </div>
    </Sheet>
  );
}
