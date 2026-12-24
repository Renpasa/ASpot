import { Request, Response } from 'express';
import { AuthRequest } from '../auth';
import { checkCreateSpot, checkUpdateSpot, parseSpotBounds } from './spot.rules';
import {
  createSpot as createSpotRecord,
  deleteSpotById,
  findSpot,
  findSpotWithAuthor,
  findSpotsInBounds,
  updateSpotById,
} from './spot.repository';

export const getSpots = async (req: Request, res: Response) => {
  try {
    const bounds = parseSpotBounds(req.query);

    const spots = await findSpotsInBounds(bounds);

    res.json(spots);
  } catch (error) {
    console.error('Error fetching spots:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getSpot = async (req: Request, res: Response) => {
  try {
    const spotId = parseInt(req.params.id as string);

    if (isNaN(spotId)) {
      return res.status(400).json({ error: 'Invalid spot ID' });
    }

    const spot = await findSpotWithAuthor(spotId);

    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    res.json(spot);
  } catch (error) {
    console.error('Error fetching spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const createSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const checked = checkCreateSpot(req.body);
    if (!checked.ok) {
      return res.status(checked.status).json({ error: checked.error });
    }

    const spot = await createSpotRecord(userId, checked.data);

    res.status(201).json(spot);
  } catch (error) {
    console.error('Error creating spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const updateSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const spotId = parseInt(req.params.id as string);

    if (isNaN(spotId)) {
        return res.status(400).json({ error: 'Invalid spot ID' });
    }

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const spot = await findSpot(spotId);

    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    if (spot.user_id !== userId) {
      return res.status(403).json({ error: 'Forbidden: You can only edit your own spots' });
    }

    const checked = checkUpdateSpot(req.body);
    if (!checked.ok) {
      return res.status(checked.status).json({ error: checked.error });
    }

    const updatedSpot = await updateSpotById(spotId, checked.data);

    res.json(updatedSpot);
  } catch (error) {
    console.error('Error updating spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const deleteSpot = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id;
    const spotId = parseInt(req.params.id as string);

    if (isNaN(spotId)) {
        return res.status(400).json({ error: 'Invalid spot ID' });
    }

    if (!userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const spot = await findSpot(spotId);

    if (!spot) {
      return res.status(404).json({ error: 'Spot not found' });
    }

    if (spot.user_id !== userId) {
      return res.status(403).json({ error: 'Forbidden: You can only delete your own spots' });
    }

    await deleteSpotById(spotId);

    res.status(204).send();
  } catch (error) {
    console.error('Error deleting spot:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
};
