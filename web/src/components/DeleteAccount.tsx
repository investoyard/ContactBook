import { useState, type FormEvent } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Field, Sheet } from './ui';

/**
 * Permanently deletes an account. Used from More (logged in: mobile is filled in) and from the login page.
 * Asks for the password and the word DELETE before anything is removed.
 */
export function DeleteAccountSheet({ open, onClose, onDeleted }: { open: boolean; onClose: () => void; onDeleted?: () => void }) {
  const { user, deleteAccount } = useAuth();
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const assistant = user?.role === 'assistant';
  const ready = confirm.trim().toUpperCase() === 'DELETE' && password.length > 0 && (user || mobile.trim().length >= 10);

  const close = () => {
    setPassword('');
    setConfirm('');
    setError('');
    onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      await deleteAccount(user?.mobile || mobile, password, confirm);
      close();
      onDeleted?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={close} title="Delete account">
      <form onSubmit={submit} className="space-y-4 p-5">
        <div className="flex gap-3 rounded-xl bg-red-50 p-3.5 text-[14px] text-red-800">
          <AlertTriangle size={20} className="mt-0.5 shrink-0" />
          {assistant ? (
            <p>This removes <b>your login</b> only. {user?.bookOwnerName}'s contacts and events are not affected. This cannot be undone.</p>
          ) : (
            <p>
              This <b>permanently deletes</b> your account and <b>all your data</b>: every contact, event, gift entry, card and invitation photo,
              message template and reminder{user ? ', and the logins of your team members' : ' (and your team members\' logins)'}.
              It cannot be undone. Export to Excel first if you want a copy.
            </p>
          )}
        </div>
        {!user && (
          <Field label="Mobile number">
            <input className="input" inputMode="numeric" autoComplete="username" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile" required />
          </Field>
        )}
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        <Field label="Type DELETE to confirm">
          <input className="input uppercase" autoCapitalize="characters" autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" />
        </Field>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button disabled={!ready || busy} className="btn w-full bg-red-600 py-3 text-white hover:bg-red-700">
          {busy ? 'Deleting…' : assistant ? 'Delete my login' : 'Delete account and all data'}
        </button>
        <button type="button" onClick={close} className="btn-ghost w-full">Cancel</button>
      </form>
    </Sheet>
  );
}
