import { useState, type FormEvent } from 'react';
import { Check, Copy, Download, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Field, Sheet } from './ui';

/** Full-screen "save your recovery key" step. Shown once after sign-up, after recovering, or after making a new key. */
export function RecoveryKeyScreen() {
  const { pendingKey, clearPendingKey, user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!pendingKey) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pendingKey);
      setCopied(true);
    } catch { /* clipboard blocked: the key is still on screen */ }
  };
  const download = () => {
    const text = `ContactBook recovery key\n\nAccount: ${user?.name || ''} (${user?.mobile || ''})\nRecovery key: ${pendingKey}\n\nUse it on the login page → "Forgot password?" if you forget your password.\nKeep it private. Each key works once; you get a new one after using it.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ContactBook-recovery-key.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-y-auto bg-canvas px-5 py-10">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30"><ShieldCheck size={28} /></div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">Save your recovery key</h1>
      <p className="mt-1 max-w-sm text-center text-[15px] text-slate-500">If you ever forget your password, this key lets you set a new one yourself. It's shown only now.</p>

      <div className="card mt-6 w-full max-w-sm p-5">
        <p className="rounded-xl bg-slate-50 py-4 text-center font-mono text-2xl font-bold tracking-wider text-slate-900 select-all">{pendingKey}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={copy} className="btn-soft py-2.5">{copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Copied' : 'Copy'}</button>
          <button onClick={download} className="btn-soft py-2.5"><Download size={18} /> Save file</button>
        </div>
        <p className="mt-3 text-[13px] text-slate-500">Tip: take a screenshot, or write it in your diary. Don't share it with anyone.</p>
        <label className="mt-4 flex items-start gap-3 rounded-xl bg-amber-50 px-3 py-3 text-[14px] text-amber-900">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-brand-600" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          I have saved my recovery key somewhere safe
        </label>
        <button disabled={!saved} onClick={clearPendingKey} className="btn-primary mt-4 w-full py-3">Continue</button>
      </div>
    </div>
  );
}

/** Login page: mobile + recovery key + new password. */
export function ForgotPasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { recover } = useAuth();
  const [mobile, setMobile] = useState('');
  const [key, setKey] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await recover(mobile, key, pw);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Forgot password">
      <form onSubmit={submit} className="space-y-4 p-5">
        <p className="text-sm text-slate-500">Enter the recovery key you saved when you created your account (or later in More → Password recovery).</p>
        <Field label="Mobile number">
          <input className="input" inputMode="numeric" autoComplete="username" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile" required />
        </Field>
        <Field label="Recovery key">
          <input className="input font-mono uppercase tracking-wider" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="XXXX-XXXX-XXXX" required />
        </Field>
        <Field label="New password">
          <input className="input" type="password" autoComplete="new-password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" required />
        </Field>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="btn-primary w-full py-3"><KeyRound size={18} /> {busy ? 'Please wait…' : 'Set new password'}</button>
        <div className="space-y-1 text-[13px] text-slate-500">
          <p><b>Lost your recovery key too?</b> Contact your ContactBook administrator — they can give you a temporary password.</p>
          <p><b>Assistant?</b> Ask your account owner to reset it from More → Team.</p>
        </div>
      </form>
    </Sheet>
  );
}

/** More screen: make a new recovery key (needs the current password). */
export function NewRecoveryKeySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { createRecoveryKey, user } = useAuth();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = () => { setPw(''); setError(''); onClose(); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createRecoveryKey(pw);
      close();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={close} title={user?.hasRecoveryKey ? 'New recovery key' : 'Set up password recovery'}>
      <form onSubmit={submit} className="space-y-4 p-5">
        <p className="text-sm text-slate-500">
          {user?.hasRecoveryKey
            ? 'This makes a new recovery key. Your old key will stop working.'
            : 'A recovery key lets you reset your password yourself if you ever forget it.'}
        </p>
        <Field label="Your current password">
          <input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
        </Field>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="btn-primary w-full py-3">{busy ? 'Please wait…' : 'Show my recovery key'}</button>
      </form>
    </Sheet>
  );
}

/** After an admin reset: the user must replace the temporary password before using the app. */
export function ForceChangePassword() {
  const { changePassword, lastPassword, logout, user } = useAuth();
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const known = lastPassword();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError("The two passwords don't match.");
    setBusy(true);
    setError('');
    try {
      await changePassword(known || current, pw);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-5 py-10">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30"><KeyRound size={26} /></div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">Choose a new password</h1>
      <p className="mt-1 max-w-sm text-center text-[15px] text-slate-500">{user?.name ? `${user.name}, you` : 'You'} logged in with a temporary password. Please set your own password to continue.</p>
      <form onSubmit={submit} className="card mt-6 w-full max-w-sm space-y-4 p-6">
        {!known && (
          <Field label="Temporary password">
            <input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
          </Field>
        )}
        <Field label="New password">
          <input className="input" type="password" autoComplete="new-password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="At least 6 characters" required />
        </Field>
        <Field label="New password again">
          <input className="input" type="password" autoComplete="new-password" minLength={6} value={pw2} onChange={(e) => setPw2(e.target.value)} required />
        </Field>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="btn-primary w-full py-3">{busy ? 'Please wait…' : 'Save and continue'}</button>
      </form>
      <button onClick={() => void logout()} className="mt-6 text-sm font-medium text-slate-500 underline">Log out</button>
    </div>
  );
}
