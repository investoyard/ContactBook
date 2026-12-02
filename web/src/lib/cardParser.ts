// Turns raw OCR text from a visiting card into contact fields using simple rules.
// It guesses; the user always reviews and corrects before saving.
import { asciiDigits, hasText, isIndic, trimEdges, words } from './indic';

export interface ParsedPhone { number: string; type: 'mobile' | 'whatsapp' | 'office' | 'home' }
export interface ParsedCard {
  name: string;
  company: string;
  designation: string;
  email: string;
  phones: ParsedPhone[];
  address: string;
  city: string;
  website: string;
  lines: string[]; // cleaned OCR lines, offered as tap-to-fill chips
}

// English words plus common Gujarati (ગુજરાતી) and Hindi (हिन्दी) ones. words() = word boundaries that work for all three scripts.
const COMPANY_RE = words(String.raw`pvt|private|ltd|limited|llp|inc|corp(oration)?|co\.|company|enterprises?|industries|industry|traders?|trading|agenc(y|ies)|associates|solutions|services|technologies|technology|tech|group|consultan(ts?|cy)|infra(structure)?|exports?|imports?|jewell?ers?|motors|textiles?|fabrics|pharma(ceuticals?)?|foods?|builders|developers|realty|bank|finance|financial|finserv|capital|securities|investments?|hospital|clinic|studio|stores?|mart|sons|brothers|bros|chemicals?|engineering|works|systems|logistics|transport|marketing|media|hotels?|restaurant|insurance|electricals?|electronics|steel|plastics?|polymers?|garments?|furniture|interiors?|academy|institute|school|cooperative|co-op`
  + String.raw`|એન્ટરપ્રાઇઝ|એન્ટરપ્રાઈઝ|ટ્રેડર્સ|ઇન્ડસ્ટ્રીઝ|ઈન્ડસ્ટ્રીઝ|એજન્સી|એસોસિએટ્સ|જ્વેલર્સ|સ્ટોર્સ|બ્રધર્સ|એન્ડ સન્સ|પ્રા\. ?લિ\.?|લિમિટેડ|ટ્રેડર્સ|ટ્રેડિંગ`
  + String.raw`|एंटरप्राइजेज|एंटरप्राइज़ेज़|ट्रेडर्स|इंडस्ट्रीज|एजेंसी|एसोसिएट्स|ज्वेलर्स|स्टोर्स|ब्रदर्स|एंड संस|प्रा\. ?लि\.?|लिमिटेड|ट्रेडिंग`);
const STRONG_COMPANY_RE = words(String.raw`pvt|private limited|ltd|limited|llp|inc|& co|and co|પ્રા\. ?લિ\.?|લિમિટેડ|प्रा\. ?लि\.?|लिमिटेड`);
const DESIGNATION_RE = words(String.raw`director|proprietor|propr?\.?|owner|partner|founder|co-?founder|ceo|cfo|coo|cto|md|chairman|chairperson|president|vice|vp|head|manager|mgr|gm|executive|exec|officer|secretary|engineer|consultant|advisor|adviser|advocate|lawyer|chartered accountant|accountant|architect|designer|analyst|lead|supervisor|incharge|in-charge|representative|sales|marketing|business development|admin|administrator|principal|doctor|surgeon|physician|dentist|professor|trustee|agent|broker|dealer|distributor`
  + String.raw`|માલિક|પ્રોપ્રાઇટર|પ્રોપ્રાઈટર|ડિરેક્ટર|ડાયરેક્ટર|ભાગીદાર|પાર્ટનર|મેનેજર|સંચાલક|પ્રમુખ|મંત્રી|એડવોકેટ|ડૉક્ટર|ડોક્ટર`
  + String.raw`|मालिक|प्रोप्राइटर|निदेशक|डायरेक्टर|साझेदार|पार्टनर|प्रबंधक|मैनेजर|संचालक|अध्यक्ष|सचिव|अधिवक्ता|डॉक्टर`);
const ADDRESS_RE = words(String.raw`road|rd\.?|street|st\.|lane|marg|nagar|society|soc\.?|apartment|apt\.?|appt|flat|floor|flr|plot|shop|office no|block|sector|complex|tower|plaza|building|bldg|estate|gidc|highway|hwy|circle|chowk|char rasta|cross ?road|opp\.?|opposite|near|nr\.?|behind|b/h|beside|ward|taluka|tal\.?|dist\.?|district|vill(age)?|po|post|park|market|bazar|bazaar|colony|layout|phase|mall|hub|house|bhavan|bhuvan|vihar|enclave|residency|heights|arcade|centre|center|point|gate|main`
  + String.raw`|રોડ|માર્ગ|નગર|સોસાયટી|ફ્લેટ|પ્લોટ|દુકાન|કોમ્પ્લેક્સ|ટાવર|પાસે|સામે|પાછળ|ચોક|ચાર રસ્તા|સર્કલ|તાલુકા|જિલ્લા|ગામ|બજાર|ભવન|મેઈન|મેઇન|જી\.?આઈ\.?ડી\.?સી`
  + String.raw`|रोड|मार्ग|नगर|सोसाइटी|सोसायटी|फ्लैट|प्लॉट|दुकान|कॉम्प्लेक्स|टावर|के पास|सामने|पीछे|चौक|चौराहा|तहसील|जिला|गांव|गाँव|बाजार|बाज़ार|भवन|मेन`);
