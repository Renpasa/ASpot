export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Locatable {
  id: number;
  lat: number | null;
  lng: number | null;
}

export interface RankedSpot<T extends Locatable> {
  spot: T;
  distanceKm: number;
}

export interface AreaAnchor extends GeoPoint {
  key: string;
  count: number;
  label: string;
}

export const NEARBY_SPARSE_KM = 250;
export const INSPIRATION_CELL_DEGREES = 0.5;
export const UNKNOWN_LOCATION_KEY = 'unknown-location';

const EARTH_RADIUS_KM = 6371.0088;

export const hasCoordinates = <T extends Locatable>(
  spot: T,
): spot is T & { lat: number; lng: number } =>
  typeof spot.lat === 'number' &&
  typeof spot.lng === 'number' &&
  Number.isFinite(spot.lat) &&
  Number.isFinite(spot.lng) &&
  spot.lat >= -90 &&
  spot.lat <= 90 &&
  spot.lng >= -180 &&
  spot.lng <= 180;

/**
 * Viewer coordinates are reduced to 0.01 degrees before they are held in
 * component state. They never leave the browser session.
 */
export const roundViewerCoords = (point: GeoPoint): GeoPoint => ({
  lat: Math.round(point.lat * 100) / 100,
  lng: Math.round(point.lng * 100) / 100,
});

export const haversineKm = (from: GeoPoint, to: GeoPoint): number => {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLng = toRadians(to.lng - from.lng);
  const startLat = toRadians(from.lat);
  const endLat = toRadians(to.lat);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(startLat) * Math.cos(endLat) * Math.sin(deltaLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
};

export const orderNearby = <T extends Locatable>(
  spots: readonly T[],
  viewer: GeoPoint,
): RankedSpot<T>[] =>
  spots
    .filter(hasCoordinates)
    .map((spot) => ({ spot, distanceKm: haversineKm(viewer, spot) }))
    .sort(
      (left, right) =>
        left.distanceKm - right.distanceKm || left.spot.id - right.spot.id,
    );

export const bucketKeyFor = (
  spot: Pick<Locatable, 'lat' | 'lng'>,
  cellSize = INSPIRATION_CELL_DEGREES,
): string => {
  if (typeof spot.lat !== 'number' || typeof spot.lng !== 'number') {
    return UNKNOWN_LOCATION_KEY;
  }
  if (!Number.isFinite(spot.lat) || !Number.isFinite(spot.lng)) {
    return UNKNOWN_LOCATION_KEY;
  }
  return `${Math.floor(spot.lat / cellSize)}:${Math.floor(spot.lng / cellSize)}`;
};

const hashSeed = (seed: number | string): number => {
  if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
  const text = String(seed);
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const mulberry32 = (seed: number | string): (() => number) => {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const shuffled = <T>(items: readonly T[], random: () => number): T[] => {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
};

const uniqueById = <T extends Locatable>(spots: readonly T[]): T[] => {
  const seen: Record<number, true> = {};
  const result: T[] = [];
  for (const spot of spots) {
    if (seen[spot.id]) continue;
    seen[spot.id] = true;
    result.push(spot);
  }
  return result;
};

/**
 * Inspiration groups located posts into coarse 0.5-degree cells, keeps a
 * separate explicit unknown-location bucket, shuffles buckets and posts from a
 * session seed, then interleaves one post per non-empty bucket per pass.
 * Re-running with the same seed and IDs reproduces the exact order.
 */
export const orderInspiration = <T extends Locatable>(
  spots: readonly T[],
  seed: number | string,
): T[] => {
  const buckets: Record<string, T[]> = {};
  for (const spot of uniqueById(spots)) {
    const key = bucketKeyFor(spot);
    (buckets[key] ??= []).push(spot);
  }

  const keys = shuffled(Object.keys(buckets).sort(), mulberry32(seed));
  const shuffledBuckets = keys.map((key) => ({
    key,
    posts: shuffled(buckets[key], mulberry32(`${seed}:${key}`)),
  }));

  const ordered: T[] = [];
  const longest = shuffledBuckets.reduce(
    (length, bucket) => Math.max(length, bucket.posts.length),
    0,
  );
  for (let round = 0; round < longest; round += 1) {
    for (const bucket of shuffledBuckets) {
      if (round < bucket.posts.length) ordered.push(bucket.posts[round]);
    }
  }
  return ordered;
};

export const buildAreaAnchors = <T extends Locatable>(
  spots: readonly T[],
  cellSize = INSPIRATION_CELL_DEGREES,
): AreaAnchor[] => {
  const sums: Record<string, { lat: number; lng: number; count: number }> = {};
  for (const spot of spots) {
    if (!hasCoordinates(spot)) continue;
    const key = `${Math.floor(spot.lat / cellSize)}:${Math.floor(spot.lng / cellSize)}`;
    const current = sums[key];
    if (current) {
      current.lat += spot.lat;
      current.lng += spot.lng;
      current.count += 1;
    } else {
      sums[key] = { lat: spot.lat, lng: spot.lng, count: 1 };
    }
  }

  return Object.entries(sums)
    .map(([key, value]) => {
      const lat = Math.round((value.lat / value.count) * 100) / 100;
      const lng = Math.round((value.lng / value.count) * 100) / 100;
      return {
        key,
        lat,
        lng,
        count: value.count,
        label: `Area near ${lat.toFixed(2)}, ${lng.toFixed(2)} · ${value.count} ${
          value.count === 1 ? 'photo' : 'photos'
        }`,
      };
    })
    .sort((left, right) => right.count - left.count || left.key.localeCompare(right.key));
};

export const formatDistanceKm = (distanceKm: number | null): string => {
  if (distanceKm === null || !Number.isFinite(distanceKm)) return '';
  if (distanceKm < 1) return 'under 1 km away';
  if (distanceKm < 10) return `${distanceKm.toFixed(1)} km away`;
  return `${Math.round(distanceKm).toLocaleString('en-US')} km away`;
};

export const isSparseNearby = (nearestKm: number | null): boolean =>
  nearestKm !== null && nearestKm > NEARBY_SPARSE_KM;

export const createSeed = (): number => {
  const buffer = new Uint32Array(1);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(buffer);
    return buffer[0] || Math.floor(Math.random() * 0xffffffff);
  }
  return Math.floor(Math.random() * 0xffffffff);
};
