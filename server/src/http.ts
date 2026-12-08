// Express app factory (kept apart from index.ts so tests never listen on a port).
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import { z } from 'zod';
import { clientOrigins } from './config.js';
import { AppError } from './errors.js';
import { publicRouter } from './routes/public.js';
import { runsRouter } from './routes/runs.js';
import { voiceRouter } from './routes/voice.js';
import { clip } from './types.js';

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let error: AppError;
  if (err instanceof AppError) error = err;
  else if (err instanceof z.ZodError) {
    const issue = err.issues[0];
    error = new AppError('VALIDATION', `${issue.path.join('.') || 'request'}: ${issue.message}`);
  } else if (typeof err?.type === 'string' && err.status < 500) {
    error = new AppError('VALIDATION', err.type === 'entity.too.large' ? 'Request is too large' : 'Invalid request body');
  } else {
    console.error('unhandled error:', err instanceof Error ? err.message : 'unknown');
    error = new AppError('INTERNAL', 'Something went wrong');
  }
  res.status(error.status).json({ error: { code: error.code, message: error.message } });
};

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Security headers for a JSON-only API.
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
      'X-Content-Type-Options': 'nosniff',
    });
    next();
  });
  app.use(cors({ origin: clientOrigins() }));
  app.use(
    express.json({
      limit: '3mb',
      reviver: (_key, v) => (typeof v === 'string' ? clip(v, v.length) : v),
    }),
  );
  app.use(publicRouter());
  app.use('/runs', runsRouter());
  app.use('/voice', voiceRouter());
  app.use(() => {
    throw new AppError('NOT_FOUND', 'Not found');
  });
  app.use(errorHandler);
  return app;
}
