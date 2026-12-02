// Turns OCR text from a wedding / function invitation into event fields.
// Rule-based guesses only — the user checks and edits before saving.
import type { EventType } from './db';
import { asciiDigits, hasText, trimEdges } from './indic';

export interface ParsedInvite {
  type: EventType;
  name: string;
  eventOf: string;
  date: string; // YYYY-MM-DD or ''
  place: string;
  notes: string;
  lines: string[];
}

const RULES: { re: RegExp; type: EventType; name: (m: string) => string }[] = [
  { re: /besnu|besna|uthamn[ua]|prarthana sabha|prayer meet|shra?dd?hanjali|condolence|sad demise|passed away|swargwas|baramu|terahvi|tervi|બેસણું|બેસણા|ઉઠમણું|પ્રાર્થના ?સભા|શ્રદ્ધાંજલિ|સ્વર્ગવાસ|બારમું|श्रद्धांजलि|शोक ?सभा|प्रार्थना ?सभा|उठावना|स्वर्गवास|तेरहवीं/i, type: 'condolence', name: (m) => (/prayer|prarthana|પ્રાર્થના|प्रार्थना|शोक/i.test(m) ? 'Prayer meet' : /uthamn|ઉઠમણું|उठावना/i.test(m) ? 'Uthamnu' : 'Besnu') },
  { re: /engagement|sagai|ring ceremony|chandla|gol dhana|સગાઈ|ગોળ ધાણા|सगाई/i, type: 'other', name: () => 'Engagement' },
  { re: /reception|રિસેપ્શન|रिसेप्शन/i, type: 'wedding', name: () => 'Wedding reception' },
  { re: /wedding|marriage|shubh\s*vivah|vivah|lagna|lagnotsav|shaadi|shadi|nikah|mameru|haldi|mehe?n?di|sangeet|baraat|grah\s*shanti|mandap|શુભ ?લગ્ન|લગ્નોત્સવ|લગ્ન|વિવાહ|મામેરું|હસ્તમેળાપ|મંડપ|ગ્રહશાંતિ|शुभ ?विवाह|विवाह|शादी|पाणिग्रहण|मंडप/i, type: 'wedding', name: () => 'Wedding' },
  { re: /griha?\s*pravesh|grah\s*pravesh|house\s*warming|vastu\s*(puja|pujan)?|ગૃહ ?પ્રવેશ|વાસ્તુ|गृह ?प्रवेश|वास्तु/i, type: 'opening', name: () => 'Griha Pravesh' },
  { re: /opening|inauguration|udghatan|grand launch|launch|showroom|ઉદ્ઘાટન|ઉદઘાટન|શુભારંભ|उद्घाटन|शुभारंभ/i, type: 'opening', name: () => 'Opening ceremony' },
  { re: /\bbirthday|b'?day|janm[a]?din|જન્મદિવસ|जन्मदिन/i, type: 'birthday', name: () => 'Birthday party' },
  { re: /anniversary|લગ્નતિથિ|सालगिरह|वर्षगांठ/i, type: 'anniversary', name: () => 'Anniversary' },
  { re: /sneh\s*milan|snehmilan|diwali|deepavali|navratri|garba|holi|janmashtami|ganesh|new year|સ્નેહ ?મિલન|દિવાળી|નવરાત્રી|स्नेह ?मिलन|दीपावली|दिवाली|नवरात्रि/i, type: 'festival', name: (m) => (/sneh|સ્નેહ|स्नेह/i.test(m) ? 'Sneh Milan' : m.replace(/\b\w/g, (c) => c.toUpperCase())) },
  { re: /seminar|conference|\bagm\b|annual general meeting|meeting|summit|expo|exhibition/i, type: 'meeting', name: (m) => m.replace(/\b\w/g, (c) => c.toUpperCase()) },
  { re: /katha|puja|pujan|satsang|bhajan|yagna|yajna|havan|jagran|કથા|પૂજા|સત્સંગ|ભજન|યજ્ઞ|कथा|पूजा|सत्संग|भजन|यज्ञ|हवन|जागरण/i, type: 'other', name: (m) => m.replace(/\b\w/g, (c) => c.toUpperCase()) },
];

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};
// Gujarati and Hindi month names (no \b around them: word boundaries don't work for these scripts)
const INDIC_MONTHS: Record<string, number> = {
  'જાન્યુઆરી': 1, 'ફેબ્રુઆરી': 2, 'માર્ચ': 3, 'એપ્રિલ': 4, 'મે': 5, 'જૂન': 6, 'જુલાઈ': 7, 'ઓગસ્ટ': 8, 'ઑગસ્ટ': 8, 'સપ્ટેમ્બર': 9, 'ઓક્ટોબર': 10, 'ઑક્ટોબર': 10, 'નવેમ્બર': 11, 'ડિસેમ્બર': 12,
  'जनवरी': 1, 'फरवरी': 2, 'फ़रवरी': 2, 'मार्च': 3, 'अप्रैल': 4, 'मई': 5, 'जून': 6, 'जुलाई': 7, 'अगस्त': 8, 'सितंबर': 9, 'सितम्बर': 9, 'अक्टूबर': 10, 'नवंबर': 11, 'नवम्बर': 11, 'दिसंबर': 12, 'दिसम्बर': 12,
};
const INDIC_MON = Object.keys(INDIC_MONTHS).sort((a, b) => b.length - a.length).join('|');
const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');
const pad = (n: number) => String(n).padStart(2, '0');