const PIN_RE = /\b(\d{3})\s?(\d{3})\b/;
const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const WEB_RE = /\b((?:https?:\/\/)?(?:www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s,]*|[a-z0-9-]+\.(?:com|in|co\.in|net|org|biz|info|co)(?:\/[^\s,]*)?)\b/i;
const CITIES = ['Ahmedabad', 'Gandhinagar', 'Surat', 'Vadodara', 'Baroda', 'Rajkot', 'Bhavnagar', 'Jamnagar', 'Junagadh', 'Anand', 'Nadiad', 'Mehsana', 'Morbi', 'Bharuch', 'Vapi', 'Valsad', 'Navsari', 'Gandhidham', 'Bhuj', 'Palanpur', 'Himmatnagar', 'Porbandar', 'Amreli', 'Surendranagar', 'Ankleshwar', 'Mumbai', 'Navi Mumbai', 'Thane', 'Pune', 'Nashik', 'Nagpur', 'Delhi', 'New Delhi', 'Noida', 'Gurgaon', 'Gurugram', 'Faridabad', 'Ghaziabad', 'Bengaluru', 'Bangalore', 'Chennai', 'Hyderabad', 'Kolkata', 'Jaipur', 'Udaipur', 'Jodhpur', 'Indore', 'Bhopal', 'Lucknow', 'Kanpur', 'Chandigarh', 'Ludhiana', 'Kochi', 'Coimbatore', 'Goa', 'Patna', 'Raipur', 'Bhubaneswar', 'Visakhapatnam', 'Dubai', 'London', 'Singapore'];

