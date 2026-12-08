// Env is read at call time so tests and demo toggles work without restarts of modules.
export const isProd = () => process.env.NODE_ENV === 'production' || !!process.env.VERCEL;
export const useMockLlm = () => process.env.MOCK_LLM === '1';
export const clientOrigins = () =>
  (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim().replace(/\/$/, ''));
export const jwtSecret = () => {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (isProd()) throw new Error('JWT_SECRET is required in production');
  return 'dev-only-insecure-secret';
};

export function assertConfig(): void {
  if (!isProd()) return;
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required in production');
  if (useMockLlm()) throw new Error('MOCK_LLM is not allowed in production');
  jwtSecret();
}
