import { useState, type FormEvent } from 'react';
import { KeyRound, Trash2, UserPlus } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { refreshTeam, useTeam, type Member } from '../lib/team';
import { fmtPhone } from '../lib/phone';
import { Avatar, Confirm, Field, PageHeader, Sheet } from '../components/ui';

const genPassword = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => chars[b % chars.length]).join('');
};

function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ name: string; mobile: string; password: string } | null>(null);
  const reset = () => { setName(''); setMobile(''); setPassword(''); setError(''); setDone(null); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/team', { body: { name, mobile, password } });
      await refreshTeam();
      setDone({ name, mobile, password });
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <Sheet open={open} onClose={() => { onClose(); reset(); }} title="Add team member">
      {done ? (
        <div className="space-y-4 p-5">
          <p className="text-[15px] text-slate-700"><b>{done.name}</b> can now log in on their own phone with:</p>
          <div className="rounded-xl bg-slate-50 p-4 font-mono text-[15px]">
            <p>Mobile: {done.mobile}</p>
            <p>Password: {done.password}</p>
          </div>
          <p className="text-[13px] text-slate-500">Share these privately. They can change the password later in More → Change password.</p>
          <button onClick={() => { onClose(); reset(); }} className="btn-primary w-full">Done</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 p-5">
          <p className="text-sm text-slate-500">They'll see and edit the same contacts and events. They can't manage the team or change message templates and reminder settings.</p>
          <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoCapitalize="words" /></Field>
          <Field label="Mobile number"><input className="input" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} required placeholder="10-digit mobile" /></Field>
          <Field label="Password">
            <div className="flex gap-2">
              <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete="new-password" />
              <button type="button" onClick={() => setPassword(genPassword())} className="btn-soft shrink-0 px-3">Generate</button>
            </div>
          </Field>
          {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full py-3">Add member</button>
        </form>
      )}
    </Sheet>
  );
}

function ResetSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api(`/team/${member!.id}`, { method: 'PATCH', body: { password } });
      setMsg({ ok: true, text: `Password changed. ${member!.name} has been logged out and must log in with the new password.` });
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  };
  return (
    <Sheet open={!!member} onClose={() => { onClose(); setPassword(''); setMsg(null); }} title={`Reset password – ${member?.name || ''}`}>
      <form onSubmit={submit} className="space-y-4 p-5">
        <Field label="New password">
          <div className="flex gap-2">
            <input className="input" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
            <button type="button" onClick={() => setPassword(genPassword())} className="btn-soft shrink-0 px-3">Generate</button>
          </div>
        </Field>
        {msg && <p className={`rounded-xl px-3 py-2 text-sm ${msg.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>{msg.text}</p>}
        {!msg?.ok && <button className="btn-primary w-full">Save new password</button>}
      </form>
    </Sheet>
  );
}

export default function Team() {
  const { user } = useAuth();
  const team = useTeam();
  const owner = user?.role !== 'assistant';
  const [adding, setAdding] = useState(false);
  const [resetting, setResetting] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);

  return (
    <div className="min-h-dvh pb-10">
      <PageHeader title="Team" />
      <div className="mx-auto max-w-2xl space-y-4 p-4">
        <p className="px-1 text-sm text-slate-500">
          {owner ? 'Give your assistant or staff their own login. Everyone works in the same ContactBook, and you can see who last edited each contact.' : `You're working in ${user?.bookOwnerName}'s ContactBook.`}
        </p>
        <div className="card divide-y divide-slate-100 overflow-hidden">
          {team.map((m) => (
            <div key={m.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={m.name} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-slate-800">{m.name}{m.isMe ? ' (you)' : ''}</p>
                <p className="text-[12px] text-slate-500">{m.role === 'owner' ? 'Owner' : 'Assistant'} · {fmtPhone(m.mobile)}</p>
              </div>
              {owner && m.role === 'assistant' && (
                <div className="flex gap-1">
                  <button onClick={() => setResetting(m)} aria-label={`Reset password for ${m.name}`} className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"><KeyRound size={18} /></button>
                  <button onClick={() => setRemoving(m)} aria-label={`Remove ${m.name}`} className="flex h-9 w-9 items-center justify-center rounded-full text-red-500 hover:bg-red-50"><Trash2 size={18} /></button>
                </div>
              )}
            </div>
          ))}
          {!team.length && <p className="px-4 py-6 text-center text-sm text-slate-500">Loading…</p>}
        </div>
        {owner && <button onClick={() => setAdding(true)} className="btn-primary w-full py-3"><UserPlus size={20} /> Add team member</button>}
      </div>
      <AddSheet open={adding} onClose={() => setAdding(false)} />
      <ResetSheet member={resetting} onClose={() => setResetting(null)} />
      <Confirm open={!!removing} onClose={() => setRemoving(null)} title={`Remove ${removing?.name}?`} confirmLabel="Remove"
        text="They'll be logged out right away and can't open your ContactBook any more. Contacts they added stay."
        onConfirm={async () => { await api(`/team/${removing!.id}`, { method: 'DELETE' }); await refreshTeam(); }} />
    </div>
  );
}
