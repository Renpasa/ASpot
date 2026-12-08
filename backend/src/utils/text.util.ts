import { HttpError } from './http-error';

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

export const cleanText = (value: string, allowNewlines: boolean): string => {
  const withoutZeroWidth = value.replace(ZERO_WIDTH, '');
  const normalized = allowNewlines
    ? withoutZeroWidth.replace(/\r\n?/g, '\n')
    : withoutZeroWidth.replace(/[\r\n\t]+/g, ' ');
  return normalized.replace(CONTROL_CHARS, '').trim();
};

export const requiredText = (
  value: unknown,
  field: string,
  maxLength: number,
  allowNewlines = false,
): string => {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} must be text`);
  }
  const cleaned = cleanText(value, allowNewlines);
  if (cleaned.length === 0) {
    throw new HttpError(400, `${field} cannot be empty`);
  }
  if (cleaned.length > maxLength) {
    throw new HttpError(400, `${field} must be ${maxLength} characters or fewer`);
  }
  return cleaned;
};

export const optionalText = (
  value: unknown,
  field: string,
  maxLength: number,
  allowNewlines = false,
): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new HttpError(400, `${field} must be text`);
  }
  const cleaned = cleanText(value, allowNewlines);
  if (cleaned.length === 0) return null;
  if (cleaned.length > maxLength) {
    throw new HttpError(400, `${field} must be ${maxLength} characters or fewer`);
  }
  return cleaned;
};

const HASHTAG_PATTERN = /^[\p{L}\p{N}_]{1,30}$/u;

/**
 * Hashtags are author input only. They are normalized to `#tag` tokens, are
 * never derived from the caption, and are stored as plain text.
 */
export const parseHashtags = (value: unknown): string | null => {
  if (value === undefined || value === null) return null;
  let raw: string[];
  if (Array.isArray(value)) {
    if (value.some((entry) => typeof entry !== 'string')) {
      throw new HttpError(400, 'hashtags must be text');
    }
    raw = value as string[];
  } else if (typeof value === 'string') {
    raw = value.split(/[\s,]+/);
  } else {
    throw new HttpError(400, 'hashtags must be text');
  }

  const seen: Record<string, true> = {};
  const tags: string[] = [];
  for (const entry of raw) {
    const candidate = entry.trim().replace(/^#+/, '');
    if (!candidate) continue;
    if (!HASHTAG_PATTERN.test(candidate)) {
      throw new HttpError(400, 'Each hashtag must be 1-30 letters, numbers or underscores');
    }
    const key = candidate.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    tags.push(`#${candidate}`);
    if (tags.length > 10) {
      throw new HttpError(400, 'At most 10 hashtags are allowed');
    }
  }
  return tags.length > 0 ? tags.join(' ') : null;
};

export const parseCoordinate = (
  value: unknown,
  min: number,
  max: number,
  field: string,
): number => {
  const numeric =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(numeric) || numeric < min || numeric > max) {
    throw new HttpError(400, `Invalid ${field}`);
  }
  return numeric;
};
