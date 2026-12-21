import { convertToWebP } from './imageConvert';

export const MAX_AVATAR_FILE_SIZE = 5 * 1024 * 1024;

const avatarExtensions: Record<string, string> = {
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function avatarExtensionForType(contentType: string): string | null {
  return avatarExtensions[contentType.toLowerCase()] ?? null;
}

export async function createAvatarFile(dataUrl: string): Promise<File> {
  let source: Blob;
  try {
    source = await (await fetch(dataUrl)).blob();
  } catch {
    throw new Error('Could not read the selected profile image.');
  }

  if (!avatarExtensionForType(source.type)) {
    throw new Error('Choose a JPG, PNG, WebP, or GIF profile image.');
  }
  if (source.size > MAX_AVATAR_FILE_SIZE) {
    throw new Error('Profile images must be 5 MB or smaller.');
  }

  const image = await convertToWebP(source, 0.8, 1024);
  const extension = avatarExtensionForType(image.type);
  if (!extension) {
    throw new Error('The selected profile image format is not supported.');
  }
  if (image.size > MAX_AVATAR_FILE_SIZE) {
    throw new Error('Profile images must be 5 MB or smaller.');
  }

  return new File([image], `avatar.${extension}`, { type: image.type });
}
