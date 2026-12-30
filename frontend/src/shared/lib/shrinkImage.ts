export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 900 * 1024;

const encode = (canvas: HTMLCanvasElement, type: string) =>
  new Promise<Blob | null>((done) => {
    canvas.toBlob(done, type, 0.82);
  });

/**
 * A photo from a phone is often several megabytes: it is made smaller here before it is sent.
 * `light` is the size that is sent as it is, `sides` the longest sides to try, largest first; with
 * `webp` the photo becomes WebP where the browser can write it, which is a third lighter than JPEG.
 */
export async function shrinkImage(
  file: File,
  { light = MAX_IMAGE_BYTES, sides = [2000, 1600, 1200, 900], webp = false } = {},
): Promise<File> {
  const fits = IMAGE_TYPES.includes(file.type) && file.size <= MAX_IMAGE_BYTES;
  // A WebP that fits is light already, and may move.
  if (fits && (file.size <= light || file.type === 'image/webp')) return file;
  const refused = new Error('Не вдалося підготувати зображення. Візьми JPEG, PNG або WebP.');
  if (!IMAGE_TYPES.includes(file.type) || typeof createImageBitmap !== 'function') {
    if (fits) return file;
    throw refused;
  }
  const bitmap = await createImageBitmap(file).catch((error: unknown) => {
    if (fits) return null;
    throw error;
  });
  if (!bitmap) return file;
  const canvas = document.createElement('canvas');
  try {
    for (const side of sides) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext('2d');
      if (!context) throw refused;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      let blob = webp ? await encode(canvas, 'image/webp') : null;
      // A browser that cannot write WebP answers with a PNG.
      if (blob?.type !== 'image/webp') {
        // JPEG has no transparency: what was clear becomes white, not black.
        context.globalCompositeOperation = 'destination-over';
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        blob = await encode(canvas, 'image/jpeg');
      }
      if (blob && blob.size <= MAX_IMAGE_BYTES) {
        if (fits && blob.size >= file.size) return file;
        const name = blob.type === 'image/webp' ? 'image.webp' : 'image.jpg';
        return new File([blob], name, { type: blob.type });
      }
    }
  } finally {
    bitmap.close();
  }
  throw refused;
}
