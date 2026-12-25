// A photo carries where and when it was taken. Drawing it again leaves only the picture.
const LONGEST_SIDE = 2560;
const QUALITY = 0.88;
/** Others either move or are drawn by nobody, and go as they are. */
const REDRAWN = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic'];

export async function withoutTraces(file: File): Promise<File> {
  if (!REDRAWN.includes(file.type)) return file;
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(
    () => undefined,
  );
  if (!picture) return file;
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(picture.width * scale)),
    Math.max(1, Math.round(picture.height * scale)),
  );
  canvas.getContext('2d')?.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const drawn = await canvas.convertToBlob({ type, quality: QUALITY });
  const name = file.name.replace(/\.[^.]*$/, '') || 'image';
  return new File([drawn], `${name}.${type === 'image/png' ? 'png' : 'jpg'}`, { type });
}
