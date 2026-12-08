// Entry point. Vercel's Express preset imports the default export; locally we listen.
import type { Express } from 'express';
import { assertConfig } from './config.js';
import { getDb } from './db.js';
import { createApp } from './http.js';

if (!process.env.VERCEL) {
  try { process.loadEnvFile(); } catch { /* no .env file */ }
}
assertConfig();
const app: Express = createApp();

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT) || 4000;
  // Fail fast, and load PGlite before the first request.
  getDb()
    .then(() => app.listen(port, () => console.log(`Raitu Mitra API on http://localhost:${port}`)))
    .catch((e) => {
      console.error('startup failed:', e instanceof Error ? e.message : e);
      process.exit(1);
    });
}

export default app;