const norm = (s: string) => trimEdges(asciiDigits(s).replace(/[|¦_~`]+/g, ' ').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim(), '+(@', ').');

/** In digit-heavy text, fix the usual OCR mix-ups (O→0, l/I→1, S→5, B→8). */
function fixDigits(s: string) {
  return s.replace(/(?<=[\d\s+-])[Oo](?=[\d\s-])|(?<=[\d\s+-])[Oo]$/g, '0')
    .replace(/(?<=\d)[lI|](?=\d)/g, '1')
    .replace(/(?<=\d)S(?=\d)/g, '5')
    .replace(/(?<=\d)B(?=\d)/g, '8');
}

function titleCase(s: string) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Pvt|Ltd|Llp)\b/g, (m) => m);
}

function findPhones(line: string): { phones: ParsedPhone[]; rest: string } {
  const phones: ParsedPhone[] = [];
  const lower = line.toLowerCase();
  const isWa = /whats\s?app|\bwa\b/.test(lower);
  let rest = fixDigits(line);
  // Indian mobiles: optional +91 / 0, then 10 digits starting 6-9, with spaces or dashes in between
  rest = rest.replace(/(?:\+?\s?91[\s-]*|\b0)?(?<!\d)([6-9](?:[\s-]?\d){9})(?![\d])/g, (_m, num: string) => {
    phones.push({ number: num.replace(/\D/g, ''), type: isWa ? 'whatsapp' : 'mobile' });
    return ' ';
  });
  // Landlines like 079-2658 1234, (079) 26581234, +91 79 2658 1234
  rest = rest.replace(/(?:\+?91[\s-]*)?\(?0?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g, (m) => {
    const d = m.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '');
    if (d.length < 8 || d.length > 12) return m;
    phones.push({ number: d.startsWith('0') || d.length !== 10 ? d : `0${d}`, type: 'office' });
    return ' ';
  });
  rest = rest.replace(/\b(mob(ile)?|cell|m|tel|ph(one)?|off(ice)?|o|fax|whats\s?app|contact|call)\b\.?\s*(no\.?)?\s*[:.-]?/gi, ' ');
  // drop separators left dangling where numbers were removed, keep address commas
  return { phones, rest: norm(rest.replace(/(\s*[,/|]\s*){2,}/g, ', ').replace(/^[\s,/|]+|[\s,/|]+$/g, '')) };
}

export function parseCard(text: string): ParsedCard {
  const lines = text.split(/\r?\n/).map(norm).filter((l) => l.length > 1 && hasText(l));
  const out: ParsedCard = { name: '', company: '', designation: '', email: '', phones: [], address: '', city: '', website: '', lines };
  const used = new Set<number>();
  const leftovers: string[] = lines.slice();

  lines.forEach((raw, i) => {
    let line = raw;
    // email (OCR sometimes spaces around @)
    const fixed = line.replace(/\s*@\s*/g, '@').replace(/\s*\.\s*(com|in|net|org|co)\b/gi, '.$1');
    const em = fixed.match(EMAIL_RE);
    if (em) {
      if (!out.email) out.email = em[0].toLowerCase();
      line = fixed.replace(em[0], ' ');
    }
    const web = line.match(WEB_RE);
    if (web && !/@/.test(web[0])) {
      if (!out.website) out.website = web[0].toLowerCase();
      line = line.replace(web[0], ' ');
    }
    const digitCount = (line.match(/\d/g) || []).length;
    if (digitCount >= 8) {
      const { phones, rest } = findPhones(line);
      for (const p of phones) if (!out.phones.some((x) => x.number === p.number)) out.phones.push(p);
      line = rest;
    }
    line = norm(line.replace(/\b(e-?mail|email id|web(site)?|w)\s*[:.-]/gi, ' '));
    leftovers[i] = line;
    if (line.replace(/[^\p{L}\p{N}]/gu, '').length < 2) used.add(i);
  });

  // Address: lines with a pincode or address words, plus their neighbours that continue them.
  const addrIdx: number[] = [];
  leftovers.forEach((l, i) => {
    if (used.has(i)) return;
    if (PIN_RE.test(l) || ADDRESS_RE.test(l) || (/^\d+[,/ -]/.test(l) && l.length > 8)) addrIdx.push(i);
  });
  if (addrIdx.length) {
    const first = Math.min(...addrIdx);
    const last = Math.max(...addrIdx);
    const block: number[] = [];
    for (let i = first; i <= last; i++) {
      if (used.has(i)) continue;
      const l = leftovers[i];
      if (addrIdx.includes(i) || (!COMPANY_RE.test(l) && !DESIGNATION_RE.test(l))) block.push(i);
    }
    out.address = block.map((i) => leftovers[i]).join(', ').replace(/\s*,\s*,+/g, ',').replace(/,\s*$/, '');
    block.forEach((i) => used.add(i));

    // City: the word(s) right before the pincode, else a known city name.
    const pinLine = block.map((i) => leftovers[i]).find((l) => PIN_RE.test(l));
    const beforePin = pinLine?.split(PIN_RE)[0].replace(/[-,.:]+\s*$/, '').trim();
    const cand = beforePin?.split(/[,]/).pop()?.trim().split(/\s+/).slice(-2).join(' ').replace(/^(dist|tal|po)\.?\s*/i, '');
    const known = CITIES.find((c) => new RegExp(`\\b${c}\\b`, 'i').test(out.address));
    out.city = known || (cand && /^[\p{L}\p{M} .]{3,}$/u.test(cand) ? titleCase(cand) : '');
  }

  // Designation first: a line with a title word, unless it's clearly a firm (Pvt Ltd…).
  // If it also looks like a firm ("ABC Marketing"), it must *start* with the title word.
  let desigIdx = -1;
  leftovers.forEach((l, i) => {
    if (used.has(i) || out.designation) return;
    if (!DESIGNATION_RE.test(l) || l.length > 50 || /\d/.test(l) || STRONG_COMPANY_RE.test(l)) return;
    if (COMPANY_RE.test(l) && !new RegExp(`^${DESIGNATION_RE.source}`, DESIGNATION_RE.flags).test(l)) return;
    out.designation = titleCase(l);
    desigIdx = i;
    used.add(i);
  });
  leftovers.forEach((l, i) => {
    if (used.has(i)) return;
    if (!out.company && COMPANY_RE.test(l) && l.length <= 70) {
      out.company = titleCase(l);
      used.add(i);
    }
  });

  // Name: a short, letters-only line of 1–4 words; prefer the one just above the designation.
  const isNameLike = (l: string) => {
    const parts = l.split(/\s+/);
    // Latin names need a vowel (filters OCR junk); Gujarati / Hindi names are taken as they are
    const latinOk = isIndic(l) || /[aeiou]/i.test(l);
    return parts.length <= 4 && l.length >= 2 && l.length <= 40 && /^[\p{L}\p{M} .'-]+$/u.test(l) && latinOk && !COMPANY_RE.test(l);
  };
  const free = leftovers.map((l, i) => ({ l, i })).filter(({ l, i }) => !used.has(i) && isNameLike(l));
  const pick =
    (desigIdx > 0 && free.find((f) => f.i === desigIdx - 1)) ||
    free.find((f) => /^(mr|mrs|ms|dr|shri|smt|ca|adv|er)\.?\s/i.test(f.l)) ||
    free.find((f) => f.l.split(/\s+/).length >= 2) ||
    free[0];
  if (pick) {
    out.name = titleCase(pick.l);
    used.add(pick.i);
  }
  // If no company found, an unused line above/below the name in caps often is the firm.
  if (!out.company) {
    const cap = leftovers.find((l, i) => !used.has(i) && l.length > 3 && l.length < 60 && l === l.toUpperCase() && /[A-Z]{3}/.test(l));
    if (cap) out.company = titleCase(cap);
  }
  return out;
}
