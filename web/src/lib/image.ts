// Photo helpers: shrink on the phone before OCR/upload (faster, lighter on mobile data).

const MAX_SIDE = 1800;

function toBlob(canvas: HTMLCanvasElement, type: string, q: number) {
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process image'))), type, q));
}

async function decode(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    // Older Safari: fall back to an <img>
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Returns a JPEG (max 1800px side) and the canvas it was drawn on (re-used for OCR). */
export async function shrinkImage(file: Blob): Promise<{ blob: Blob; canvas: HTMLCanvasElement }> {
  const img = await decode(file);
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if ('close' in img) img.close();
  return { blob: await toBlob(canvas, 'image/jpeg', 0.85), canvas };
}

export async function canvasToJpeg(canvas: HTMLCanvasElement) {
  return toBlob(canvas, 'image/jpeg', 0.85);
}

/** Rotates a canvas 90° clockwise (for sideways card photos). */
export function rotateCanvas(src: HTMLCanvasElement) {
  const c = document.createElement('canvas');
  c.width = src.height;
  c.height = src.width;
  const ctx = c.getContext('2d')!;
  ctx.translate(c.width, 0);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(src, 0, 0);
  return c;
}
