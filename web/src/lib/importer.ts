// Turns phone contacts, .vcf files and Excel rows into contacts (+ birthday / anniversary events) to import.
import type { Phone } from './db';
import { db } from './db';
import { saveContact, saveEvent } from './repo';

export interface ImportRow {
  key: string;
  name: string;
  phones: Phone[];
  email?: string;
  company?: string;
  designation?: string;
  address?: string;
  city?: string;
  relation?: string;
  tags?: string[];
  notes?: string;
  birthday?: string;    // YYYY-MM-DD
  anniversary?: string; // YYYY-MM-DD
  duplicateOf?: string; // name of an existing contact with the same number
}

const digits10 = (n: string) => n.replace(/\D/g, '').slice(-10);
export function cleanNumber(n: string) {
  const d = n.replace(/[^\d+]/g, '');
  const only = d.replace(/\D/g, '');
  if (only.length === 12 && only.startsWith('91')) return only.slice(2); // +91 98250 12345 → 9825012345
  return d; // keep a leading 0: it may be an STD code (079…); WhatsApp links and duplicate checks ignore it anyway
}

/** Accepts 1975-02-14, 14-02-1975, 14/02/1975, 14.02.75, --02-14 (vCard without year). */
export function toYmd(v?: string): string | undefined {
  if (!v) return undefined;
  const s = v.trim();
  let m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^--(\d{2})-?(\d{2})/);
  if (m) return `1904-${m[1]}-${m[2]}`; // no year: stored as 1904 (a leap year) and shown without "Nth birthday"
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += y > 30 ? 1900 : 2000;
    const d = new Date(y, +m[2] - 1, +m[1]);
    if (d.getMonth() === +m[2] - 1) return `${y}-${String(+m[2]).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
  }
  return undefined;
}

// ---------- vCard ----------
function decodeQP(s: string) {
  const bytes: number[] = [];
  const str = s.replace(/=\r?\n/g, '');
  for (let i = 0; i < str.length; i++) {
    if (str[i] === '=' && /^[0-9A-F]{2}$/i.test(str.slice(i + 1, i + 3))) {
      bytes.push(parseInt(str.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(str.charCodeAt(i));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}
const unesc = (s: string) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

export function parseVcf(text: string): ImportRow[] {
  // unfold continuation lines (and quoted-printable soft breaks)
  const raw = text.replace(/\r\n/g, '\n').replace(/=\n/g, '').replace(/\n[ \t]/g, '');
  const cards = raw.split(/BEGIN:VCARD/i).slice(1);
  return cards.map((card, idx) => {
    const r: ImportRow = { key: `v${idx}`, name: '', phones: [] };
    let n = '';
    for (const line of card.split('\n')) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const head = line.slice(0, i);
      let val = line.slice(i + 1).trim();
      const [prop, ...params] = head.split(';');
      const P = prop.toUpperCase().replace(/^ITEM\d+\./, '');
      const pstr = params.join(';').toUpperCase();
      if (/ENCODING=QUOTED-PRINTABLE/.test(pstr)) val = decodeQP(val);
      val = unesc(val);
      if (P === 'FN') r.name = val;
      else if (P === 'N') n = val.split(';').slice(0, 3).reverse().filter(Boolean).join(' ');
      else if (P === 'TEL' && val) {
        const type: Phone['type'] = /WORK/.test(pstr) ? 'office' : /HOME/.test(pstr) && !/CELL/.test(pstr) ? 'home' : 'mobile';
        const num = cleanNumber(val);
        if (num && !r.phones.some((p) => digits10(p.number) === digits10(num))) r.phones.push({ number: num, type });
      } else if (P === 'EMAIL' && !r.email) r.email = val.toLowerCase();
      else if (P === 'ORG') r.company = val.split(';').filter(Boolean).join(' ');
      else if (P === 'TITLE') r.designation = val;
      else if (P === 'ADR' && !r.address) {
        const parts = val.split(';'); // PO box; ext; street; city; region; zip; country
        r.address = [parts[2], parts[3], parts[4], parts[5]].filter(Boolean).join(', ');
        r.city = parts[3] || undefined;
      } else if (P === 'BDAY') r.birthday = toYmd(val);
      else if (P === 'ANNIVERSARY' || P === 'X-ANNIVERSARY') r.anniversary = toYmd(val);
      else if (P === 'NOTE') r.notes = val;
    }
    if (!r.name) r.name = n || r.company || r.phones[0]?.number || '';
    return r;
  }).filter((r) => r.name);
}

// ---------- Android contact picker ----------
interface PickedContact { name?: string[]; tel?: string[]; email?: string[] }
export const pickerSupported = () => 'contacts' in navigator && 'ContactsManager' in window;

export async function pickFromPhone(): Promise<ImportRow[]> {
  const nav = navigator as unknown as { contacts: { select: (p: string[], o: { multiple: boolean }) => Promise<PickedContact[]> } };
  const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: true });
  return picked.map((c, i) => {
    const phones: Phone[] = [];
    for (const t of c.tel || []) {
      const num = cleanNumber(t);
      if (num && !phones.some((p) => digits10(p.number) === digits10(num))) phones.push({ number: num, type: 'mobile' });
    }
    return { key: `p${i}`, name: c.name?.[0]?.trim() || phones[0]?.number || '', phones, email: c.email?.[0]?.toLowerCase() };
  }).filter((r) => r.name);
}

// ---------- Excel / CSV ----------
export type Field = 'skip' | 'name' | 'firstName' | 'lastName' | 'mobile' | 'mobile2' | 'whatsapp' | 'office' | 'email' | 'company' | 'designation' | 'address' | 'city' | 'relation' | 'tags' | 'notes' | 'birthday' | 'anniversary';
export const FIELDS: { value: Field; label: string }[] = [
  { value: 'skip', label: '— skip —' }, { value: 'name', label: 'Name' }, { value: 'firstName', label: 'First name' }, { value: 'lastName', label: 'Last name' },
  { value: 'mobile', label: 'Mobile' }, { value: 'mobile2', label: 'Mobile 2' }, { value: 'whatsapp', label: 'WhatsApp' }, { value: 'office', label: 'Office phone' },
  { value: 'email', label: 'Email' }, { value: 'company', label: 'Company' }, { value: 'designation', label: 'Designation' }, { value: 'address', label: 'Address' },
  { value: 'city', label: 'City' }, { value: 'relation', label: 'Relation' }, { value: 'tags', label: 'Tags' }, { value: 'notes', label: 'Notes' },
  { value: 'birthday', label: 'Birthday' }, { value: 'anniversary', label: 'Anniversary' },
];

/** Guesses which field each column is from its header (works with our own export too). */
export function guessField(header: string): Field {
  const h = header.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').trim();
  const rules: [RegExp, Field][] = [
    [/^first ?name|^given/, 'firstName'], [/^last ?name|^surname|^family/, 'lastName'],
    [/whats ?app/, 'whatsapp'], [/mobile ?2|phone ?2|alternate|other number/, 'mobile2'], [/office|work phone|landline|tel/, 'office'],
    [/mobile|phone|contact no|cell|number/, 'mobile'], [/e ?mail/, 'email'], [/company|firm|organi[sz]ation|business/, 'company'],
    [/designation|title|position|post/, 'designation'], [/address/, 'address'], [/city|place|town|location/, 'city'],
    [/relation|category|type|group/, 'relation'], [/tag|label/, 'tags'], [/note|remark|comment/, 'notes'],
    [/birth|dob|bday/, 'birthday'], [/anniv|marriage date|wedding date/, 'anniversary'], [/name/, 'name'],
  ];
  return rules.find(([re]) => re.test(h))?.[1] || 'skip';
}

export function rowsFromSheet(rows: string[][], map: Field[]): ImportRow[] {
  return rows.map((cells, i) => {
    const get = (f: Field) => cells.filter((_, j) => map[j] === f).map((c) => c.trim()).filter(Boolean);
    const one = (f: Field) => get(f)[0];
    const phones: Phone[] = [];
    const addPhones = (vals: string[], type: Phone['type']) => {
      for (const v of vals.flatMap((x) => x.split(/[,/]/))) {
        const num = cleanNumber(v);
        if (num.replace(/\D/g, '').length >= 6 && !phones.some((p) => digits10(p.number) === digits10(num))) phones.push({ number: num, type });
      }
    };
    addPhones(get('mobile'), 'mobile');
    addPhones(get('mobile2'), 'mobile');
    addPhones(get('whatsapp'), 'whatsapp');
    addPhones(get('office'), 'office');
    const name = one('name') || [one('firstName'), one('lastName')].filter(Boolean).join(' ') || one('company') || '';
    return {
      key: `x${i}`, name, phones, email: one('email')?.toLowerCase(), company: one('company'), designation: one('designation'),
      address: one('address'), city: one('city'), relation: one('relation'), notes: get('notes').join('\n') || undefined,
      tags: get('tags').flatMap((t) => t.split(',')).map((t) => t.trim()).filter(Boolean),
      birthday: toYmd(one('birthday')), anniversary: toYmd(one('anniversary')),
    };
  }).filter((r) => r.name);
}

// ---------- duplicates + saving ----------
export async function markDuplicates(rows: ImportRow[]): Promise<ImportRow[]> {
  const existing = (await db.contacts.toArray()).filter((c) => !c.deletedAt);
  const byNum = new Map<string, string>();
  for (const c of existing) for (const p of c.phones) byNum.set(digits10(p.number), c.name);
  const seen = new Set<string>();
  return rows.map((r) => {
    const nums = r.phones.map((p) => digits10(p.number)).filter((d) => d.length === 10);
    const dup = nums.map((d) => byNum.get(d)).find(Boolean) || (nums.some((d) => seen.has(d)) ? '(same number above)' : undefined);
    nums.forEach((d) => seen.add(d));
    return { ...r, duplicateOf: dup };
  });
}

export async function importRows(rows: ImportRow[], tag?: string) {
  let contacts = 0;
  let events = 0;
  for (const r of rows) {
    const id = await saveContact({
      name: r.name, phones: r.phones, email: r.email || null, company: r.company || null, designation: r.designation || null,
      address: r.address || null, city: r.city || null, relation: r.relation || null, priority: null,
      tags: [...new Set([...(r.tags || []), ...(tag ? [tag] : [])])], referenceId: null, notes: r.notes || null, lastContactedAt: null,
    });
    contacts++;
    for (const [type, date] of [['birthday', r.birthday], ['anniversary', r.anniversary]] as const) {
      if (!date) continue;
      await saveEvent({ contactId: id, type, name: type === 'birthday' ? 'Birthday' : 'Anniversary', eventOf: 'Self', eventDate: date, place: null, repeatsYearly: true, status: null, notes: null });
      events++;
    }
  }
  return { contacts, events };
}
