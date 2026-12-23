import { ApiError } from '../../api/client';

/** The middle of a picture as a square JPEG: what an avatar needs, without
 * the camera's metadata. */
export async function square(file: File, side: number): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => { throw new ApiError(422, 'invalid', 'avatar: not a picture'); });
  const from = Math.min(img.width, img.height);
  const c = document.createElement('canvas');
  c.width = side;
  c.height = side;
  const g = c.getContext('2d');
  if (!g) throw new Error('no canvas');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, side, side);
  g.drawImage(img, (img.width - from) / 2, (img.height - from) / 2, from, from, 0, 0, side, side);
  img.close();
  return new Promise((ok, bad) => { c.toBlob((b) => { if (b) ok(b); else bad(new Error('no picture')); }, 'image/jpeg', 0.88); });
}
