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

router.get('/', optionalAuth, getSpots);
router.get('/:id', optionalAuth, getSpot);
router.get('/:id/comments', optionalAuth, listComments);

router.post('/', authenticateToken, createSpot);
router.put('/:id', authenticateToken, updateSpot);
router.delete('/:id', authenticateToken, deleteSpot);
router.post('/:id/like', authenticateToken, likeSpot);
router.delete('/:id/like', authenticateToken, unlikeSpot);
router.post('/:id/comments', authenticateToken, createComment);
router.delete('/:id/comments/:commentId', authenticateToken, deleteComment);

export default router;
