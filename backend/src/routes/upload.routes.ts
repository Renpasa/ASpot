import { Router } from 'express';
import type { RequestHandler } from 'express';
import { uploadImage } from '../controllers/upload.controller';
import { authenticateToken } from '../middlewares/auth.middleware';

const router = Router();

// Uploading a photo requires login, same as creating a spot.
// authenticateToken narrows req to AuthRequest, which Express's RequestHandler
// typing cannot prove, hence the boundary cast (same pattern as spot.routes).
router.post('/', authenticateToken as unknown as RequestHandler, uploadImage);

export default router;
