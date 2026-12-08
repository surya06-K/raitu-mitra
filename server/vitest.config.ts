import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], env: { NODE_ENV: 'test', MOCK_LLM: '1', DATABASE_URL: '' }, testTimeout: 20_000, hookTimeout: 30_000 },
});
