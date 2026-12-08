import { isProd, useMockLlm } from '../config.js';
import { geminiLlm } from './gemini.js';
import { mockLlm } from './mock.js';
import type { Llm } from './types.js';

export const getLlm = (): Llm => (useMockLlm() && !isProd() ? mockLlm : geminiLlm);
