import { useEffect, useState } from 'react';
import { Fingerprint, Lock, LockOpen } from 'lucide-react';
import { bioAvailable, disableBio, enableBio, removeLock, setPin, setTimeoutSec, useLock, verifyPin } from '../lib/lock';
import { useAuth } from '../lib/auth';
import { PinPad } from '../components/LockScreen';
import { PageHeader, Sheet } from '../components/ui';

const TIMEOUTS = [
  { s: 0, label: 'Immediately' },
  { s: 60, label: 'After 1 minute' },
  { s: 300, label: 'After 5 minutes' },
  { s: 900, label: 'After 15 minutes' },
];

type Flow = null | 'set' | 'change' | 'off';

export default function Security() {
  const { user } = useAuth();
  const { config } = useLock();
  const [bioOk, setBioOk] = useState(false);
  const [flow, setFlow] = useState<Flow>(null);
  const [step, setStep] = useState<'old' | 'new' | 'confirm'>('new');
  const [pin, setPinVal] = useState('');
  const [first, setFirst] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => { void bioAvailable().then(setBioOk); }, []);

  const start = (f: Flow) => {
    setFlow(f);
    setStep(f === 'set' ? 'new' : 'old');
    setPinVal('');
    setFirst('');
    setError('');
  };

  const done = async (v: string) => {
    setPinVal('');
    if (step === 'old') {
      if (!(await verifyPin(v))) return setError('Wrong PIN.');
      setError('');
      if (flow === 'off') {
        removeLock();
        setFlow(null);
        setMsg('App lock is off.');
        return;
      }
      setStep('new');
      return;
    }
    if (step === 'new') {
      setFirst(v);
      setStep('confirm');
      setError('');
      return;
    }
    if (v !== first) {
      setStep('new');
      setFirst('');
      return setError("PINs didn't match. Try again.");
    }
    await setPin(v);
    setFlow(null);
    setMsg(flow === 'set' ? 'App lock is on.' : 'PIN changed.');
  };

  const title = step === 'old' ? 'Enter current PIN' : step === 'new' ? 'Choose a 4-digit PIN' : 'Enter the PIN again';

  return (
    <div className="min-h-dvh pb-10">
      <PageHeader title="App lock" />
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <div className="card p-4">
          <div className="flex items-center gap-3">
            <span className={`flex h-11 w-11 items-center justify-center rounded-full ${config ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500'}`}>
              {config ? <Lock size={22} /> : <LockOpen size={22} />}
            </span>
            <div className="flex-1">
              <p className="font-semibold text-slate-800">App lock is {config ? 'on' : 'off'}</p>
              <p className="text-[13px] text-slate-500">Ask for a PIN when ContactBook opens on this phone</p>
            </div>
          </div>
          {!config ? (
            <button onClick={() => start('set')} className="btn-primary mt-4 w-full">Turn on app lock</button>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button onClick={() => start('change')} className="btn-soft">Change PIN</button>
              <button onClick={() => start('off')} className="btn-ghost ring-1 ring-slate-200">Turn off</button>
            </div>
          )}
          {msg && <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{msg}</p>}
        </div>

        {config && (
          <>
            <div className="card p-4">
              <span className="label">Lock when I leave the app</span>
              <div className="grid grid-cols-2 gap-2">
                {TIMEOUTS.map((t) => (
                  <button key={t.s} onClick={() => setTimeoutSec(t.s)} className={`rounded-xl py-2.5 text-[13px] font-semibold ring-1 ${config.timeoutSec === t.s ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200'}`}>{t.label}</button>
                ))}
              </div>
            </div>
            {bioOk && (
              <div className="card flex items-center gap-3 p-4">
                <Fingerprint size={22} className="text-brand-600" />
                <div className="flex-1">
                  <p className="font-semibold text-slate-800">Fingerprint / Face ID</p>
                  <p className="text-[13px] text-slate-500">Unlock without typing the PIN</p>
                </div>
                <input type="checkbox" className="h-6 w-6 accent-brand-600" checked={!!config.bioId}
                  onChange={async (e) => {
                    setError('');
                    try {
                      if (e.target.checked) await enableBio(user?.name || 'ContactBook');
                      else disableBio();
                    } catch (err) {
                      setMsg('');
                      setError((err as Error).message || 'Could not set up fingerprint.');
                    }
                  }} />
              </div>
            )}
            {error && !flow && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          </>
        )}
        <p className="px-1 text-[12px] text-slate-500">The PIN is saved only on this phone. If you forget it, log out and log in again with your password.</p>
      </div>

      <Sheet open={!!flow} onClose={() => setFlow(null)} title={flow === 'off' ? 'Turn off app lock' : flow === 'change' ? 'Change PIN' : 'Set PIN'}>
        <div className="px-5 pt-5 pb-8">
          <p className="mb-6 text-center font-semibold text-slate-800">{title}</p>
          <PinPad key={step} value={pin} onChange={(v) => { setPinVal(v); setError(''); }} onDone={done} />
          <p className={`mt-5 h-5 text-center text-sm ${error ? 'text-red-600' : 'text-transparent'}`}>{error || '.'}</p>
        </div>
      </Sheet>
    </div>
  );
}
