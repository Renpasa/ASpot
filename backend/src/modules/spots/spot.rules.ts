import { isValidImageUrl } from './image-url';

export type RuleResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; error: string };

export interface SpotBounds {
  maxLat: number;
  minLat: number;
  maxLng: number;
  minLng: number;
}

export interface SpotCreateData {
  place_id?: string | null;
  lat: number;
  lng: number;
  title: string;
  photo_url: string;
  best_time?: string | null;
  composition_tips?: string | null;
}

export interface SpotUpdateData {
  place_id?: string | null;
  lat?: number;
  lng?: number;
  title?: string;
  photo_url?: string;
  best_time?: string | null;
  composition_tips?: string | null;
}

function error<T>(errorMessage: string): RuleResult<T> {
  return { ok: false, status: 400, error: errorMessage };
}

function checkTitle(title: unknown): RuleResult<string> {
  if (typeof title !== 'string') {
    return error('title must be a string');
  }
  const strippedTitle = title.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (strippedTitle === '') {
    return error('title cannot be empty or whitespace only');
  }
  return { ok: true, data: title.trim() };
}

function checkLatitude(parsedLat: number): RuleResult<number> {
  if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
    return error('Invalid latitude');
  }
  return { ok: true, data: parsedLat };
}

function checkLongitude(parsedLng: number): RuleResult<number> {
  if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
    return error('Invalid longitude');
  }
  return { ok: true, data: parsedLng };
}

const IMAGE_URL_ERROR =
  'Please provide a valid image URL (must start with http/https and not be a non-image file type).';

export function parseSpotBounds(query: Record<string, unknown>): SpotBounds | null {
  const { ne_lat, sw_lat, ne_lng, sw_lng } = query;

  if (ne_lat && sw_lat && ne_lng && sw_lng) {
    return {
      maxLat: parseFloat(ne_lat as string),
      minLat: parseFloat(sw_lat as string),
      maxLng: parseFloat(ne_lng as string),
      minLng: parseFloat(sw_lng as string),
    };
  }
  return null;
}

export function checkCreateSpot(body: unknown): RuleResult<SpotCreateData> {
  const { place_id, lat, lng, title, photo_url, best_time, composition_tips } =
    body as Record<string, unknown>;

  if (lat === undefined || lng === undefined || !title || photo_url === undefined) {
    return error<SpotCreateData>('lat, lng, title, and photo_url are required');
  }

  const checkedTitle = checkTitle(title);
  if (!checkedTitle.ok) {
    return checkedTitle;
  }

  // Both are converted before either is judged: a value that cannot be converted throws first.
  const parsedLat = parseFloat(lat as string);
  const parsedLng = parseFloat(lng as string);

  const checkedLat = checkLatitude(parsedLat);
  if (!checkedLat.ok) {
    return checkedLat;
  }

  const checkedLng = checkLongitude(parsedLng);
  if (!checkedLng.ok) {
    return checkedLng;
  }

  if (!isValidImageUrl(photo_url as string)) {
    return error<SpotCreateData>(IMAGE_URL_ERROR);
  }

  return {
    ok: true,
    data: {
      place_id: place_id as string | null | undefined,
      lat: checkedLat.data,
      lng: checkedLng.data,
      title: checkedTitle.data,
      photo_url: photo_url as string,
      best_time: best_time as string | null | undefined,
      composition_tips: composition_tips as string | null | undefined,
    },
  };
}

export function checkUpdateSpot(body: unknown): RuleResult<SpotUpdateData> {
  const { place_id, lat, lng, title, photo_url, best_time, composition_tips } =
    body as Record<string, unknown>;

  const updateData: SpotUpdateData = {};
  if (place_id !== undefined) updateData.place_id = place_id as string | null;
  if (lat !== undefined) {
    const checkedLat = checkLatitude(parseFloat(lat as string));
    if (!checkedLat.ok) {
      return checkedLat;
    }
    updateData.lat = checkedLat.data;
  }
  if (lng !== undefined) {
    const checkedLng = checkLongitude(parseFloat(lng as string));
    if (!checkedLng.ok) {
      return checkedLng;
    }
    updateData.lng = checkedLng.data;
  }
  if (title !== undefined) {
    const checkedTitle = checkTitle(title);
    if (!checkedTitle.ok) {
      return checkedTitle;
    }
    updateData.title = checkedTitle.data;
  }
  if (photo_url !== undefined) {
    if (!isValidImageUrl(photo_url as string)) {
      return error<SpotUpdateData>(IMAGE_URL_ERROR);
    }
    updateData.photo_url = photo_url as string;
  }
  if (best_time !== undefined) updateData.best_time = best_time as string | null;
  if (composition_tips !== undefined) updateData.composition_tips = composition_tips as string | null;

  return { ok: true, data: updateData };
}
