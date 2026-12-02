// WhatsApp wish messages. Sir can edit each one in More → WhatsApp messages.
import type { CEvent, Contact } from './db';
import { ordinal, yearsCount } from './dates';

export type TemplateKey =
  | 'birthday' | 'birthday_family' | 'anniversary' | 'anniversary_family'
  | 'wedding' | 'condolence' | 'opening' | 'festival' | 'meeting' | 'other';

export const TEMPLATE_INFO: { key: TemplateKey; label: string }[] = [
  { key: 'birthday', label: '🎂 Birthday' },
  { key: 'birthday_family', label: '🎂 Birthday of family member' },
  { key: 'anniversary', label: '💐 Anniversary' },
  { key: 'anniversary_family', label: '💐 Anniversary of family member' },
  { key: 'wedding', label: '💍 Wedding' },
  { key: 'opening', label: '🎉 Opening / Inauguration' },
  { key: 'festival', label: '🪔 Festival' },
  { key: 'condolence', label: '🕯️ Condolence' },
  { key: 'meeting', label: '🤝 Meeting' },
  { key: 'other', label: '📌 Other' },
];

export const DEFAULT_TEMPLATES: Record<TemplateKey, string> = {
  birthday: 'Wishing you a very Happy Birthday, {name}! 🎂 Have a wonderful year ahead.',
  birthday_family: 'Warm birthday wishes to your {eventof}! 🎂 May the year ahead be full of happiness.',
  anniversary: 'Happy Anniversary, {name}! 💐 Wishing you both many more years of happiness.',
  anniversary_family: 'Happy Anniversary to your {eventof}! 💐 Wishing them many more years of togetherness.',
  wedding: 'Heartiest congratulations on the wedding! 💍 Best wishes for a lifetime of happiness.',
  opening: 'Congratulations on the opening of {event}! 🎉 Wishing you great success.',
  festival: 'Warm wishes on {event}! 🪔 May it bring joy and prosperity to you and your family.',
  condolence: 'Deepest condolences to you and your family. May the departed soul rest in peace. Om Shanti 🙏',
  meeting: 'Hello {name}, just a reminder about our meeting ({event}). See you soon.',
  other: 'Hello {name}, ',
};

export const PLACEHOLDERS = [
  { tag: '{name}', help: 'first name' },
  { tag: '{fullname}', help: 'full name' },
  { tag: '{eventof}', help: 'son, daughter…' },
  { tag: '{event}', help: 'event name' },
  { tag: '{years}', help: '51st' },
  { tag: '{company}', help: 'company' },
];

export function templateKey(e: CEvent): TemplateKey {
  const family = !!e.eventOf && e.eventOf !== 'Self';
  if (e.type === 'birthday') return family ? 'birthday_family' : 'birthday';
  if (e.type === 'anniversary') return family ? 'anniversary_family' : 'anniversary';
  return e.type as TemplateKey;
}

export function renderWish(e: CEvent, c: Contact | undefined, templates: Partial<Record<string, string>>, on = new Date()) {
  const key = templateKey(e);
  const tpl = templates[key]?.trim() || DEFAULT_TEMPLATES[key];
  const years = e.repeatsYearly ? yearsCount(e.eventDate, on) : null;
  const vals: Record<string, string> = {
    name: c?.name.split(' ')[0] || '',
    fullname: c?.name || '',
    eventof: e.eventOf && e.eventOf !== 'Self' ? e.eventOf.toLowerCase() : '',
    event: e.name,
    years: years ? ordinal(years) : '',
    company: c?.company || '',
  };
  return tpl
    .replace(/\{(\w+)\}/g, (m, k: string) => (k.toLowerCase() in vals ? vals[k.toLowerCase()] : m))
    .replace(/,\s*!/g, '!')       // "Happy Birthday, !" when no name
    .replace(/\s+([!.,])/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
}
