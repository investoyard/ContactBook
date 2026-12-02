import { useState } from 'react';
import { Languages } from 'lucide-react';
import { OCR_LANGS, getOcrLang, setOcrLang, type OcrLang } from '../lib/ocr';

/** "Card language" choice, remembered on this phone. */
export function OcrLangPicker() {
  const [lang, setLang] = useState<OcrLang>(getOcrLang());
  return (
    <div className="card mt-4 px-4 py-3">
      <p className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-slate-700"><Languages size={16} /> Language on the card</p>
      <div className="grid grid-cols-3 gap-2">
        {OCR_LANGS.map((l) => (
          <button key={l.value} onClick={() => { setOcrLang(l.value); setLang(l.value); }}
            className={`rounded-xl py-2 text-[13px] font-semibold ring-1 ${lang === l.value ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-600 ring-slate-200'}`}>{l.label}</button>
        ))}
      </div>
      {lang !== 'eng' && <p className="mt-2 text-[12px] text-slate-500">Reads English too. The first scan downloads about 1.3 MB extra and reading is a little slower.</p>}
    </div>
  );
}
