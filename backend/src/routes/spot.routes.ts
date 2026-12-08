import { Router } from 'express';
import type { RequestHandler, Response } from 'express';
import {
  getSpots,
  getSpot,
  createSpot,
  updateSpot,
  deleteSpot,
} from '../controllers/spot.controller';
import {
  listComments,
  createComment,
  deleteComment,
  likeSpot,
  unlikeSpot,
} from '../controllers/social.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import type { AuthRequest } from '../middlewares/auth.middleware';
import { optionalAuth } from '../middlewares/optional-auth.middleware';

const router = Router();

type Controller = (req: AuthRequest, res: Response) => unknown;

// Express 5's RequestHandler narrows the request type. The controllers read
// validated body/params fields themselves.
const handle = (controller: Controller): RequestHandler => controller as unknown as RequestHandler;
const requireAuth = authenticateToken as unknown as RequestHandler;
const readOptionalAuth = optionalAuth as unknown as RequestHandler;

// Public reads. optionalAuth only adds likedByMe/isMine for signed-in readers.
router.get('/', readOptionalAuth, handle(getSpots));
router.get('/:id', readOptionalAuth, handle(getSpot));
router.get('/:id/comments', readOptionalAuth, handle(listComments));

// Protected writes.
router.post('/', requireAuth, handle(createSpot));
router.put('/:id', requireAuth, handle(updateSpot));
router.delete('/:id', requireAuth, handle(deleteSpot));
router.post('/:id/like', requireAuth, handle(likeSpot));
router.delete('/:id/like', requireAuth, handle(unlikeSpot));
router.post('/:id/comments', requireAuth, handle(createComment));
router.delete('/:id/comments/:commentId', requireAuth, handle(deleteComment));

export default router;
