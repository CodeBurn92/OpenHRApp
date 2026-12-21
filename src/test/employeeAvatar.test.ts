import { describe, expect, it } from 'vitest';
import { File } from 'node:buffer';
import { validateAvatarFile } from '../../supabase/functions/_shared/avatar';

describe('employee avatar uploads', () => {
  it('accepts supported image content with a matching file signature', async () => {
    const file = new File(
      [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])],
      'avatar.png',
      { type: 'image/png' },
    );

    await expect(validateAvatarFile(file)).resolves.toBe('png');
  });

  it('rejects unsupported formats and mismatched image content', async () => {
    const unsupported = new File(['<svg/>'], 'avatar.svg', { type: 'image/svg+xml' });
    const invalidPng = new File(['not a png'], 'avatar.png', { type: 'image/png' });

    await expect(validateAvatarFile(unsupported)).rejects.toThrow('Choose a JPG, PNG, WebP, or GIF');
    await expect(validateAvatarFile(invalidPng)).rejects.toThrow('not a valid image');
  });

  it('rejects files exceeding the storage bucket size limit', async () => {
    const file = new File(
      [new Uint8Array(5 * 1024 * 1024 + 1)],
      'avatar.png',
      { type: 'image/png' },
    );

    await expect(validateAvatarFile(file)).rejects.toThrow('5 MB or smaller');
  });
});
