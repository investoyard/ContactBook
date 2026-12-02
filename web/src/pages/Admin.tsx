// Admin screen: https://contacts.finwave.co/admin — own password (ADMIN_PASSWORD in api/.env), separate from user logins.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Ban, Check, Copy, KeyRound, LogOut, RefreshCw, Search, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { fmtDate } from '../lib/dates';
import { fmtPhone } from '../lib/phone';
import { Avatar, Field, Sheet } from '../components/ui';

interface Person {
  id: string; name: string; mobile: string; role: 'owner' | 'assistant';
  createdAt: string; lastSeenAt: string | null; disabledAt: string | null;
  hasRecoveryKey: boolean; mustChangePassword: boolean;
}
interface Owner extends Person {
  devices: number;
  counts: { contacts: number; events: number; gifts: number; photos: number };
  members: Person[];
}
interface Stats {
  owners: number; assistants: number; disabled: number; contacts: number; events: number; gifts: number; photos: number;
  devices: number; new7: number; new30: number; active7: number; storageBytes: number;
}

function ago(iso: string | null) {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 15) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} day${d > 1 ? 's' : ''} ago` : fmtDate(iso.slice(0, 10));
}
const mb = (b: number) => (b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

function AdminLogin({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/admin/login', { body: { password: pw } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-slate-100 to-canvas px-5">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-lg"><ShieldCheck size={30} /></div>
      <h1 className="mt-4 text-2xl font-bold text-slate-900">ContactBook Admin</h1>
      <form onSubmit={submit} className="card mt-8 w-full max-w-sm space-y-4 p-6">
        <Field label="Admin password">
          <input className="input" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} required />
        </Field>
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="btn w-full bg-slate-900 py-3 text-white hover:bg-slate-800">{busy ? 'Please wait…' : 'Log in'}</button>
      </form>
      <a href="/" className="mt-6 text-sm text-slate-500 underline">Back to ContactBook</a>
    </div>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: 'red' | 'amber' | 'green' | 'slate' | 'sky' }) {
  const cls = { red: 'bg-red-50 text-red-700', amber: 'bg-amber-50 text-amber-800', green: 'bg-emerald-50 text-emerald-700', slate: 'bg-slate-100 text-slate-600', sky: 'bg-sky-50 text-sky-700' }[tone];
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{children}</span>;
}

type Action = { kind: 'reset' | 'disable' | 'enable' | 'delete'; person: Person; ownerName?: string };

function PersonActions({ p, onAction }: { p: Person; onAction: (a: Action) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      <button onClick={() => onAction({ kind: 'reset', person: p })} className="btn-soft px-3 py-1.5 text-[13px]"><KeyRound size={15} /> Reset password</button>
      {p.disabledAt ? (
        <button onClick={() => onAction({ kind: 'enable', person: p })} className="btn-soft px-3 py-1.5 text-[13px]"><UserCheck size={15} /> Enable</button>
      ) : (
        <button onClick={() => onAction({ kind: 'disable', person: p })} className="btn-ghost px-3 py-1.5 text-[13px] ring-1 ring-slate-200"><Ban size={15} /> Disable</button>
      )}
      <button onClick={() => onAction({ kind: 'delete', person: p })} className="btn-danger px-3 py-1.5 text-[13px]"><Trash2 size={15} /> Delete</button>
    </div>
  );
}

function ActionSheet({ action, onClose, onDone }: { action: Action | null; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [temp, setTemp] = useState('');
  const [confirm, setConfirm] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => { setError(''); setTemp(''); setConfirm(''); setCopied(false); }, [action]);
  if (!action) return null;
  const p = action.person;
  const owner = p.role === 'owner';

  const run = async () => {
    setBusy(true);
    setError('');
    try {
      if (action.kind === 'reset') {
        const r = await api<{ tempPassword: string }>(`/admin/users/${p.id}/reset-password`, { method: 'POST' });
        setTemp(r.tempPassword);
      } else if (action.kind === 'delete') {
        await api(`/admin/users/${p.id}/delete`, { body: { confirmMobile: confirm } });
        onClose();
      } else {
        await api(`/admin/users/${p.id}/${action.kind}`, { method: 'POST' });
        onClose();
      }
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const titles = { reset: 'Reset password', disable: 'Disable account', enable: 'Enable account', delete: 'Delete account' };
  return (
    <Sheet open onClose={onClose} title={`${titles[action.kind]} – ${p.name}`}>
      <div className="space-y-4 p-5">
        {action.kind === 'reset' && !temp && (
          <p className="text-[15px] text-slate-600">Gives <b>{p.name}</b> ({fmtPhone(p.mobile)}) a temporary password. All their devices are logged out, and after logging in they must choose a new password. Only do this after confirming it's really them (e.g. call this number).</p>
        )}
        {temp && (
          <>
            <p className="text-[15px] text-slate-600">Tell {p.name} this temporary password privately:</p>
            <p className="rounded-xl bg-slate-50 py-4 text-center font-mono text-2xl font-bold tracking-wider text-slate-900 select-all">{temp}</p>
            <button onClick={async () => { await navigator.clipboard?.writeText(temp).catch(() => {}); setCopied(true); }} className="btn-soft w-full">{copied ? <Check size={18} /> : <Copy size={18} />} {copied ? 'Copied' : 'Copy'}</button>
            <button onClick={onClose} className="btn-primary w-full">Done</button>
          </>
        )}
        {action.kind === 'disable' && (
          <p className="text-[15px] text-slate-600"><b>{p.name}</b> will be logged out and can't log in until you enable the account again.{owner ? ' Their assistants are blocked too. No data is deleted.' : ' No data is deleted.'}</p>
        )}
        {action.kind === 'enable' && <p className="text-[15px] text-slate-600"><b>{p.name}</b> will be able to log in again.</p>}
        {action.kind === 'delete' && (
          <>
            <p className="rounded-xl bg-red-50 p-3 text-[14px] text-red-800">
              {owner
                ? <>Permanently deletes <b>{p.name}</b>'s account and <b>all their data</b> — contacts, events, gifts, photos, settings and their team's logins. This cannot be undone.</>
                : <>Removes the assistant login of <b>{p.name}</b>. The owner's data is not affected.</>}
            </p>
            <Field label={`Type ${p.mobile} to confirm`}>
              <input className="input" inputMode="numeric" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={p.mobile} />
            </Field>
          </>
        )}
        {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        {!temp && (
          <div className="grid grid-cols-2 gap-3">
            <button onClick={onClose} className="btn-ghost ring-1 ring-slate-200">Cancel</button>
            <button
              onClick={run}
              disabled={busy || (action.kind === 'delete' && confirm.replace(/\D/g, '').slice(-10) !== p.mobile)}
              className={`btn text-white ${action.kind === 'delete' || action.kind === 'disable' ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-900 hover:bg-slate-800'}`}
            >
              {busy ? 'Please wait…' : titles[action.kind].split(' ')[0]}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}

