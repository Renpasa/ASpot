import { Router } from 'express';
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
import { optionalAuth } from '../middlewares/optional-auth.middleware';

const router = Router();

// Public reads. optionalAuth only adds likedByMe/isMine for signed-in readers.
router.get('/', optionalAuth as any, getSpots as any);
router.get('/:id', optionalAuth as any, getSpot as any);
router.get('/:id/comments', optionalAuth as any, listComments as any);

// Protected writes.
router.post('/', authenticateToken as any, createSpot as any);
router.put('/:id', authenticateToken as any, updateSpot as any);
router.delete('/:id', authenticateToken as any, deleteSpot as any);
router.post('/:id/like', authenticateToken as any, likeSpot as any);
router.delete('/:id/like', authenticateToken as any, unlikeSpot as any);
router.post('/:id/comments', authenticateToken as any, createComment as any);
router.delete('/:id/comments/:commentId', authenticateToken as any, deleteComment as any);

export default router;
