import { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

/**
 * Uploaded photos land here and are served read-only at /uploads.
 * Override with ASPOT_UPLOADS_DIR (tests). In Docker this directory is a
 * named volume (see docker-compose.yml); a production deployment would
 * put the files in object storage instead.
 */
export const uploadsDir =
  process.env.ASPOT_UPLOADS_DIR || path.join(__dirname, '..', '..', 'uploads');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function hasImageMagic(bytes: Buffer, mime: string): boolean {
  if (mime === 'image/jpeg') {
    return bytes.length > 2 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return bytes.length > 3 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mime === 'image/webp') {
    return (
      bytes.length > 11 &&
      bytes.toString('ascii', 0, 4) === 'RIFF' &&
      bytes.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

/**
 * POST /api/uploads { dataUrl }
 * Accepts a downscaled image data URL from the web client (the browser
 * re-encodes the photo, which also strips EXIF location metadata),
 * verifies the real image type from the leading bytes, stores the file,
 * and returns its public path for use as a spot's photo_url.
 */
export async function uploadImage(req: Request, res: Response) {
  try {
    const { dataUrl } = (req.body ?? {}) as { dataUrl?: unknown };

    if (typeof dataUrl !== 'string') {
      return res.status(400).json({ error: 'dataUrl is required' });
    }

    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
    if (!match) {
      return res.status(400).json({ error: 'Please upload a JPEG, PNG, or WebP image.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
      return res.status(400).json({ error: 'Image must be between 1 byte and 5 MB after resizing.' });
    }

    if (!hasImageMagic(buffer, match[1])) {
      return res.status(400).json({ error: 'Image content does not match its declared type.' });
    }

    await fs.promises.mkdir(uploadsDir, { recursive: true });
    const filename = `${randomUUID()}.${MIME_TO_EXT[match[1]]}`;
    await fs.promises.writeFile(path.join(uploadsDir, filename), buffer);

    return res.status(201).json({ url: `/uploads/${filename}` });
  } catch (error) {
    console.error('Error uploading image:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
}
