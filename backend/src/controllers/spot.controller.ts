import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { isValidImageUrl } from '../utils/validation.util';
import { decodeBase64Image, sanitizeImage } from '../utils/image.util';
import {
  deleteMediaFile,
  newMediaKey,
  publicMediaUrl,
  readMediaFile,
  writeMediaFile,
} from '../utils/media.util';
import {
  optionalText,
  parseCoordinate,
  parseHashtags,
} from '../utils/text.util';
import { HttpError } from '../utils/http-error';

const spotInclude = {
  user: { select: { username: true } },
  _count: { select: { likes: true, comments: true } },
} as const;

type SpotRecord = Prisma.PhotoSpotGetPayload<{ include: typeof spotInclude }>;

interface SerializedSpot extends Omit<SpotRecord, '_count'> {
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  isOwner: boolean;
}

const serializeSpot = (
  spot: SpotRecord,
  viewerId: number | null,
  likedByMe: boolean,
): SerializedSpot => {
  const { _count, ...rest } = spot;
  return {
    ...rest,
    likeCount: _count?.likes ?? 0,
    commentCount: _count?.comments ?? 0,
    likedByMe,
    isOwner: viewerId !== null && rest.user_id === viewerId,
  };
};

const likedIdsFor = async (userId: number | null, spotIds: number[]): Promise<Record<number, true>> => {
  if (userId === null || spotIds.length === 0) return {};
  const rows = (await prisma.like.findMany({
    where: { user_id: userId, spot_id: { in: spotIds } },
    select: { spot_id: true },
  })) ?? [];
  const liked: Record<number, true> = {};
  for (const row of rows) liked[row.spot_id] = true;
  return liked;
};

const parseSpotId = (raw: unknown): number => {
  const id = typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(400, 'Invalid spot ID');
  }
  return id;
};

const nullableCoordinatePair = (
  body: Record<string, unknown>,
): { lat: number | null; lng: number | null } | null => {
  const latProvided = Object.prototype.hasOwnProperty.call(body, 'lat');
  const lngProvided = Object.prototype.hasOwnProperty.call(body, 'lng');
  if (!latProvided && !lngProvided) return null;
  if (latProvided !== lngProvided) {
    throw new HttpError(400, 'lat and lng must be provided together');
  }
  const latEmpty = body.lat === null || body.lat === undefined || body.lat === '';
  const lngEmpty = body.lng === null || body.lng === undefined || body.lng === '';
  if (latEmpty || lngEmpty) {
    if (latEmpty && lngEmpty) return { lat: null, lng: null };
    throw new HttpError(400, 'lat and lng must be provided together');
  }
  return {
    lat: parseCoordinate(body.lat, -90, 90, 'latitude'),
    lng: parseCoordinate(body.lng, -180, 180, 'longitude'),
  };
};

