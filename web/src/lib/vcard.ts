import type { Contact } from './db';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`);
const TYPE: Record<string, string> = { mobile: 'CELL', whatsapp: 'CELL', office: 'WORK', home: 'HOME' };

/** vCard 3.0 — opens in the phone's Contacts app. */
export function toVCard(c: Contact) {
  const parts = c.name.trim().split(/\s+/);
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || '';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(last)};${esc(first)};;;`, `FN:${esc(c.name)}`];
  if (c.company) lines.push(`ORG:${esc(c.company)}`);
  if (c.designation) lines.push(`TITLE:${esc(c.designation)}`);
  for (const p of c.phones) lines.push(`TEL;TYPE=${TYPE[p.type] || 'CELL'}:${p.number.replace(/[^\d+]/g, '')}`);
  if (c.email) lines.push(`EMAIL;TYPE=INTERNET:${esc(c.email)}`);
  if (c.address || c.city) lines.push(`ADR;TYPE=WORK:;;${esc(c.address || '')};${esc(c.city || '')};;;India`);
  if (c.notes) lines.push(`NOTE:${esc(c.notes)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

/** Shares the contact card (WhatsApp, email…) or downloads it where sharing isn't available. */
export async function shareContact(c: Contact) {
  const file = new File([toVCard(c)], `${c.name.replace(/[^\w ]+/g, '').trim() || 'contact'}.vcf`, { type: 'text/vcard' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: c.name });
      return;
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