export default function Admin() {
  const [state, setState] = useState<'loading' | 'off' | 'login' | 'in'>('loading');
  const [stats, setStats] = useState<Stats | null>(null);
  const [users, setUsers] = useState<Owner[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<Action | null>(null);

  useEffect(() => {
    document.title = 'ContactBook Admin';
    api('/admin/me')
      .then(() => setState('in'))
      .catch((err) => setState(err instanceof ApiError && err.status === 404 ? 'off' : 'login'));
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [s, u] = await Promise.all([api<Stats>('/admin/stats'), api<{ users: Owner[] }>('/admin/users')]);
      setStats(s);
      setUsers(u.users);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setState('login');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { if (state === 'in') void load(); }, [state, load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    const d = s.replace(/\D/g, '');
    if (!s) return users;
    return users.filter((u) => [u, ...u.members].some((p) => p.name.toLowerCase().includes(s) || (d.length >= 3 && p.mobile.includes(d))));
  }, [users, q]);

  if (state === 'loading') return <div className="flex min-h-dvh items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-[3px] border-slate-200 border-t-slate-800" /></div>;
  if (state === 'off') return <div className="flex min-h-dvh items-center justify-center p-6 text-center text-slate-600">The admin screen is switched off. Set <code className="mx-1 rounded bg-slate-100 px-1">ADMIN_PASSWORD</code> (12+ characters) in api/.env and publish.</div>;
  if (state === 'login') return <AdminLogin onDone={() => setState('in')} />;

  const tiles = stats ? [
    { n: stats.owners, l: 'Owners (Sirs)' }, { n: stats.assistants, l: 'Assistants' }, { n: stats.active7, l: 'Active last 7 days' },
    { n: `${stats.new7} / ${stats.new30}`, l: 'New owners 7 / 30 days' }, { n: stats.contacts, l: 'Contacts' }, { n: stats.events, l: 'Events' },
    { n: stats.gifts, l: 'Gift entries' }, { n: stats.photos, l: `Photos (${mb(stats.storageBytes)})` }, { n: stats.devices, l: 'Reminder devices' },
  ] : [];

  return (
    <div className="min-h-dvh bg-canvas pb-12">
      <header className="pt-safe sticky top-0 z-20 border-b border-slate-200 bg-slate-900 text-white">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-2 px-4">
          <ShieldCheck size={20} />
          <h1 className="flex-1 text-[17px] font-semibold">ContactBook Admin</h1>
          <button onClick={() => void load()} aria-label="Refresh" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10"><RefreshCw size={18} className={busy ? 'animate-spin' : ''} /></button>
          <button onClick={async () => { await api('/admin/logout', { method: 'POST' }).catch(() => {}); setState('login'); }} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm hover:bg-white/10"><LogOut size={16} /> Log out</button>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4">
        <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-5">
          {tiles.map((t) => (
            <div key={t.l} className="card px-3 py-3">
              <p className="text-xl font-bold text-slate-900">{t.n}</p>
              <p className="text-[12px] leading-tight text-slate-500">{t.l}</p>
            </div>
          ))}
          {stats && stats.disabled > 0 && <div className="card px-3 py-3 ring-red-200"><p className="text-xl font-bold text-red-700">{stats.disabled}</p><p className="text-[12px] text-slate-500">Disabled</p></div>}
        </div>

        <div className="relative mt-5">
          <Search size={18} className="absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
          <input className="input pl-10" placeholder="Search name or mobile" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
        </div>
        <p className="mt-3 px-1 text-[13px] text-slate-500">{shown.length} owner{shown.length === 1 ? '' : 's'}{q ? ' found' : ', newest first'}</p>

        <div className="mt-2 space-y-3">
          {shown.map((u) => (
            <div key={u.id} className={`card p-4 ${u.disabledAt ? 'ring-red-200' : ''}`}>
              <div className="flex items-start gap-3">
                <Avatar name={u.name} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="font-semibold text-slate-900">{u.name}</p>
                    {u.disabledAt && <Badge tone="red">Disabled</Badge>}
                    {!u.hasRecoveryKey && <Badge tone="amber">No recovery key</Badge>}
                    {u.mustChangePassword && <Badge tone="sky">Temp password</Badge>}
                  </div>
                  <p className="text-[13px] text-slate-500">{fmtPhone(u.mobile)} · joined {fmtDate(u.createdAt.slice(0, 10))} · active {ago(u.lastSeenAt)}</p>
                  <p className="mt-1 text-[13px] text-slate-600">
                    {u.counts.contacts} contacts · {u.counts.events} events · {u.counts.gifts} gifts · {u.counts.photos} photos · {u.devices} reminder device{u.devices === 1 ? '' : 's'}
                  </p>
                </div>
              </div>
              <div className="mt-3"><PersonActions p={u} onAction={setAction} /></div>

              {u.members.length > 0 && (
                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                  <p className="text-[12px] font-semibold text-slate-500 uppercase">Team ({u.members.length})</p>
                  {u.members.map((m) => (
                    <div key={m.id} className="rounded-xl bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-medium text-slate-800">{m.name}</p>
                        <Badge tone="slate">Assistant</Badge>
                        {m.disabledAt && <Badge tone="red">Disabled</Badge>}
                        {m.mustChangePassword && <Badge tone="sky">Temp password</Badge>}
                      </div>
                      <p className="mb-2 text-[12px] text-slate-500">{fmtPhone(m.mobile)} · active {ago(m.lastSeenAt)}</p>
                      <PersonActions p={m} onAction={setAction} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {!busy && shown.length === 0 && <p className="card px-4 py-8 text-center text-slate-500">{q ? 'No accounts match.' : 'No accounts yet.'}</p>}
        </div>
        <p className="mt-6 text-center text-[12px] text-slate-400">Admin actions are recorded in the server log. Session lasts {8} hours.</p>
      </div>

      <ActionSheet action={action} onClose={() => setAction(null)} onDone={() => void load()} />
    </div>
  );
}
