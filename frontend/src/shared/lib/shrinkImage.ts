export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_IMAGE_BYTES = 900 * 1024;

/** A photo from a phone is often several megabytes: it is made smaller here before it is sent. */
export async function shrinkImage(file: File): Promise<File> {
  if (IMAGE_TYPES.includes(file.type) && file.size <= MAX_IMAGE_BYTES) return file;
  const refused = new Error('Не вдалося підготувати зображення. Візьми JPEG, PNG або WebP.');
  if (!IMAGE_TYPES.includes(file.type) || typeof createImageBitmap !== 'function') throw refused;
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    for (const side of [2000, 1600, 1200, 900]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const context = canvas.getContext('2d');
      if (!context) throw refused;
      // JPEG has no transparency: what was clear becomes white, not black.
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((done) => {
        canvas.toBlob(done, 'image/jpeg', 0.82);
      });
      if (blob && blob.size <= MAX_IMAGE_BYTES)
        return new File([blob], 'image.jpg', { type: 'image/jpeg' });
    }
  } finally {
    bitmap.close();
  }
  throw refused;
}
