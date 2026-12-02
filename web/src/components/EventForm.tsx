import type { EventStatus, EventType } from '../lib/db';
import type { EventInput } from '../lib/repo';
import { EVENT_OF, EVENT_TYPES, YEARLY_TYPES, eventType } from '../lib/constants';
import { todayYmd } from '../lib/dates';
import { ContactPicker } from './ContactPicker';
import { Field } from './ui';

export const blankEvent = (contactId: string | null): EventInput => ({
  contactId, type: 'birthday', name: 'Birthday', eventOf: 'Self', eventDate: todayYmd(), place: '', repeatsYearly: true, status: null, notes: '',
});

/** Tidies an event before saving. Returns an error message or the cleaned event. */
export function cleanEvent(ev: EventInput): EventInput | string {
  if (!ev.eventDate) return 'Please choose a date.';
  if (!ev.name.trim()) return 'Please enter the event name.';
  const t = (s?: string | null) => (s || '').trim() || null;
  return { ...ev, place: t(ev.place), notes: t(ev.notes), eventOf: t(ev.eventOf) };
}

export function EventFormFields({ value: ev, onChange, nameTouched, onNameTouched, contactLabel = 'Contact' }: {
  value: EventInput; onChange: (v: EventInput) => void; nameTouched: boolean; onNameTouched: () => void; contactLabel?: string;
}) {
  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => onChange({ ...ev, [k]: v });
  const pickType = (t: EventType) => onChange({
    ...ev,
    type: t,
    name: nameTouched ? ev.name : eventType(t).label.split(' / ')[0],
    repeatsYearly: YEARLY_TYPES.includes(t),
  });

  return (
    <div className="space-y-4">
      <Field label={contactLabel}>
        <ContactPicker value={ev.contactId} onChange={(cid) => set('contactId', cid)} placeholder="Whose event? (optional)" />
      </Field>

      <div>
        <span className="label">Type</span>
        <div className="grid grid-cols-4 gap-2">
          {EVENT_TYPES.map((t) => (
            <button key={t.value} type="button" onClick={() => pickType(t.value)}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-[11px] font-semibold ring-1 transition ${ev.type === t.value ? 'bg-brand-50 text-brand-800 ring-brand-500' : 'bg-white text-slate-600 ring-slate-200'}`}>
              <span className="text-xl">{t.emoji}</span>
              <span className="leading-tight">{t.label.split(' / ')[0]}</span>
            </button>
          ))}
        </div>
      </div>

      <Field label="Event name">
        <input className="input" value={ev.name} onChange={(e) => { onNameTouched(); set('name', e.target.value); }} placeholder="e.g. Son's wedding, Shop opening" />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Event date">
          <input className="input" type="date" value={ev.eventDate} onChange={(e) => set('eventDate', e.target.value)} />
        </Field>
        <Field label="Event of">
          <input className="input" list="cb-event-of" value={ev.eventOf || ''} onChange={(e) => set('eventOf', e.target.value)} placeholder="Self, Son…" />
          <datalist id="cb-event-of">{EVENT_OF.map((o) => <option key={o} value={o} />)}</datalist>
        </Field>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-3">
        <span>
          <span className="block text-[15px] font-medium text-slate-800">Repeats every year</span>
          <span className="block text-[12px] text-slate-500">For birthdays and anniversaries</span>
        </span>
        <input type="checkbox" className="h-6 w-6 accent-brand-600" checked={ev.repeatsYearly} onChange={(e) => set('repeatsYearly', e.target.checked)} />
      </label>

      <Field label="Place / Venue">
        <input className="input" value={ev.place || ''} onChange={(e) => set('place', e.target.value)} />
      </Field>

      <div>
        <span className="label">Status</span>
        <div className="grid grid-cols-3 gap-2">
          {([['attended', 'Attended'], ['wished', 'Wished'], ['missed', 'Missed']] as [EventStatus, string][]).map(([v, l]) => (
            <button key={v} type="button" onClick={() => set('status', ev.status === v ? null : v)}
              className={`rounded-xl py-2 text-[13px] font-semibold ring-1 ${ev.status === v ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200'}`}>{l}</button>
          ))}
        </div>
      </div>

      <Field label="Notes">
        <textarea className="input min-h-[80px]" value={ev.notes || ''} onChange={(e) => set('notes', e.target.value)} placeholder="Gift, invitation details…" />
      </Field>
    </div>
  );
}