export const getSpots = async (req: AuthRequest, res: Response) => {
  try {
    const { ne_lat, sw_lat, ne_lng, sw_lng } = req.query;
    const whereClause: Prisma.PhotoSpotWhereInput = {};

    if (ne_lat && sw_lat && ne_lng && sw_lng) {
      const neLat = Number(ne_lat);
      const swLat = Number(sw_lat);
      const neLng = Number(ne_lng);
      const swLng = Number(sw_lng);
      if ([neLat, swLat, neLng, swLng].some((value) => !Number.isFinite(value))) {
        throw new HttpError(400, 'Invalid map bounds');
      }
      whereClause.lat = { lte: neLat, gte: swLat };
      whereClause.lng = { lte: neLng, gte: swLng };
    }

    const spots = await prisma.photoSpot.findMany({
      where: whereClause,
      include: spotInclude,
      orderBy: { id: 'asc' },
      take: 500,
    });
    const viewerId = req.user?.id ?? null;
    const liked = await likedIdsFor(viewerId, spots.map((spot) => spot.id));

    res.json(spots.map((spot) => serializeSpot(spot, viewerId, Boolean(liked[spot.id]))));
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error fetching spots:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getSpot = async (req: AuthRequest, res: Response) => {
  try {
    const spotId = parseSpotId(req.params.id);
    const spot = await prisma.photoSpot.findUnique({
      where: { id: spotId },
      include: spotInclude,
    });

    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    const viewerId = req.user?.id ?? null;
    const liked = await likedIdsFor(viewerId, [spot.id]);
    res.json(serializeSpot(spot, viewerId, Boolean(liked[spot.id])));
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error fetching spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

const createLegacyUrlSpot = async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id as number;
  const { place_id, lat, lng, title, photo_url, best_time, composition_tips } = req.body ?? {};

  if (lat === undefined || lng === undefined || !title || photo_url === undefined) {
    return res.status(400).json({ error: 'lat, lng, title, and photo_url are required' });
  }

  if (typeof title !== 'string') {
    return res.status(400).json({ error: 'title must be a string' });
  }

  const strippedTitle = title.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (strippedTitle === '') {
    return res.status(400).json({ error: 'title cannot be empty or whitespace only' });
  }

  const parsedLat = parseFloat(lat as string);
  const parsedLng = parseFloat(lng as string);
  if (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90) {
    return res.status(400).json({ error: 'Invalid latitude' });
  }
  if (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180) {
    return res.status(400).json({ error: 'Invalid longitude' });
  }
  if (!isValidImageUrl(photo_url)) {
    return res.status(400).json({
      error:
        'Please provide a valid image URL (must start with http/https and not be a non-image file type).',
    });
  }

  const spot = await prisma.photoSpot.create({
    data: {
      user_id: userId,
      place_id,
      lat: parsedLat,
      lng: parsedLng,
      title: strippedTitle,
      caption: optionalText(req.body?.caption, 'caption', 1000, true),
      hashtags: parseHashtags(req.body?.hashtags),
      photo_url,
      best_time,
      composition_tips,
    },
    include: spotInclude,
  });

  const liked = await likedIdsFor(userId, [spot.id]);
  return res.status(201).json(serializeSpot(spot, userId, Boolean(liked[spot.id])));
};

const createUploadedSpot = async (req: AuthRequest, res: Response) => {
  const userId = req.user?.id as number;
  const body = (req.body ?? {}) as Record<string, unknown>;

  const { bytes, declaredMime } = decodeBase64Image(body.photo_base64);
  const declared = typeof body.photo_mime === 'string' ? body.photo_mime : declaredMime;
  const image = sanitizeImage(bytes, declared);
  const coordinates = nullableCoordinatePair(body);

  const title = optionalText(body.title, 'title', 120);
  const caption = optionalText(body.caption, 'caption', 1000, true);
  const hashtags = parseHashtags(body.hashtags);
  const bestTime = optionalText(body.best_time, 'best_time', 100);
  const compositionTips = optionalText(body.composition_tips, 'composition_tips', 1000, true);
  const placeId = optionalText(body.place_id, 'place_id', 200);

  const mediaKey = newMediaKey(image.extension);
  await writeMediaFile(mediaKey, image.bytes);

  let spot: SpotRecord;
  try {
    spot = await prisma.photoSpot.create({
      data: {
        user_id: userId,
        place_id: placeId,
        lat: coordinates?.lat ?? null,
        lng: coordinates?.lng ?? null,
        title,
        caption,
        hashtags,
        photo_url: publicMediaUrl(mediaKey),
        media_key: mediaKey,
        mime_type: image.mimeType,
        best_time: bestTime,
        composition_tips: compositionTips,
      },
      include: spotInclude,
    });
  } catch (error) {
    // The file was written before the row. A failed insert must not leave any
    // publicly reachable orphan behind.
    await deleteMediaFile(mediaKey).catch((cleanupError) => {
      console.error('Failed to clean up media after DB error:', cleanupError);
    });
    throw error;
  }

  const liked = await likedIdsFor(userId, [spot.id]);
  return res.status(201).json(serializeSpot(spot, userId, Boolean(liked[spot.id])));
};

export const createSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (Object.prototype.hasOwnProperty.call(req.body ?? {}, 'photo_base64')) {
      return await createUploadedSpot(req, res);
    }
    return await createLegacyUrlSpot(req, res);
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error creating spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const updateSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const spotId = parseSpotId(req.params.id);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const spot = await prisma.photoSpot.findUnique({
      where: { id: spotId },
      select: { id: true, user_id: true },
    });
    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }
    if (spot.user_id !== userId) {
      return res.status(403).json({ error: 'Forbidden: You can only edit your own spots' });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const data: Prisma.PhotoSpotUncheckedUpdateInput = {};

    if (body.title !== undefined) {
      if (body.title === null) {
        data.title = null;
      } else {
        if (typeof body.title !== 'string') {
          return res.status(400).json({ error: 'title must be a string' });
        }
        const strippedTitle = body.title.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
        if (strippedTitle === '') {
          return res.status(400).json({ error: 'title cannot be empty or whitespace only' });
        }
        if (strippedTitle.length > 120) {
          return res.status(400).json({ error: 'title must be 120 characters or fewer' });
        }
        data.title = strippedTitle;
      }
    }
    if (body.caption !== undefined) data.caption = optionalText(body.caption, 'caption', 1000, true);
    if (body.hashtags !== undefined) data.hashtags = parseHashtags(body.hashtags);
    if (body.best_time !== undefined) data.best_time = optionalText(body.best_time, 'best_time', 100);
    if (body.composition_tips !== undefined) {
      data.composition_tips = optionalText(body.composition_tips, 'composition_tips', 1000, true);
    }
    if (body.place_id !== undefined) data.place_id = optionalText(body.place_id, 'place_id', 200);

    const coordinates = nullableCoordinatePair(body);
    if (coordinates) {
      data.lat = coordinates.lat;
      data.lng = coordinates.lng;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No editable fields provided' });
    }

    const updated = await prisma.photoSpot.update({
      where: { id: spotId },
      data,
      include: spotInclude,
    });
    const liked = await likedIdsFor(userId, [updated.id]);
    return res.json(serializeSpot(updated, userId, Boolean(liked[updated.id])));
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error updating spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const deleteSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const spotId = parseSpotId(req.params.id);
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const spot = await prisma.photoSpot.findUnique({
      where: { id: spotId },
      select: { id: true, user_id: true, media_key: true },
    });
    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }
    if (spot.user_id !== userId) {
      return res.status(403).json({ error: 'Forbidden: You can only delete your own spots' });
    }

    let mediaBackup: Buffer | null = null;
    if (spot.media_key) {
      try {
        mediaBackup = await readMediaFile(spot.media_key);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error;
        }
      }
      await deleteMediaFile(spot.media_key);
    }

    try {
      await prisma.photoSpot.delete({ where: { id: spotId } });
    } catch (error) {
      // Do not leave a published row pointing at a file we removed if the DB
      // delete loses a race. Restore the sanitized derivative best-effort.
      if (spot.media_key && mediaBackup) {
        await writeMediaFile(spot.media_key, mediaBackup).catch((restoreError) => {
          console.error('Failed to restore media after DB delete error:', restoreError);
        });
      }
      throw error;
    }
    return res.status(204).send();
  } catch (error) {
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: error.message });
    }
    console.error('Error deleting spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
