import fs from 'fs/promises';
import path from 'path';
import crypto from 'crypto';
import { mimeForMediaKey } from './image.util';

export const MEDIA_KEY_PATTERN = /^[a-f0-9]{32}\.(jpg|png|webp)$/;

export const mediaRoot = (): string =>
  path.resolve(process.env.MEDIA_ROOT || path.join(__dirname, '..', '..', 'media'));

export const isSafeMediaKey = (key: unknown): key is string =>
  typeof key === 'string' && MEDIA_KEY_PATTERN.test(key);

export const newMediaKey = (extension: 'jpg' | 'png' | 'webp'): string =>
  `${crypto.randomBytes(16).toString('hex')}.${extension}`;

export const seedMediaKey = (label: string, extension: 'jpg' | 'png' | 'webp' = 'png'): string =>
  `${crypto.createHash('sha256').update(label).digest('hex').slice(0, 32)}.${extension}`;

export const publicMediaUrl = (key: string): string => `/api/media/${key}`;

export const mediaTypeForKey = (key: string): string | null => mimeForMediaKey(key);

const mediaPath = (key: string): string => {
  if (!isSafeMediaKey(key)) {
    throw new Error('Unsafe media key');
  }
  const root = mediaRoot();
  const resolved = path.resolve(root, key);
  if (resolved !== path.join(root, key)) {
    throw new Error('Unsafe media path');
  }
  return resolved;
};

export const ensureMediaRoot = async (): Promise<void> => {
  await fs.mkdir(mediaRoot(), { recursive: true });
};

export const writeMediaFile = async (key: string, bytes: Buffer): Promise<void> => {
  await ensureMediaRoot();
  const destination = mediaPath(key);
  const handle = await fs.open(destination, 'wx', 0o600);
  try {
    await handle.writeFile(bytes);
  } finally {
    await handle.close();
  }
};

export const readMediaFile = async (key: string): Promise<Buffer> => {
  return fs.readFile(mediaPath(key));
};

export const deleteMediaFile = async (key: string): Promise<void> => {
  try {
    await fs.unlink(mediaPath(key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
};