function validYmd(y: number, m: number, d: number) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return '';
  const dt = new Date(y, m - 1, d);
  return dt.getMonth() === m - 1 ? `${y}-${pad(m)}-${pad(d)}` : '';
}

/** Finds dates in a line (dd-mm-yyyy, 12th February 2027, Feb 12, 2027, "Sunday 14th February"). */
export function findDates(line: string, today = new Date()): string[] {
  const out: string[] = [];
  const s = line.replace(/(\d)(st|nd|rd|th)\b/gi, '$1');
  for (const m of s.matchAll(/\b(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4}|\d{2})\b/g)) {
    const v = validYmd(+m[3], +m[2], +m[1]);
    if (v) out.push(v);
  }
  for (const m of s.matchAll(new RegExp(`\\b(\\d{1,2})\\s*(?:of\\s+)?(${MON})\\.?,?\\s*(\\d{4})?\\b`, 'gi'))) {
    const mon = MONTHS[m[2].toLowerCase()];
    let y = m[3] ? +m[3] : today.getFullYear();
    let v = validYmd(y, mon, +m[1]);
    if (v && !m[3] && new Date(v) < new Date(today.getFullYear(), today.getMonth(), today.getDate())) v = validYmd(++y, mon, +m[1]);
    if (v) out.push(v);
  }
  for (const m of s.matchAll(new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2}),?\\s*(\\d{4})\\b`, 'gi'))) {
    const v = validYmd(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    if (v) out.push(v);
  }
  for (const m of s.matchAll(new RegExp(`(\\d{1,2})\\s*(${INDIC_MON}),?\\s*(\\d{4})?`, 'g'))) {
    const mon = INDIC_MONTHS[m[2]];
    let y = m[3] ? +m[3] : today.getFullYear();
    let v = validYmd(y, mon, +m[1]);
    if (v && !m[3] && new Date(v) < new Date(today.getFullYear(), today.getMonth(), today.getDate())) v = validYmd(++y, mon, +m[1]);
    if (v) out.push(v);
  }
  return [...new Set(out)];
}

const TIME_RE = /\b(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)(?=\W|$)|\b(morning|evening|night|afternoon)\b|\d{1,2}([:.]\d{2})?\s*(કલાકે|વાગ્યે|बजे)|સવારે|બપોરે|સાંજે|રાત્રે|प्रातः|सुबह|दोपहर|सायं|शाम|रात्रि/i;
const VENUE_LABEL = /^(venue|place|sthal|location|address|at|સ્થળ|સરનામું|स्थान|स्थल|पता)\s*[:\-–]\s*/i;
const VENUE_RE = /\b(party\s*plot|banquet|hall|lawns?|farm|club|hotel|resort|temple|mandir|wadi|vadi|bhavan|sabha\s*gruh|sabhagruh|auditorium|gymkhana|residence|niwas|nivas|bungalow|society|apartment|complex|road|marg|nagar|circle|chowk|near|nr|opp\.?|behind|gidc|plaza|centre|center|ground)\b|પાર્ટી ?પ્લોટ|હોલ|વાડી|મંદિર|ભવન|નિવાસ|બંગલો|સોસાયટી|પાસે|સામે|वाटिका|हॉल|सभागृह|मंदिर|भवन|निवास|के पास|सामने/i;
const HOST_RE = /(with best compliments|compliments from|invited by|swagat\s*utsuk|darshan[a]?bhilashi|nimantrak|r\.?s\.?v\.?p|from\s*:|નિમંત્રક|સ્વાગતોત્સુક|દર્શનાભિલાષી|निमंत्रक|स्वागतोत्सुक|दर्शनाभिलाषी|विनीत)/i;
const RELATION_RE = /\b(son|daughter|grandson|granddaughter|brother|sister|nephew|niece)\b|(પૌત્રી|પૌત્ર|પુત્રી|પુત્ર|દીકરી|દીકરો|पौत्री|पौत्र|पुत्री|पुत्र|बेटी|बेटा)/i;
const INDIC_REL: Record<string, string> = { 'પુત્ર': 'Son', 'દીકરો': 'Son', 'पुत्र': 'Son', 'बेटा': 'Son', 'પુત્રી': 'Daughter', 'દીકરી': 'Daughter', 'पुत्री': 'Daughter', 'बेटी': 'Daughter', 'પૌત્ર': 'Grandson', 'पौत्र': 'Grandson', 'પૌત્રી': 'Granddaughter', 'पौत्री': 'Granddaughter' };

const norm = (s: string) => trimEdges(asciiDigits(s).replace(/[|¦_~`]+/g, ' ').replace(/\s+/g, ' ').trim(), '(', ').');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

