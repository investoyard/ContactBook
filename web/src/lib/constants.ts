import type { EventType, PhoneType } from './db';

export const RELATIONS = ['Client', 'Supplier', 'Business Partner', 'Family', 'Relative', 'Friend', 'Staff', 'Government', 'Professional', 'Other'];

export const EVENT_TYPES: { value: EventType; label: string; emoji: string; color: string }[] = [
  { value: 'birthday', label: 'Birthday', emoji: '🎂', color: 'bg-pink-50 text-pink-700' },
  { value: 'anniversary', label: 'Anniversary', emoji: '💐', color: 'bg-rose-50 text-rose-700' },
  { value: 'wedding', label: 'Wedding', emoji: '💍', color: 'bg-amber-50 text-amber-700' },
  { value: 'condolence', label: 'Condolence / Besnu', emoji: '🕯️', color: 'bg-slate-100 text-slate-700' },
  { value: 'opening', label: 'Opening / Inauguration', emoji: '🎉', color: 'bg-emerald-50 text-emerald-700' },
  { value: 'festival', label: 'Festival', emoji: '🪔', color: 'bg-orange-50 text-orange-700' },
  { value: 'meeting', label: 'Meeting', emoji: '🤝', color: 'bg-sky-50 text-sky-700' },
  { value: 'other', label: 'Other', emoji: '📌', color: 'bg-violet-50 text-violet-700' },
];
export const eventType = (t: string) => EVENT_TYPES.find((e) => e.value === t) || EVENT_TYPES[EVENT_TYPES.length - 1];

/** Types that usually repeat every year. */
export const YEARLY_TYPES: EventType[] = ['birthday', 'anniversary', 'festival'];

export const EVENT_OF = ['Self', 'Wife', 'Husband', 'Son', 'Daughter', 'Father', 'Mother', 'Brother', 'Sister', 'Grandson', 'Granddaughter', 'Company'];

export const PHONE_TYPES: { value: PhoneType; label: string }[] = [
  { value: 'mobile', label: 'Mobile' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'office', label: 'Office' },
  { value: 'home', label: 'Home' },
];

export const PRIORITY: Record<'A' | 'B' | 'C', { label: string; cls: string }> = {
  A: { label: 'A · Key', cls: 'bg-violet-600 text-white' },
  B: { label: 'B · Regular', cls: 'bg-violet-100 text-violet-800' },
  C: { label: 'C · Occasional', cls: 'bg-slate-100 text-slate-600' },
};
