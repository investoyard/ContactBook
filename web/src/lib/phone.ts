import type { Contact } from './db';

/** Digits only, with Indian 10-digit numbers prefixed 91 for WhatsApp. */
export function waNumber(num: string) {
  const d = num.replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? `91${d}` : d;
}

export const telHref = (num: string) => `tel:${num.replace(/[^\d+]/g, '')}`;
export const waHref = (num: string, text?: string) => `https://wa.me/${waNumber(num)}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
export const smsHref = (num: string) => `sms:${num.replace(/[^\d+]/g, '')}`;
export const mapsHref = (addr: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;

export function primaryPhone(c?: Contact | null) {
  if (!c?.phones?.length) return undefined;
  return (c.phones.find((p) => p.type === 'mobile') || c.phones[0]).number;
}
export function whatsappPhone(c?: Contact | null) {
  if (!c?.phones?.length) return undefined;
  return (c.phones.find((p) => p.type === 'whatsapp') || c.phones.find((p) => p.type === 'mobile') || c.phones[0]).number;
}

/** "98765 43210" for 10-digit Indian mobiles; anything else unchanged. */
export function fmtPhone(n: string) {
  const d = n.replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 5)} ${d.slice(5)}`;
  if (d.length === 12 && d.startsWith('91')) return `+91 ${d.slice(2, 7)} ${d.slice(7)}`;
  return n;
}
