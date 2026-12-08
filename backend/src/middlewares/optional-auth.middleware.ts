import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { AuthRequest } from './auth.middleware';

/**
 * Reads a bearer token when present but never rejects the request. Public
 * reads use it only to add viewer-specific flags such as likedByMe/isMine.
 */
export const optionalAuth = (req: Request, _res: Response, next: NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return next();

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('FATAL: JWT_SECRET environment variable is not set. Refusing to start.');
  }

  jwt.verify(token, secret, (err, payload) => {
    if (!err && payload && typeof payload === 'object') {
      const user = payload as { id?: unknown; username?: unknown };
      if (typeof user.id === 'number' && typeof user.username === 'string') {
        (req as AuthRequest).user = { id: user.id, username: user.username };
      }
    }
    next();
  });
};