export function parseInvite(text: string, today = new Date()): ParsedInvite {
  const lines = text.split(/\r?\n/).map(norm).filter((l) => l.length > 1 && hasText(l));
  const all = lines.join('\n');
  const out: ParsedInvite = { type: 'other', name: 'Function', eventOf: '', date: '', place: '', notes: '', lines };

  for (const r of RULES) {
    const m = all.match(r.re);
    if (m) {
      out.type = r.type;
      out.name = r.name(m[0]);
      break;
    }
  }

  // "Raj weds Priya" → better name for weddings
  if (out.type === 'wedding') {
    const weds = lines.find((l) => /\b(weds|with|&)\b/i.test(l) && l.length < 60 && !/\d/.test(l));
    if (weds && /\bweds\b/i.test(weds)) out.name = `Wedding: ${weds.replace(/\b(chi|chi\. ?sau|sau)\.?\s*/gi, '')}`;
  }

  const rel = all.match(RELATION_RE);
  if (rel && (out.type === 'wedding' || out.type === 'birthday' || out.type === 'other')) out.eventOf = rel[1] ? cap(rel[1]) : INDIC_REL[rel[2]] || '';

  // Dates: first upcoming one is the main date; every line with a date or time goes into the programme.
  const todayYmd = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const dates = lines.flatMap((l) => findDates(l, today));
  out.date = dates.find((d) => d >= todayYmd) || dates[0] || '';
  const programme = lines.filter((l) => findDates(l, today).length || TIME_RE.test(l));

  // Venue: text after a "Venue:" label (plus the next line), else the first venue-looking line.
  let venueIdx = lines.findIndex((l) => VENUE_LABEL.test(l));
  if (venueIdx >= 0) {
    const first = lines[venueIdx].replace(VENUE_LABEL, '').trim();
    const parts = first ? [first] : [];
    for (let j = venueIdx + 1; j < Math.min(lines.length, venueIdx + 3); j++) {
      if (VENUE_RE.test(lines[j]) && !TIME_RE.test(lines[j]) && !findDates(lines[j]).length) parts.push(lines[j]);
      else if (!parts.length) parts.push(lines[j]);
      else break;
    }
    out.place = parts.join(', ');
  } else {
    venueIdx = lines.findIndex((l) => VENUE_RE.test(l) && !HOST_RE.test(l) && !findDates(l).length);
    if (venueIdx >= 0) {
      const parts = [lines[venueIdx]];
      const next = lines[venueIdx + 1];
      if (next && VENUE_RE.test(next) && !findDates(next).length && !TIME_RE.test(next)) parts.push(next);
      out.place = parts.join(', ');
    }
  }

  out.place = out.place.replace(/^at\s+/i, '').replace(/,\s*,/g, ',').replace(/,\s*$/, '');

  const hostIdx = lines.findIndex((l) => HOST_RE.test(l));
  const hosts = hostIdx >= 0 ? lines.slice(hostIdx, hostIdx + 3).filter((l) => !findDates(l).length).join(', ') : '';

  out.notes = [
    programme.length > 1 || (programme.length === 1 && TIME_RE.test(programme[0])) ? `Programme:\n${programme.map((p) => `• ${p}`).join('\n')}` : '',
    hosts ? `Invited by: ${hosts.replace(HOST_RE, '').replace(/^[\s:,-]*(from\b)?[\s:,-]*/i, '')}` : '',
  ].filter(Boolean).join('\n\n');

  return out;
}
