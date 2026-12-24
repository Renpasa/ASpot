import prisma from '../../shared/db';
import type { SpotBounds, SpotCreateData, SpotUpdateData } from './spot.rules';

export function findSpotsInBounds(bounds: SpotBounds | null) {
  let whereClause = {};

  if (bounds) {
    whereClause = {
      lat: {
        lte: bounds.maxLat,
        gte: bounds.minLat,
      },
      lng: {
        lte: bounds.maxLng,
        gte: bounds.minLng,
      },
    };
  }

  return prisma.photoSpot.findMany({
    where: whereClause,
    include: {
      user: {
        select: { username: true },
      },
    },
  });
}

export function findSpotWithAuthor(id: number) {
  return prisma.photoSpot.findUnique({
    where: { id },
    include: {
      user: {
        select: { username: true },
      },
    },
  });
}

export function findSpot(id: number) {
  return prisma.photoSpot.findUnique({ where: { id } });
}

export function createSpot(userId: number, data: SpotCreateData) {
  return prisma.photoSpot.create({
    data: {
      user_id: userId,
      place_id: data.place_id,
      lat: data.lat,
      lng: data.lng,
      title: data.title,
      photo_url: data.photo_url,
      best_time: data.best_time,
      composition_tips: data.composition_tips,
    },
    include: {
      user: {
        select: { username: true },
      },
    },
  });
}

export function updateSpotById(id: number, data: SpotUpdateData) {
  return prisma.photoSpot.update({
    where: { id },
    data,
  });
}

export function deleteSpotById(id: number) {
  return prisma.photoSpot.delete({ where: { id } });
}
