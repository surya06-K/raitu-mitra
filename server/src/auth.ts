import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { jwtSecret } from './config.js';
import { getDb } from './db.js';
import { AppError } from './errors.js';
import type { User } from './types.js';

export const signToken = (userId: string) =>
  jwt.sign({}, jwtSecret(), { subject: userId, expiresIn: '7d', algorithm: 'HS256' });

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  let userId: string | undefined;
  try {
    if (token) userId = (jwt.verify(token, jwtSecret(), { algorithms: ['HS256'] }) as jwt.JwtPayload).sub;
  } catch {
    userId = undefined;
  }
  if (!userId) throw new AppError('UNAUTHORIZED', 'Please log in');
  const db = await getDb();
  const [user] = await db.query<User>('select id, name, phone, district from users where id = $1', [userId]);
  if (!user) throw new AppError('UNAUTHORIZED', 'Please log in');
  res.locals.user = user;
  next();
}

/** Per-IP, per-instance limit (best effort on serverless). */
export function ipLimit(max: number, windowMs: number) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    if (hits.size > 5000) hits.clear();
    const key = req.ip ?? 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.reset < now) hits.set(key, (entry = { n: 0, reset: now + windowMs }));
    if (++entry.n > max) throw new AppError('RATE_LIMITED', 'Too many attempts. Wait a minute and try again.');
    next();
  };
}
