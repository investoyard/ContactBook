import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Attachment } from '../lib/db';
import { useAttachmentUrl, useEventAttachments } from '../lib/hooks';
import { deleteAttachment } from '../lib/repo';
import { Section, Sheet } from './ui';

function Thumb({ a, onOpen }: { a: Attachment; onOpen: () => void }) {
  const url = useAttachmentUrl(a);
  return (
    <button onClick={onOpen} className="aspect-[0.75] overflow-hidden rounded-xl bg-slate-100 ring-1 ring-slate-200">
      {url && <img src={url} alt="Invitation" className="h-full w-full object-cover" />}
    </button>
  );
}

function Viewer({ a, onClose }: { a: Attachment; onClose: () => void }) {
  const url = useAttachmentUrl(a);
  return (
    <Sheet open onClose={onClose} title="Invitation">
      <div className="p-4">
        {url && <img src={url} alt="" className="w-full rounded-xl ring-1 ring-slate-200" />}
        <button onClick={async () => { await deleteAttachment(a.id); onClose(); }} className="btn-danger mt-4 w-full"><Trash2 size={18} /> Delete photo</button>
      </div>
    </Sheet>
  );
}

/** Invitation card photos saved with an event. */
export function EventPhotos({ eventId }: { eventId: string }) {
  const atts = useEventAttachments(eventId);
  const [open, setOpen] = useState<Attachment | null>(null);
  if (!atts?.length) return null;
  return (
    <Section title="Invitation">
      <div className="grid grid-cols-3 gap-3">{atts.map((a) => <Thumb key={a.id} a={a} onOpen={() => setOpen(a)} />)}</div>
      {open && <Viewer a={open} onClose={() => setOpen(null)} />}
    </Section>
  );
}
