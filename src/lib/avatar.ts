const AVATAR_SIZE = 256;
const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const ALLOWED_INPUT_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

export function getInitials(name: string, fallback = 'CU'): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase() || fallback
  );
}

export function formatYearLevel(year: number | null | undefined): string | null {
  if (!year || !Number.isFinite(year)) return null;
  if (year === 1) return '1st Year';
  if (year === 2) return '2nd Year';
  if (year === 3) return '3rd Year';
  if (year === 4) return '4th Year';
  if (year === 5) return '5th Year';
  return `Year ${year}`;
}

/**
 * Verifies an avatar URL points strictly to this Supabase project's public
 * avatars bucket inside the caller's own <userId>/ folder.
 */
export function isOwnedAvatarUrl(url: string, userId: string, supabaseUrl: string): boolean {
  if (!url || !userId || !supabaseUrl) return false;
  try {
    const parsed = new URL(url);
    const base = new URL(supabaseUrl);
    if (parsed.origin !== base.origin) return false;
    const prefix = `/storage/v1/object/public/avatars/${userId}/`;
    if (!parsed.pathname.startsWith(prefix)) return false;
    const file = parsed.pathname.slice(prefix.length);
    return file.length > 0 && !file.includes('/') && /^[a-zA-Z0-9._-]+$/.test(file);
  } catch {
    return false;
  }
}

/**
 * Center-crops and resizes a selected image to 256x256 WebP (or JPEG fallback)
 * in the browser so uploads stay fast and lightweight.
 */
export async function resizeAvatarToBlob(
  file: File,
): Promise<{ blob: Blob; contentType: 'image/webp' | 'image/jpeg'; ext: 'webp' | 'jpg' }> {
  if (!ALLOWED_INPUT_TYPES.has(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP, or GIF image.');
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error('Image must be 10 MB or smaller.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (side <= 0) throw new Error('Image dimensions are invalid.');

    const sx = Math.floor(((img.naturalWidth || img.width) - side) / 2);
    const sy = Math.floor(((img.naturalHeight || img.height) - side) / 2);

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');

    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    const encode = (mime: 'image/webp' | 'image/jpeg') =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.86));

    const webp = await encode('image/webp');
    if (webp && webp.type === 'image/webp') {
      return { blob: webp, contentType: 'image/webp', ext: 'webp' };
    }
    const jpeg = await encode('image/jpeg');
    if (jpeg) {
      return { blob: jpeg, contentType: 'image/jpeg', ext: 'jpg' };
    }
    throw new Error('Could not encode profile photo.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
