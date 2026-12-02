// Dates are stored as YYYY-MM-DD strings and shown as dd-MM-yyyy (like the old app).

const pad = (n: number) => String(n).padStart(2, '0');

export function todayYmd(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function parseYmd(s: string) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function fmtDate(s?: string | null) {
  if (!s) return '';
  const [y, m, d] = s.slice(0, 10).split('-');
  return y === '1904' ? `${d}-${m}` : `${d}-${m}-${y}`; // 1904 = year not known
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtShort(d: Date) {
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function monthLabel(d: Date) {
  return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]} ${d.getFullYear()}`;
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Next date this event happens on or after `from`. Yearly events roll to next year; Feb 29 → Feb 28 in non-leap years. */
export function nextOccurrence(eventDate: string, repeatsYearly: boolean, from = new Date()): Date | null {
  const base = parseYmd(eventDate);
  const today = startOfDay(from);
  if (!repeatsYearly) return base >= today ? base : null;
  const make = (y: number) => {
    const m = base.getMonth();
    const day = Math.min(base.getDate(), new Date(y, m + 1, 0).getDate());
    return new Date(y, m, day);
  };
  let d = make(today.getFullYear());
  if (d < today) d = make(today.getFullYear() + 1);
  return d;
}

export function daysUntil(d: Date, from = new Date()) {
  return Math.round((startOfDay(d).getTime() - startOfDay(from).getTime()) / 86400000);
}

export function whenLabel(days: number) {
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 0) return `${-days} days ago`;
  return `In ${days} days`;
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** "45th" for a birthday/anniversary whose original year is known. */
export function yearsCount(eventDate: string, on: Date) {
  const y = Number(eventDate.slice(0, 4));
  if (!y || y <= 1904) return null; // 1904 = year not known
  const n = on.getFullYear() - y;
  return n > 0 ? n : null;
}

export const inr = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
