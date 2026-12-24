import { Router } from 'express';
import { getSpots, getSpot, createSpot, updateSpot, deleteSpot } from '../controllers/spot.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

router.get('/', getSpots);
router.get('/:id', getSpot);

router.post('/', authenticateToken, createSpot);
router.put('/:id', authenticateToken, updateSpot);
router.delete('/:id', authenticateToken, deleteSpot);

export default router;
