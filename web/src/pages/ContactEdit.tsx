import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useContact } from '../lib/hooks';
import { saveContact } from '../lib/repo';
import { ContactFormFields, cleanDraft, draftFrom, emptyContact, type ContactDraft } from '../components/ContactForm';
import { PageHeader } from '../components/ui';

export default function ContactEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const existing = useContact(id);
  const [draft, setDraft] = useState<ContactDraft | null>(id ? null : emptyContact());
  const [error, setError] = useState('');

  useEffect(() => {
    if (id && existing && !draft) setDraft(draftFrom(existing));
  }, [id, existing, draft]);

  const save = async () => {
    if (!draft) return;
    const d = cleanDraft(draft);
    if (!d.name) return setError('Please enter a name.');
    const newId = await saveContact(d);
    nav(`/contacts/${newId}`, { replace: true });
  };

  if (id && existing === null) return <><PageHeader title="Contact" /><p className="p-8 text-center text-slate-500">Contact not found.</p></>;

  return (
    <div className="min-h-dvh pb-28">
      <PageHeader title={id ? 'Edit contact' : 'New contact'} right={<button onClick={save} className="btn-primary mr-1 px-4 py-2">Save</button>} />
      <div className="mx-auto max-w-2xl p-4">
        {draft && (
          <div className="card p-4">
            <ContactFormFields value={draft} onChange={(v) => { setDraft(v); setError(''); }} />
          </div>
        )}
        {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button onClick={save} className="btn-primary mt-4 w-full py-3">Save contact</button>
      </div>
    </div>
  );
}
