import { readPdf, readText, type OcrProgress } from './ocr';
import { canvasToJpeg, shrinkImage } from './image';

export interface ScannedPage { canvas: HTMLCanvasElement; blob: Blob; url: string; text: string; name: string }

/** Photo or PDF → smaller JPEG for saving + its text (PDF text layer if present, otherwise on-device OCR). */
export async function scanFile(file: File, onProgress: (p: OcrProgress) => void): Promise<ScannedPage> {
  let canvas: HTMLCanvasElement;
  let blob: Blob;
  let text = '';
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdf = await readPdf(file);
    canvas = pdf.canvas;
    blob = await canvasToJpeg(canvas);
    if (pdf.text.replace(/\s/g, '').length > 20) text = pdf.text;
  } else {
    ({ canvas, blob } = await shrinkImage(file));
  }
  if (!text) text = await readText(canvas, onProgress);
  return { canvas, blob, url: URL.createObjectURL(blob), text, name: file.name };
}
