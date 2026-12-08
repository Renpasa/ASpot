import { HttpError } from './http-error';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface SanitizedImage {
  bytes: Buffer;
  mimeType: SupportedImageMime;
  extension: 'jpg' | 'png' | 'webp';
}

const MIME_BY_EXTENSION: Record<string, SupportedImageMime> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const mimeForMediaKey = (key: string): SupportedImageMime | null => {
  const extension = key.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? null;
};

export const detectImageMime = (bytes: Buffer): SupportedImageMime | null => {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes.toString('ascii', 0, 4) === 'RIFF' &&
    bytes.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
};

/**
 * Decodes the bounded base64 payload used by the upload endpoint. The byte
 * limit is checked before and after decoding so an oversized body is rejected
 * without producing a large decoded buffer first.
 */
export const decodeBase64Image = (input: unknown): { bytes: Buffer; declaredMime: string | null } => {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new HttpError(400, 'photo_base64 is required');
  }

  let payload = input.trim();
  let declaredMime: string | null = null;
  const dataUrl = payload.match(/^data:([a-z0-9.+/-]+);base64,/i);
  if (dataUrl) {
    declaredMime = dataUrl[1].toLowerCase();
    payload = payload.slice(dataUrl[0].length);
  }

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload) || payload.length % 4 !== 0) {
    throw new HttpError(400, 'photo_base64 is not valid base64');
  }

  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  const estimatedBytes = (payload.length / 4) * 3 - padding;
  if (estimatedBytes > MAX_IMAGE_BYTES + 2) {
    throw new HttpError(413, 'Image exceeds the 10 MiB limit');
  }

  const bytes = Buffer.from(payload, 'base64');
  if (bytes.length === 0) {
    throw new HttpError(400, 'photo_base64 is empty');
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'Image exceeds the 10 MiB limit');
  }
  return { bytes, declaredMime };
};

const stripJpegMetadata = (bytes: Buffer): Buffer => {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new HttpError(400, 'Malformed JPEG: missing start-of-image marker');
  }

  const chunks: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let position = 2;
  let sawFrame = false;
  let sawScan = false;
  let sawEnd = false;

  while (position < bytes.length) {
    if (bytes[position] !== 0xff) {
      throw new HttpError(400, 'Malformed JPEG: expected a marker');
    }

    const markerStart = position;
    while (position < bytes.length && bytes[position] === 0xff) position += 1;
    if (position >= bytes.length) {
      throw new HttpError(400, 'Malformed JPEG: truncated marker');
    }

    const marker = bytes[position];
    position += 1;

    if (marker === 0xd9) {
      chunks.push(Buffer.from([0xff, 0xd9]));
      sawEnd = true;
      break;
    }

    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(bytes.subarray(markerStart, position));
      continue;
    }

    if (position + 2 > bytes.length) {
      throw new HttpError(400, 'Malformed JPEG: truncated segment length');
    }
    const segmentLength = bytes.readUInt16BE(position);
    if (segmentLength < 2 || position + segmentLength > bytes.length) {
      throw new HttpError(400, 'Malformed JPEG: invalid segment length');
    }
    const segmentEnd = position + segmentLength;

    // APP0-APP15 carry EXIF/XMP/ICC/other metadata, COM is free-form comment.
    // None of them are needed to decode the photograph.
    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      position = segmentEnd;
      continue;
    }

    if (marker === 0xda) {
      chunks.push(bytes.subarray(markerStart, segmentEnd));
      sawScan = true;
      position = segmentEnd;

      // Entropy-coded data may contain 0xFF00 stuffing and RST markers. Copy
      // it verbatim until the next real marker (another scan or EOI).
      let scanStart = position;
      while (position < bytes.length) {
        if (bytes[position] !== 0xff) {
          position += 1;
          continue;
        }
        let next = position + 1;
        while (next < bytes.length && bytes[next] === 0xff) next += 1;
        if (next >= bytes.length) {
          throw new HttpError(400, 'Malformed JPEG: truncated scan data');
        }
        const scanMarker = bytes[next];
        if (scanMarker === 0x00 || (scanMarker >= 0xd0 && scanMarker <= 0xd7)) {
          position = next + 1;
          continue;
        }
        chunks.push(bytes.subarray(scanStart, position));
        position = position;
        break;
      }
      if (position >= bytes.length) {
        throw new HttpError(400, 'Malformed JPEG: missing end-of-image marker');
      }
      continue;
    }

    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      sawFrame = true;
    }

    chunks.push(bytes.subarray(markerStart, segmentEnd));
    position = segmentEnd;
  }

  if (!sawEnd || !sawFrame || !sawScan) {
    throw new HttpError(400, 'Malformed JPEG: incomplete image data');
  }
  return Buffer.concat(chunks);
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_ESSENTIAL_CHUNKS: Record<string, true> = {
  IHDR: true,
  PLTE: true,
  IDAT: true,
  IEND: true,
  tRNS: true,
};

