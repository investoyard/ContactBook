// On-device OCR, same setup as ENTRYWEB: Tesseract.js + English data and PDF.js,
// all served from our own server under /vendor (no CDN, no paid API).

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window { Tesseract: any }
}

export interface OcrProgress { stage: 'loading' | 'reading'; progress: number }

const ABS = (p: string) => new URL(p, location.origin).href;
const withTimeout = <T,>(p: Promise<T>, ms: number, msg: string) =>
  Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error(msg)), ms))]);

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('Could not load the card reader. Check your connection.')); };
    document.head.appendChild(s);
  });
}

// Card language, chosen per phone: English, or English plus Gujarati / Hindi (slower, bigger download).
export type OcrLang = 'eng' | 'eng+guj' | 'eng+hin';
export const OCR_LANGS: { value: OcrLang; label: string }[] = [
  { value: 'eng', label: 'English' },
  { value: 'eng+guj', label: '+ ગુજરાતી' },
  { value: 'eng+hin', label: '+ हिन्दी' },
];
export function getOcrLang(): OcrLang {
  const v = localStorage.getItem('cb_ocr_lang');
  return v === 'eng+guj' || v === 'eng+hin' ? v : 'eng';
}
export function setOcrLang(l: OcrLang) {
  localStorage.setItem('cb_ocr_lang', l);
}

let listener: ((p: OcrProgress) => void) | null = null;
let workerP: Promise<any> | null = null;
let workerLang = '';

function getWorker() {
  const lang = getOcrLang();
  if (workerP && workerLang !== lang) {
    const old = workerP;
    workerP = null;
    void old.then((w) => w.terminate()).catch(() => {});
  }
  if (!workerP) {
    workerLang = lang;
    workerP = (async () => {
      await loadScript('/vendor/tesseract/tesseract.min.js');
      return window.Tesseract.createWorker(lang, 1, {
        workerPath: ABS('/vendor/tesseract/worker.min.js'),
        corePath: ABS('/vendor/tesseract-core'),
        langPath: ABS('/vendor/tessdata'),
        gzip: true,
        logger: (m: { status: string; progress: number }) => {
          if (!listener) return;
          listener({ stage: m.status === 'recognizing text' ? 'reading' : 'loading', progress: m.progress || 0 });
        },
      });
    })().catch((err) => { workerP = null; throw err; });
  }
  return workerP;
}

/** Grey-scale + contrast stretch, and upscale small photos, which helps Tesseract on printed cards. */
function prepare(src: HTMLCanvasElement) {
  const scale = Math.max(src.width, src.height) < 1200 ? 2 : 1;
  const c = document.createElement('canvas');
  c.width = src.width * scale;
  c.height = src.height * scale;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let min = 255, max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
    d[i] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }
  const range = Math.max(1, max - min);
  for (let i = 0; i < d.length; i += 4) {
    const v = ((d[i] - min) * 255) / range;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function readText(canvas: HTMLCanvasElement, onProgress?: (p: OcrProgress) => void): Promise<string> {
  listener = onProgress || null;
  try {
    onProgress?.({ stage: 'loading', progress: 0 });
    const worker = await withTimeout(getWorker(), 180000, 'The card reader took too long to load.');
    const { data } = await withTimeout<any>(worker.recognize(prepare(canvas)), 120000, 'Reading the card took too long.');
    return data.text || '';
  } finally {
    listener = null;
  }
}

let pdfjsP: Promise<any> | null = null;
function getPdfjs() {
  if (!pdfjsP) {
    const url = '/vendor/pdfjs/pdf.min.mjs';
    pdfjsP = import(/* @vite-ignore */ url).then((m) => {
      m.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
      return m;
    }).catch((err) => { pdfjsP = null; throw err; });
  }
  return pdfjsP;
}

/** PDF → page 1 as a picture, plus its text layer if it has one (then OCR isn't needed). */
export async function readPdf(file: Blob): Promise<{ canvas: HTMLCanvasElement; text: string }> {
  const pdfjs = await getPdfjs();
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
    standardFontDataUrl: '/vendor/pdfjs-fonts/',
    wasmUrl: '/vendor/pdfjs-wasm/',
  });
  try {
    const doc = await task.promise;
    const page = await doc.getPage(1);
    const content = await page.getTextContent();
    // rebuild lines from text items (items on the same baseline belong together)
    const rows = new Map<number, string[]>();
    for (const it of content.items as { str: string; transform: number[] }[]) {
      if (!it.str?.trim()) continue;
      const y = Math.round(it.transform[5]);
      const key = [...rows.keys()].find((k) => Math.abs(k - y) < 3) ?? y;
      rows.set(key, [...(rows.get(key) || []), it.str]);
    }
    const text = [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, s]) => s.join(' ')).join('\n');
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, 1800 / Math.max(base.width, base.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport }).promise;
    return { canvas, text };
  } finally {
    Promise.resolve().then(() => task.destroy()).catch(() => {});
  }
}
