import { Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../db';
import { AuthRequest } from '../middlewares/auth.middleware';
import { HttpError } from '../utils/http-error';
import { enforceRateLimit } from '../utils/rate-limit.util';
import { requiredText } from '../utils/text.util';

const commentInclude = {
  user: { select: { username: true } },
} as const;

type CommentRecord = Prisma.CommentGetPayload<{ include: typeof commentInclude }>;

const parsePositiveId = (raw: unknown, field: string): number => {
  const id = typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(400, `Invalid ${field}`);
  }
  return id;
};

const parseLimit = (raw: unknown): number => {
  if (raw === undefined) return 20;
  const limit = typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new HttpError(400, 'limit must be between 1 and 50');
  }
  return limit;
};

const parseCursor = (raw: unknown): number | null => {
  if (raw === undefined || raw === '') return null;
  const cursor = typeof raw === 'string' ? Number(raw) : Number.NaN;
  if (!Number.isSafeInteger(cursor) || cursor <= 0) {
    throw new HttpError(400, 'Invalid cursor');
  }
  return cursor;
};

const serializeComment = (comment: CommentRecord, viewerId: number | null) => ({
  id: comment.id,
  spot_id: comment.spot_id,
  body: comment.body,
  created_at: comment.created_at,
  user: comment.user,
  isMine: viewerId !== null && comment.user_id === viewerId,
});

const ensureSpotExists = async (spotId: number): Promise<void> => {
  const spot = await prisma.photoSpot.findUnique({ where: { id: spotId }, select: { id: true } });
  if (!spot) throw new HttpError(404, 'Spot not found');
};

const replyError = (res: Response, error: unknown, message: string): Response => {
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: error.message });
  }
  console.error(message, error);
  return res.status(500).json({ error: 'Internal server error' });
};

export const listComments = async (req: AuthRequest, res: Response) => {
  try {
    const spotId = parsePositiveId(req.params.id, 'spot ID');
    const limit = parseLimit(req.query.limit);
    const cursor = parseCursor(req.query.cursor);
    await ensureSpotExists(spotId);

    const [rows, total] = await Promise.all([
      prisma.comment.findMany({
        where: { spot_id: spotId },
        include: commentInclude,
        orderBy: { id: 'asc' },
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      prisma.comment.count({ where: { spot_id: spotId } }),
    ]);

    const hasMore = rows.length > limit;
    const comments = hasMore ? rows.slice(0, limit) : rows;
    const viewerId = req.user?.id ?? null;
    res.json({
      comments: comments.map((comment) => serializeComment(comment, viewerId)),
      nextCursor: hasMore && comments.length > 0 ? comments[comments.length - 1].id : null,
      total,
    });
  } catch (error) {
    replyError(res, error, 'Error listing comments:');
  }
};

export const createComment = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const spotId = parsePositiveId(req.params.id, 'spot ID');
    await ensureSpotExists(spotId);
    enforceRateLimit(`comment:${userId}`, 30, 60_000);

    const body = requiredText(req.body?.body, 'comment', 500, true);
    const comment = await prisma.comment.create({
      data: { user_id: userId, spot_id: spotId, body },
      include: commentInclude,
    });
    res.status(201).json(serializeComment(comment, userId));
  } catch (error) {
    replyError(res, error, 'Error creating comment:');
  }
};

export const deleteComment = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const spotId = parsePositiveId(req.params.id, 'spot ID');
    const commentId = parsePositiveId(req.params.commentId, 'comment ID');

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, spot_id: true, user_id: true },
    });
    if (!comment || comment.spot_id !== spotId) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    if (comment.user_id !== userId) {
      return res.status(403).json({ error: 'Forbidden: You can only delete your own comments' });
    }

    await prisma.comment.delete({ where: { id: commentId } });
    res.status(204).send();
  } catch (error) {
    replyError(res, error, 'Error deleting comment:');
  }
};

export const likeSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const spotId = parsePositiveId(req.params.id, 'spot ID');
    await ensureSpotExists(spotId);
    enforceRateLimit(`like:${userId}`, 120, 60_000);

    await prisma.like.upsert({
      where: { user_id_spot_id: { user_id: userId, spot_id: spotId } },
      update: {},
      create: { user_id: userId, spot_id: spotId },
    });
    const likeCount = await prisma.like.count({ where: { spot_id: spotId } });
    res.json({ liked: true, likeCount });
  } catch (error) {
    replyError(res, error, 'Error liking spot:');
  }
};

export const unlikeSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const spotId = parsePositiveId(req.params.id, 'spot ID');
    await ensureSpotExists(spotId);
    enforceRateLimit(`like:${userId}`, 120, 60_000);

    await prisma.like.deleteMany({ where: { user_id: userId, spot_id: spotId } });
    const likeCount = await prisma.like.count({ where: { spot_id: spotId } });
    res.json({ liked: false, likeCount });
  } catch (error) {
    replyError(res, error, 'Error unliking spot:');
  }
};
