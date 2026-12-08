// /health, /options, /auth/*
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { ipLimit, signToken } from '../auth.js';
import { getDb } from '../db.js';
import { AppError } from '../errors.js';
import type { User } from '../types.js';

const phone = z.string().regex(/^\d{10}$/, 'Phone must be 10 digits');
const registerBody = z.object({
  name: z.string().trim().min(1).max(100),
  phone,
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  district: z.string().min(1).max(100),
});
const loginBody = z.object({ phone, password: z.string().min(1).max(72) });
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

export function publicRouter() {
  const router = Router();
  const limit = ipLimit(30, 60_000);

  router.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  router.get('/options', async (_req, res) => {
    const db = await getDb();
    const districts = await db.query('select name, state from districts order by state, name');
    const diseases = await db.query('select crop, disease from diseases order by crop, disease');
    res.json({ districts, diseases });
  });

  router.post('/auth/register', limit, async (req, res) => {
    const body = registerBody.parse(req.body);
    const db = await getDb();
    const [district] = await db.query('select 1 as x from districts where name = $1', [body.district]);
    if (!district) throw new AppError('VALIDATION', 'Unknown district');
    const hash = await bcrypt.hash(body.password, 10);
    const [user] = await db.query<User>(
      `insert into users (name, phone, password_hash, district) values ($1, $2, $3, $4)
       on conflict (phone) do nothing returning id, name, phone, district`,
      [body.name, body.phone, hash, body.district],
    );
    if (!user) throw new AppError('CONFLICT', 'This phone number is already registered');
    res.status(201).json({ token: signToken(user.id), user });
  });

  router.post('/auth/login', limit, async (req, res) => {
    const body = loginBody.parse(req.body);
    const db = await getDb();
    const [row] = await db.query('select id, name, phone, district, password_hash from users where phone = $1', [body.phone]);
    const ok = await bcrypt.compare(body.password, row?.password_hash ?? DUMMY_HASH);
    if (!row || !ok) throw new AppError('UNAUTHORIZED', 'Wrong phone number or password');
    const { password_hash: _hidden, ...user } = row;
    res.json({ token: signToken(user.id), user });
  });

  return router;
}
