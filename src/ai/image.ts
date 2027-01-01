// Receipt file pipeline (ARCHITECTURE §6): SHA-256 of the original bytes for the exact-duplicate check, then photos are
// decoded natively (HEIC works on iPhone Safari) and downscaled to ~1600px JPEG. PDFs pass through unchanged.
import type { Image as StoredImage } from '../db/schema';

const LONG_EDGE = 1600;

export type Prepared = { image: StoredImage; fileHash: string };

export async function prepareFile(file: File): Promise<Prepared> {
  const bytes = await file.arrayBuffer();
  const fileHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const blob = file.type === 'application/pdf' ? file : await downscale(file);
  return { fileHash, image: { id: crypto.randomUUID(), blob, mime: blob.type || file.type, bytes: blob.size } };
}

async function downscale(file: File): Promise<Blob> {
  const src = await decode(file);
  const scale = Math.min(1, LONG_EDGE / Math.max(src.width, src.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(src.width * scale);
  canvas.height = Math.round(src.height * scale);
  canvas.getContext('2d')!.drawImage(src, 0, 0, canvas.width, canvas.height);
  if ('close' in src) src.close();
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't convert the photo."))), 'image/jpeg', 0.8));
}

// createImageBitmap first; an <img> element as the fallback for formats it refuses.
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file);
  } catch {
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error("This file couldn't be opened as a photo.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export function toBase64(blob: Blob): Promise<string> {
  return new Promise((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(r.error);
    r.readAsDataURL(blob);
  });
}