const stripPngMetadata = (bytes: Buffer): Buffer => {
  if (bytes.length < PNG_SIGNATURE.length || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new HttpError(400, 'Malformed PNG: missing signature');
  }

  const chunks: Buffer[] = [PNG_SIGNATURE];
  let position = 8;
  let sawHeader = false;
  let sawData = false;
  let sawEnd = false;

  while (position < bytes.length) {
    if (position + 8 > bytes.length) {
      throw new HttpError(400, 'Malformed PNG: truncated chunk header');
    }
    const length = bytes.readUInt32BE(position);
    if (length > 0x7fffffff || position + 12 + length > bytes.length) {
      throw new HttpError(400, 'Malformed PNG: invalid chunk length');
    }
    const type = bytes.toString('latin1', position + 4, position + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) {
      throw new HttpError(400, 'Malformed PNG: invalid chunk type');
    }
    if (type === 'IHDR') {
      if (position !== 8 || length !== 13 || sawHeader) {
        throw new HttpError(400, 'Malformed PNG: invalid header chunk');
      }
      sawHeader = true;
    }
    if (type === 'IDAT') sawData = true;
    if (type === 'IEND') {
      if (length !== 0) {
        throw new HttpError(400, 'Malformed PNG: invalid end chunk');
      }
      sawEnd = true;
    }

    if (PNG_ESSENTIAL_CHUNKS[type]) {
      chunks.push(bytes.subarray(position, position + 12 + length));
    }
    position += 12 + length;

    if (type === 'IEND') break;
  }

  if (!sawHeader || !sawData || !sawEnd) {
    throw new HttpError(400, 'Malformed PNG: incomplete image data');
  }
  return Buffer.concat(chunks);
};

const WEBP_KEEP_CHUNKS: Record<string, true> = {
  'VP8 ': true,
  VP8L: true,
  ALPH: true,
  ANIM: true,
  ANMF: true,
  VP8X: true,
};

const stripWebpMetadata = (bytes: Buffer): Buffer => {
  if (
    bytes.length < 12 ||
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.toString('ascii', 8, 12) !== 'WEBP'
  ) {
    throw new HttpError(400, 'Malformed WebP: missing RIFF/WEBP header');
  }

  const chunks: Buffer[] = [];
  let position = 12;
  let sawImage = false;
  let totalChunkBytes = 0;

  while (position + 8 <= bytes.length) {
    const fourcc = bytes.toString('ascii', position, position + 4);
    const size = bytes.readUInt32LE(position + 4);
    const paddedSize = size + (size % 2);
    const end = position + 8 + paddedSize;
    if (end > bytes.length || end < position) {
      throw new HttpError(400, 'Malformed WebP: invalid chunk length');
    }

    if (fourcc === 'VP8 ' || fourcc === 'VP8L' || fourcc === 'ANMF') sawImage = true;
    if (WEBP_KEEP_CHUNKS[fourcc]) {
      const chunk = Buffer.from(bytes.subarray(position, end));
      if (fourcc === 'VP8X') {
        if (size !== 10) {
          throw new HttpError(400, 'Malformed WebP: invalid extended header');
        }
        // Clear ICC (0x20), EXIF (0x08) and XMP (0x04) flags; metadata chunks
        // are removed below, so the container must not advertise them.
        chunk[8] &= ~0x2c;
      }
      chunks.push(chunk);
      totalChunkBytes += chunk.length;
    }
    position = end;
  }

  if (!sawImage || chunks.length === 0) {
    throw new HttpError(400, 'Malformed WebP: no image data');
  }

  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + totalChunkBytes, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, ...chunks]);
};

/**
 * Validates the actual bytes and rewrites the container without EXIF/GPS/XMP/
 * ICC/text/comment chunks. The pixels are not re-encoded (no new dependency);
 * the stored file is a sanitized derivative, never the uploaded original.
 */
export const sanitizeImage = (bytes: Buffer, declaredMime?: string | null): SanitizedImage => {
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'Image exceeds the 10 MiB limit');
  }
  const mimeType = detectImageMime(bytes);
  if (!mimeType) {
    throw new HttpError(400, 'Unsupported image format. Use JPEG, PNG or WebP.');
  }

  if (declaredMime) {
    const normalized = declaredMime.toLowerCase().trim();
    if (!Object.values(MIME_BY_EXTENSION).includes(normalized as SupportedImageMime)) {
      throw new HttpError(400, 'Unsupported image content type. Use JPEG, PNG or WebP.');
    }
    if (normalized !== mimeType) {
      throw new HttpError(400, 'Image content does not match the declared content type.');
    }
  }

  const cleaned =
    mimeType === 'image/jpeg'
      ? stripJpegMetadata(bytes)
      : mimeType === 'image/png'
        ? stripPngMetadata(bytes)
        : stripWebpMetadata(bytes);

  return {
    bytes: cleaned,
    mimeType,
    extension: mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/png' ? 'png' : 'webp',
  };
};
