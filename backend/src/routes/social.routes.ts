import { Router, RequestHandler } from 'express';
import {
  createSpotComment,
  deleteSpotComment,
  getSpotSocial,
  likeSpot,
  unlikeSpot,
} from '../controllers/social.controller';
import { authenticateOptionalToken, authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.get('/:spotId/social', authenticateOptionalToken as RequestHandler, getSpotSocial as RequestHandler);
router.post('/:spotId/likes', authenticateToken as RequestHandler, likeSpot as RequestHandler);
router.delete('/:spotId/likes', authenticateToken as RequestHandler, unlikeSpot as RequestHandler);
router.post('/:spotId/comments', authenticateToken as RequestHandler, createSpotComment as RequestHandler);
router.delete('/:spotId/comments/:commentId', authenticateToken as RequestHandler, deleteSpotComment as RequestHandler);

export default router;
