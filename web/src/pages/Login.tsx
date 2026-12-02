import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { DeleteAccountSheet } from '../components/DeleteAccount';
import { ForgotPasswordSheet } from '../components/Recovery';

type Mode = 'login' | 'register';

export default function Login() {
  const { login, setup, needsSetup } = useAuth();
  const [mode, setMode] = useState<Mode>(needsSetup ? 'register' : 'login');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const registering = mode === 'register';
  const [deleting, setDeleting] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [notice, setNotice] = useState(() => sessionStorage.getItem('cb_notice') || '');
  useEffect(() => { sessionStorage.removeItem('cb_notice'); }, []);

  useEffect(() => { if (needsSetup) setMode('register'); }, [needsSetup]);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (registering) await setup(name, mobile, password);
      else await login(mobile, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-canvas px-5 py-10">
      <img src="/icon-192.png" alt="" className="h-20 w-20 rounded-[22px] shadow-lg shadow-brand-600/20" />
      <h1 className="mt-5 text-2xl font-bold text-slate-900">ContactBook</h1>
      <p className="mt-1 text-[15px] text-slate-500">{registering ? 'Create your own private ContactBook' : 'Relations, events & reminders'}</p>

      {notice && <p className="mt-6 w-full max-w-sm rounded-xl bg-emerald-50 px-4 py-3 text-center text-sm text-emerald-800">{notice}</p>}
      <div className="card mt-8 w-full max-w-sm p-6">
        <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          {(['login', 'register'] as Mode[]).map((m) => (
            <button key={m} type="button" onClick={() => switchMode(m)}
              className={`rounded-lg py-2 text-sm font-semibold transition ${mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>
              {m === 'login' ? 'Log in' : 'Create account'}
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="space-y-4">
          {registering && (
            <label className="block">
              <span className="label">Your name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoCapitalize="words" required />
            </label>
          )}
          <label className="block">
            <span className="label">Mobile number</span>
            <input
              className="input"
              inputMode="numeric"
              autoComplete="username"
              placeholder="10-digit mobile"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              required
            />
          </label>
          <label className="block">
            <span className="label">{registering ? 'Choose a password' : 'Password'}</span>
            <div className="relative">
              <input
                className="input pr-11"
                type={show ? 'text' : 'password'}
                autoComplete={registering ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={registering ? 6 : undefined}
                placeholder={registering ? 'At least 6 characters' : undefined}
                required
              />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
          {!registering && (
            <div className="-mt-2 text-right">
              <button type="button" onClick={() => setForgot(true)} className="text-[13px] font-semibold text-brand-700">Forgot password?</button>
            </div>
          )}
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full py-3" disabled={busy}>
            {busy ? 'Please wait…' : registering ? 'Create account' : 'Log in'}
          </button>
        </form>

        {registering && (
          <p className="mt-4 text-center text-[12px] text-slate-500">Your contacts and events are private to your account. Assistants are added later from More → Team.</p>
        )}
      </div>
      <button onClick={() => setDeleting(true)} className="mt-6 text-[13px] font-medium text-slate-500 underline">Delete my account</button>
      <ForgotPasswordSheet open={forgot} onClose={() => setForgot(false)} />
      <DeleteAccountSheet open={deleting} onClose={() => setDeleting(false)} onDeleted={() => setNotice('Your account and all its data have been deleted.')} />
    </div>
  );
}
