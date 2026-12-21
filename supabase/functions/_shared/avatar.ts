const MAX_AVATAR_FILE_SIZE = 5 * 1024 * 1024;

const extensionByType: Record<string, string> = {
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

interface AvatarFile {
  type: string;
  size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
}

export async function validateAvatarFile(file: AvatarFile): Promise<string> {
  const contentType = file.type.toLowerCase();
  const extension = extensionByType[contentType];
  if (!extension) throw new Error('Choose a JPG, PNG, WebP, or GIF profile image.');
  if (file.size <= 0) throw new Error('The selected profile image is empty.');
  if (file.size > MAX_AVATAR_FILE_SIZE) throw new Error('Profile images must be 5 MB or smaller.');

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isValidImage = contentType === 'image/jpeg'
    ? bytes[0] === 0xff && bytes[1] === 0xd8
    : contentType === 'image/png'
      ? bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)
      : contentType === 'image/webp'
        ? bytes.length >= 12
          && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
          && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
        : bytes.length >= 6
          && ['GIF87a', 'GIF89a'].includes(String.fromCharCode(...bytes.slice(0, 6)));

  if (!isValidImage) throw new Error('The selected file is not a valid image.');
  return extension;
}

export function isAvatarPathForUser(path: string | null | undefined, userId: string): path is string {
  return typeof path === 'string' && path.startsWith(`${userId}/`) && !path.includes('..');
}
