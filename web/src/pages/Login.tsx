import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../lib/auth';

export default function Login() {
  const { login, setup, needsSetup } = useAuth();
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (needsSetup) await setup(name, mobile, password);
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
      <p className="mt-1 text-[15px] text-slate-500">{needsSetup ? 'Create your account to get started' : 'Relations, events & reminders'}</p>

      <form onSubmit={submit} className="card mt-8 w-full max-w-sm space-y-4 p-6">
        {needsSetup && (
          <label className="block">
            <span className="label">Your name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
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
          <span className="label">Password</span>
          <div className="relative">
            <input
              className="input pr-11"
              type={show ? 'text' : 'password'}
              autoComplete={needsSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={needsSetup ? 6 : undefined}
              required
            />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-slate-400">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
        </label>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button className="btn-primary w-full py-3" disabled={busy}>
          {busy ? 'Please wait…' : needsSetup ? 'Create account' : 'Log in'}
        </button>
      </form>
    </div>
  );
}
