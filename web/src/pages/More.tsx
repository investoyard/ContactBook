import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Bell, BarChart3, ChevronRight, Users, Cloud, CloudOff, Download, FileSpreadsheet, KeyRound, Lock, LogOut, MessageCircle, RefreshCw, ShieldCheck, UserX } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { useSyncStatus } from '../lib/hooks';
import { syncNow } from '../lib/sync';
import { api } from '../lib/api';
import { Avatar, Confirm, Field, Sheet } from '../components/ui';
import { DeleteAccountSheet } from '../components/DeleteAccount';
import { NewRecoveryKeySheet } from '../components/Recovery';
import { fmtDate } from '../lib/dates';
import { fmtPhone } from '../lib/phone';

interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

export default function More() {
  const { user, logout } = useAuth();
  const sync = useSyncStatus();
  const [installEvt, setInstallEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pwOpen, setPwOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [keyOpen, setKeyOpen] = useState(false);
  const standalone = window.matchMedia('(display-mode: standalone)').matches;

  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setInstallEvt(e as BeforeInstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  const last = sync.lastSync ? new Date(sync.lastSync).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : null;

  return (
    <div className="mx-auto max-w-2xl px-4">
      <h1 className="pt-safe pt-5 text-2xl font-bold text-slate-900">More</h1>

      <div className="card mt-4 flex items-center gap-3 p-4">
        <Avatar name={user?.name || '?'} size={52} />
        <div>
          <p className="font-semibold text-slate-900">{user?.name}</p>
          <p className="text-sm text-slate-500">{user && fmtPhone(user.mobile)}</p>
          {user?.role === 'assistant' && <p className="mt-0.5 text-[12px] font-medium text-sky-700">Assistant in {user.bookOwnerName}'s ContactBook</p>}
        </div>
      </div>

      <div className="card mt-4 divide-y divide-slate-100 overflow-hidden">
        {[
          { to: '/reports', icon: <BarChart3 size={20} className="text-brand-600" />, label: 'Reports', sub: 'Follow-ups, events by month, gifts' },
          { to: '/settings/reminders', icon: <Bell size={20} className="text-brand-600" />, label: 'Reminders', sub: 'Notifications before events' },
          { to: '/settings/messages', icon: <MessageCircle size={20} className="text-emerald-600" />, label: 'WhatsApp messages', sub: 'Birthday, anniversary… wishes' },
          { to: '/settings/export', icon: <FileSpreadsheet size={20} className="text-emerald-700" />, label: 'Export to Excel', sub: 'Contacts, events, gifts' },
          { to: '/settings/lock', icon: <Lock size={20} className="text-slate-600" />, label: 'App lock', sub: 'PIN / fingerprint' },
          { to: '/settings/team', icon: <Users size={20} className="text-sky-600" />, label: 'Team', sub: user?.role === 'assistant' ? `${user.bookOwnerName}'s team` : 'Logins for your assistant / staff' },
        ].map((r) => (
          <Link key={r.to} to={r.to} className="flex items-center gap-3 px-4 py-3.5 hover:bg-slate-50">
            {r.icon}
            <div className="flex-1"><p className="font-medium text-slate-800">{r.label}</p><p className="text-[12px] text-slate-500">{r.sub}</p></div>
            <ChevronRight size={18} className="text-slate-300" />
          </Link>
        ))}
      </div>

      <div className="card mt-4 divide-y divide-slate-100 overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3.5">
          {sync.state === 'offline' ? <CloudOff size={20} className="text-amber-500" /> : <Cloud size={20} className="text-emerald-500" />}
          <div className="flex-1">
            <p className="font-medium text-slate-800">
              {sync.state === 'syncing' ? 'Syncing…' : sync.state === 'offline' ? 'Offline – changes saved on phone' : sync.state === 'error' ? 'Sync problem' : 'All changes saved to server'}
            </p>
            <p className="text-[12px] text-slate-500">
              {sync.pending ? `${sync.pending} change${sync.pending > 1 ? 's' : ''} waiting · ` : ''}{last ? `Last sync ${last}` : 'Not synced yet'}
              {sync.state === 'error' && sync.message ? ` · ${sync.message}` : ''}
            </p>
          </div>
          <button onClick={() => syncNow()} aria-label="Sync now" className="flex h-10 w-10 items-center justify-center rounded-full text-brand-700 hover:bg-brand-50">
            <RefreshCw size={19} className={sync.state === 'syncing' ? 'animate-spin' : ''} />
          </button>
        </div>
        {!standalone && (
          <button
            onClick={async () => { if (installEvt) { await installEvt.prompt(); setInstallEvt(null); } }}
            className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50"
          >
            <Download size={20} className="text-brand-600" />
            <div className="flex-1">
              <p className="font-medium text-slate-800">Install app</p>
              <p className="text-[12px] text-slate-500">{installEvt ? 'Add ContactBook to your home screen' : 'iPhone: Share → Add to Home Screen. Android: menu → Install app'}</p>
            </div>
          </button>
        )}
        {user?.role !== 'assistant' && (
          <button onClick={() => setKeyOpen(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50">
            <ShieldCheck size={20} className={user?.hasRecoveryKey ? 'text-emerald-600' : 'text-amber-500'} />
            <div className="flex-1">
              <p className="font-medium text-slate-800">Password recovery</p>
              <p className={`text-[12px] ${user?.hasRecoveryKey ? 'text-slate-500' : 'font-medium text-amber-700'}`}>
                {user?.hasRecoveryKey ? `Recovery key saved${user.recoveryCreatedAt ? ` on ${fmtDate(user.recoveryCreatedAt.slice(0, 10))}` : ''} · tap for a new one` : 'Not set up – tap to create your recovery key'}
              </p>
            </div>
          </button>
        )}
        <button onClick={() => setPwOpen(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50">
          <KeyRound size={20} className="text-slate-500" />
          <p className="flex-1 font-medium text-slate-800">Change password</p>
        </button>
        <button onClick={() => setLogoutOpen(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-slate-50">
          <LogOut size={20} className="text-red-500" />
          <p className="flex-1 font-medium text-red-600">Log out</p>
        </button>
        <button onClick={() => setDeleteOpen(true)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-red-50">
          <UserX size={20} className="text-red-500" />
          <div className="flex-1">
            <p className="font-medium text-red-600">Delete account</p>
            <p className="text-[12px] text-slate-500">{user?.role === 'assistant' ? 'Remove your login' : 'Permanently delete your account and all data'}</p>
          </div>
        </button>
      </div>

      <p className="mt-6 text-center text-[12px] text-slate-400">
        ContactBook v{__APP_VERSION__} · {__GIT_COMMIT__} · built {__BUILD_DATE__}
      </p>

      <PasswordSheet open={pwOpen} onClose={() => setPwOpen(false)} />
      <DeleteAccountSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} />
      <NewRecoveryKeySheet open={keyOpen} onClose={() => setKeyOpen(false)} />
      <Confirm open={logoutOpen} onClose={() => setLogoutOpen(false)} title="Log out?" confirmLabel="Log out"
        text={sync.pending ? `${sync.pending} change(s) haven't reached the server yet and will be lost. Connect to the internet first.` : 'Your data stays safe on the server.'}
        onConfirm={() => void logout()} />
    </div>
  );
}

function PasswordSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/auth/password', { body: { current, next } });
      setMsg({ ok: true, text: 'Password changed.' });
      setCurrent('');
      setNext('');
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  };
  return (
    <Sheet open={open} onClose={() => { onClose(); setMsg(null); }} title="Change password">
      <form onSubmit={submit} className="space-y-4 p-5">
        <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
        <Field label="New password"><input className="input" type="password" autoComplete="new-password" minLength={6} value={next} onChange={(e) => setNext(e.target.value)} required /></Field>
        {msg && <p className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{msg.text}</p>}
        <button className="btn-primary w-full">Save</button>
      </form>
    </Sheet>
  );
}
