import type { Contact } from './db';

/** Matches name, company, phone digits, email, city, tags, relation and notes. Every word must match. */
export function matchContact(c: Contact, q: string) {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [c.name, c.company, c.designation, c.email, c.city, c.relation, c.address, c.notes, ...(c.tags || [])]
    .filter(Boolean).join(' ').toLowerCase();
  const digits = c.phones.map((p) => p.number.replace(/\D/g, '')).join(' ');
  return words.every((w) => hay.includes(w) || (/^\d{3,}$/.test(w) && digits.includes(w)));
}
