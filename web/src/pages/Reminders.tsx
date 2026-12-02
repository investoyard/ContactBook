import { useEffect, useState } from 'react';
import { BellOff, BellRing, Send } from 'lucide-react';
import { disablePush, enablePush, isPushOn, pushSupport, testPush } from '../lib/push';
import { saveSettings, useSettings } from '../lib/settings';
import { PageHeader } from '../components/ui';
import { useAuth } from '../lib/auth';

const DAY_OPTIONS = [
  { n: 0, label: 'On the day' },
  { n: 1, label: '1 day before' },
  { n: 3, label: '3 days before' },
  { n: 7, label: '1 week before' },
  { n: 15, label: '15 days before' },
];

export default function Reminders() {
  const settings = useSettings();
  const { user } = useAuth();
  const readOnly = user?.role === 'assistant';
  const r = settings.reminders;
  const support = pushSupport();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => { void isPushOn().then(setOn); }, []);

  const toggleDevice = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (on) { await disablePush(); setOn(false); }
      else { await enablePush(); setOn(true); setMsg({ ok: true, text: 'Reminders are on for this device.' }); }
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const setR = (patch: Partial<typeof r>) => void saveSettings({ ...settings, reminders: { ...r, ...patch } });
  const toggleDay = (n: number) => {
    const days = r.daysBefore.includes(n) ? r.daysBefore.filter((d) => d !== n) : [...r.daysBefore, n].sort((a, b) => a - b);
    setR({ daysBefore: days });
  };

  return (
    <div className="min-h-dvh pb-10">
      <PageHeader title="Reminders" />
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <div className="card p-4">
          <div className="flex items-center gap-3">
            <span className={`flex h-11 w-11 items-center justify-center rounded-full ${on ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
              {on ? <BellRing size={22} /> : <BellOff size={22} />}
            </span>
            <div className="flex-1">
              <p className="font-semibold text-slate-800">Notifications on this phone</p>
              <p className="text-[13px] text-slate-500">{on ? 'On' : 'Off'} — turn on separately on each device</p>
            </div>
          </div>
          {support === 'ok' && (
            <button onClick={toggleDevice} disabled={busy || on === null} className={`${on ? 'btn-ghost ring-1 ring-slate-200' : 'btn-primary'} mt-4 w-full`}>
              {busy ? 'Please wait…' : on ? 'Turn off on this phone' : 'Turn on reminders'}
            </button>
          )}
          {support === 'ok' && !on && Notification.permission === 'denied' && (
            <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Notifications are blocked for this site. Allow them in the phone's settings (Chrome: ⋮ → Settings → Site settings → Notifications), then try again.</p>
          )}
          {support === 'ios-install' && (
            <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">On iPhone, first install the app: Safari → Share → <b>Add to Home Screen</b>. Then open it from the home screen and come back here.</p>
          )}
          {support === 'insecure' && (
            <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Reminders need the secure (https) site. Open ContactBook from its https:// address.</p>
          )}
          {support === 'unsupported' && <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">This browser can't show reminders. Use Chrome on Android or Safari on iPhone.</p>}
          {on && (
            <button onClick={async () => { try { await testPush(); setMsg({ ok: true, text: 'Test sent — check your notifications.' }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } }}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700"><Send size={15} /> Send a test notification</button>
          )}
          {msg && <p className={`mt-3 rounded-xl px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{msg.text}</p>}
        </div>

        <fieldset disabled={readOnly} className="card space-y-4 p-4 disabled:opacity-60">
          {readOnly && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">Reminder time and days are set by {user?.bookOwnerName}.</p>}
          <label className="flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold text-slate-800">Daily reminders</span>
              <span className="block text-[13px] text-slate-500">For all your devices</span>
            </span>
            <input type="checkbox" className="h-6 w-6 accent-brand-600" checked={r.enabled} onChange={(e) => setR({ enabled: e.target.checked })} />
          </label>
          <label className="block">
            <span className="label">Send at</span>
            <input type="time" className="input" value={r.time} onChange={(e) => e.target.value && setR({ time: e.target.value })} />
          </label>
          <div>
            <span className="label">Remind me</span>
            <div className="flex flex-wrap gap-2">
              {DAY_OPTIONS.map((d) => (
                <button key={d.n} onClick={() => toggleDay(d.n)} className={r.daysBefore.includes(d.n) ? 'chip-on' : 'chip-off'}>{d.label}</button>
              ))}
            </div>
          </div>
          <p className="text-[12px] text-slate-500">Example: a birthday on Friday sends “In 7 days” the Friday before, “Tomorrow” on Thursday and “Today” on Friday at {r.time}.</p>
        </fieldset>
      </div>
    </div>
  );
}
