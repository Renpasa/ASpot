import { Response } from 'express';
import prisma from '../db';
import { AuthRequest } from '../middlewares/auth.middleware';

const COMMENT_MAX_LENGTH = 1000;
const COMMENT_PAGE_SIZE = 20;

type CommentWithAuthor = {
  id: number;
  content: string;
  created_at: Date;
  user: { id: number; username: string };
};

const parsePositiveId = (value: unknown): number | null => {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
};

const actorId = (req: AuthRequest): number | null => {
  const id = req.user?.id;
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id <= 0) return null;
  return id;
};

const spotExists = async (spotId: number): Promise<boolean> => Boolean(
  await prisma.photoSpot.findUnique({ where: { id: spotId }, select: { id: true } }),
);

const toPublicComment = ({ id, content, created_at, user }: CommentWithAuthor) => ({
  id,
  content,
  created_at,
  author: { id: user.id, username: user.username },
});

const respondWithFailure = (res: Response, action: string, error: unknown) => {
  const errorName = error instanceof Error ? error.name : 'UnknownError';
  console.error(`${action} failed (${errorName})`);
  return res.status(500).json({ error: 'Internal server error' });
};

export const getSpotSocial = async (req: AuthRequest, res: Response) => {
  const spotId = parsePositiveId(req.params.spotId);
  if (spotId === null) return res.status(400).json({ error: 'Invalid spot ID' });

  const cursor = req.query.cursor === undefined ? null : parsePositiveId(req.query.cursor);
  if (req.query.cursor !== undefined && cursor === null) {
    return res.status(400).json({ error: 'Invalid comment cursor' });
  }

  try {
    if (!await spotExists(spotId)) return res.status(404).json({ error: 'Spot not found' });

    const viewerId = actorId(req);
    const [likeCount, viewerLike, comments] = await Promise.all([
      prisma.spotLike.count({ where: { photo_spot_id: spotId } }),
      viewerId === null
        ? Promise.resolve(null)
        : prisma.spotLike.findUnique({
          where: { user_id_photo_spot_id: { user_id: viewerId, photo_spot_id: spotId } },
          select: { id: true },
        }),
      prisma.comment.findMany({
        where: { photo_spot_id: spotId, ...(cursor === null ? {} : { id: { lt: cursor } }) },
        orderBy: { id: 'desc' },
        take: COMMENT_PAGE_SIZE + 1,
        select: {
          id: true,
          content: true,
          created_at: true,
          user: { select: { id: true, username: true } },
        },
      }),
    ]);

    const page = comments.slice(0, COMMENT_PAGE_SIZE);
    return res.json({
      likeCount,
      likedByMe: viewerLike !== null,
      comments: page.map(toPublicComment),
      nextCursor: comments.length > COMMENT_PAGE_SIZE ? page[page.length - 1].id : null,
    });
  } catch (error) {
    return respondWithFailure(res, 'Loading spot social data', error);
  }
};

export const likeSpot = async (req: AuthRequest, res: Response) => {
  const spotId = parsePositiveId(req.params.spotId);
  if (spotId === null) return res.status(400).json({ error: 'Invalid spot ID' });

  const userId = actorId(req);
  if (userId === null) return res.status(403).json({ error: 'Invalid authenticated user' });

  try {
    if (!await spotExists(spotId)) return res.status(404).json({ error: 'Spot not found' });

    await prisma.spotLike.upsert({
      where: { user_id_photo_spot_id: { user_id: userId, photo_spot_id: spotId } },
      update: {},
      create: { user_id: userId, photo_spot_id: spotId },
    });
    const likeCount = await prisma.spotLike.count({ where: { photo_spot_id: spotId } });
    return res.json({ liked: true, likeCount });
  } catch (error) {
    return respondWithFailure(res, 'Liking photo spot', error);
  }
};

export const unlikeSpot = async (req: AuthRequest, res: Response) => {
  const spotId = parsePositiveId(req.params.spotId);
  if (spotId === null) return res.status(400).json({ error: 'Invalid spot ID' });

  const userId = actorId(req);
  if (userId === null) return res.status(403).json({ error: 'Invalid authenticated user' });

  try {
    if (!await spotExists(spotId)) return res.status(404).json({ error: 'Spot not found' });

    await prisma.spotLike.deleteMany({ where: { user_id: userId, photo_spot_id: spotId } });
    const likeCount = await prisma.spotLike.count({ where: { photo_spot_id: spotId } });
    return res.json({ liked: false, likeCount });
  } catch (error) {
    return respondWithFailure(res, 'Unliking photo spot', error);
  }
};

export const createSpotComment = async (req: AuthRequest, res: Response) => {
  const spotId = parsePositiveId(req.params.spotId);
  if (spotId === null) return res.status(400).json({ error: 'Invalid spot ID' });

  const userId = actorId(req);
  if (userId === null) return res.status(403).json({ error: 'Invalid authenticated user' });

  const body: unknown = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Comment content is required' });
  }

  const rawContent = 'content' in body ? body.content : undefined;
  if (typeof rawContent !== 'string') {
    return res.status(400).json({ error: 'Comment content must be text' });
  }

  const content = rawContent.trim();
  if (content.length === 0 || content.length > COMMENT_MAX_LENGTH) {
    return res.status(400).json({ error: `Comment must be 1-${COMMENT_MAX_LENGTH} characters` });
  }

  try {
    if (!await spotExists(spotId)) return res.status(404).json({ error: 'Spot not found' });

    const comment = await prisma.comment.create({
      data: { content, user_id: userId, photo_spot_id: spotId },
      select: {
        id: true,
        content: true,
        created_at: true,
        user: { select: { id: true, username: true } },
      },
    });
    return res.status(201).json(toPublicComment(comment));
  } catch (error) {
    return respondWithFailure(res, 'Creating spot comment', error);
  }
};

export const deleteSpotComment = async (req: AuthRequest, res: Response) => {
  const spotId = parsePositiveId(req.params.spotId);
  const commentId = parsePositiveId(req.params.commentId);
  if (spotId === null || commentId === null) {
    return res.status(400).json({ error: 'Invalid spot or comment ID' });
  }

  const userId = actorId(req);
  if (userId === null) return res.status(403).json({ error: 'Invalid authenticated user' });

  try {
    if (!await spotExists(spotId)) return res.status(404).json({ error: 'Spot not found' });

    const comment = await prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, photo_spot_id: true, user_id: true },
    });
    if (!comment || comment.photo_spot_id !== spotId) {
      return res.status(404).json({ error: 'Comment not found' });
    }
    if (comment.user_id !== userId) {
      return res.status(403).json({ error: 'You can only delete your own comments' });
    }

    await prisma.comment.deleteMany({ where: { id: commentId, photo_spot_id: spotId, user_id: userId } });
    return res.status(204).send();
  } catch (error) {
    return respondWithFailure(res, 'Deleting spot comment', error);
  }
};
