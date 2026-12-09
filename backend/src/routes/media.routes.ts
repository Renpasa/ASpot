import { Router } from 'express';
import prisma from '../db';
import { isSafeMediaKey, mediaTypeForKey, readMediaFile } from '../utils/media.util';

const router = Router();

/**
 * Serves sanitized media only while it belongs to a published PhotoSpot row.
 * Keys are fixed-format random IDs, so callers cannot ask for arbitrary paths.
 * Responses are never cached: deleting the row must revoke the image even when
 * a browser has already fetched it.
 */
router.get('/:key', async (req, res) => {
  const key = req.params.key;
  if (!isSafeMediaKey(key)) {
    return res.status(404).json({ error: 'Media not found' });
  }

  try {
    const spot = await prisma.photoSpot.findUnique({
      where: { media_key: key },
      select: { mime_type: true },
    });
    if (!spot) {
      return res.status(404).json({ error: 'Media not found' });
    }

    const bytes = await readMediaFile(key);
    res.setHeader(
      'Content-Type',
      spot.mime_type || mediaTypeForKey(key) || 'application/octet-stream',
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    return res.send(bytes);
  } catch (error) {
    console.error('Error serving media:', error);
    return res.status(404).json({ error: 'Media not found' });
  }
});

export default router;
