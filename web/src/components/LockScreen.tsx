import { useCallback, useEffect, useState } from 'react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { getLock, unlock, unlockWithBio, verifyPin } from '../lib/lock';
import { useAuth } from '../lib/auth';

/** Number pad used both to unlock and to set a PIN. */
export function PinPad({ value, onChange, onDone, length = 4, disabled }: { value: string; onChange: (v: string) => void; onDone: (v: string) => void; length?: number; disabled?: boolean }) {
  const press = (d: string) => {
    if (disabled || value.length >= length) return;
    const v = value + d;
    onChange(v);
    if (v.length === length) setTimeout(() => onDone(v), 80);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') onChange(value.slice(0, -1));
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });
  return (
    <div>
      <div className="flex justify-center gap-4">
        {Array.from({ length }, (_, i) => (
          <span key={i} className={`h-4 w-4 rounded-full transition ${i < value.length ? 'scale-110 bg-brand-600' : 'bg-slate-200'}`} />
        ))}
      </div>
      <div className="mx-auto mt-8 grid max-w-[280px] grid-cols-3 gap-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} className="h-16 rounded-full bg-white text-2xl font-semibold text-slate-800 shadow-sm ring-1 ring-slate-200 active:bg-brand-50">{d}</button>
        ))}
        <span />
        <button onClick={() => press('0')} className="h-16 rounded-full bg-white text-2xl font-semibold text-slate-800 shadow-sm ring-1 ring-slate-200 active:bg-brand-50">0</button>
        <button onClick={() => onChange(value.slice(0, -1))} aria-label="Delete" className="flex h-16 items-center justify-center rounded-full text-slate-500 active:bg-slate-100"><Delete size={24} /></button>
      </div>
    </div>
  );
}

export default function LockScreen() {
  const { logout, user } = useAuth();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [fails, setFails] = useState(0);
  const [waitUntil, setWaitUntil] = useState(0);
  const [, tick] = useState(0);
  const hasBio = !!getLock()?.bioId;

  const tryBio = useCallback(async () => {
    try {
      if (await unlockWithBio()) unlock();
    } catch { /* cancelled: use PIN */ }
  }, []);

  useEffect(() => { if (hasBio) void tryBio(); }, [hasBio, tryBio]);
  useEffect(() => {
    if (waitUntil <= Date.now()) return;
    const t = setInterval(() => tick((n) => n + 1), 500);
    return () => clearInterval(t);
  }, [waitUntil]);

  const waiting = waitUntil > Date.now();
  const check = async (v: string) => {
    if (await verifyPin(v)) return unlock();
    const n = fails + 1;
    setFails(n);
    setPin('');
    if (n % 5 === 0) {
      setWaitUntil(Date.now() + 30000 * (n / 5));
      setError(`Too many wrong tries. Wait ${30 * (n / 5)} seconds.`);
    } else setError('Wrong PIN. Try again.');
  };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-canvas px-6">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30"><Lock size={26} /></div>
      <h1 className="mt-4 text-xl font-bold text-slate-900">Enter PIN</h1>
      <p className="mt-1 text-sm text-slate-500">{user?.name ? `ContactBook · ${user.name}` : 'ContactBook'}</p>
      <div className="mt-8 w-full">
        <PinPad value={pin} onChange={(v) => { setPin(v); setError(''); }} onDone={check} disabled={waiting} />
      </div>
      <p className={`mt-6 h-5 text-sm ${error ? 'text-red-600' : 'text-transparent'}`}>
        {waiting ? `Wait ${Math.ceil((waitUntil - Date.now()) / 1000)}s` : error || '.'}
      </p>
      {hasBio && (
        <button onClick={tryBio} className="btn-soft mt-2"><Fingerprint size={20} /> Use fingerprint / Face ID</button>
      )}
      <button onClick={() => void logout()} className="mt-6 text-sm font-medium text-slate-500 underline">Forgot PIN? Log out</button>
    </div>
  );
}
