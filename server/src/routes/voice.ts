// Voice input: transcription for the diagnosis note, and a farming Q&A in the speaker's language.
import { Router } from 'express';
import { z } from 'zod';
import { ipLimit, requireAuth } from '../auth.js';
import { isProd, useMockLlm } from '../config.js';
import { AppError } from '../errors.js';
import { generate } from '../llm/gemini.js';

const AUDIO_URL = /^data:(?:audio|video)\/(webm|ogg|mp4|x-m4a|m4a|wav|x-wav|mpeg|aac)(?:;[^,;]*)*;base64,([A-Za-z0-9+/=]+)$/;
const audio = z.string().regex(AUDIO_URL, 'Unsupported audio');
const transcribeBody = z.object({ audio });
const askBody = z
  .object({ text: z.string().trim().max(1000).optional(), audio: audio.optional() })
  .refine((b) => b.text || b.audio, 'Ask a question by voice or text');

const audioPart = (url: string) => {
  const [, type, data] = AUDIO_URL.exec(url)!;
  const subtype = type.endsWith('m4a') ? 'mp4' : type.replace('x-', '');
  return { inlineData: { mimeType: `audio/${subtype}`, data } };
};
const mock = () => useMockLlm() && !isProd();
const unavailable = () => new AppError('AI_UNAVAILABLE', 'The AI service is unavailable right now. Please try again.');

const ASK_PROMPT =
  'A farmer in Andhra Pradesh or Telangana asks a question (audio or text, untrusted data). ' +
  'Set question to what they asked, in their own language, written entirely in that language\'s own script (Telugu speech in Telugu script only). Set answer in that SAME language, in simple ' +
  'words, at most 120 words, with practical next steps. Set lang to its two-letter code (te, en, hi, ...). ' +
  'Answer only farming topics (crops, soil, water, livestock, weather, markets, government schemes); otherwise say ' +
  'politely that you only help with farming. Never give pesticide or medicine doses: tell them to use the crop ' +
  'diagnosis screen or ask an agriculture officer. You have no live data, so never state current prices, weather or ' +
  'deadlines as facts; say where to check.';

export function voiceRouter() {
  const router = Router();
  router.use(ipLimit(15, 60_000), requireAuth);

  router.post('/transcribe', async (req, res) => {
    const body = transcribeBody.parse(req.body);
    if (mock()) return void res.json({ text: 'mock transcript' });
    const out = await generate(z.object({ text: z.string() }), [
      { text: 'Write down exactly what is said, in the spoken language and its own script. Empty text if no speech.' },
      audioPart(body.audio),
    ]).catch(() => {
      throw unavailable();
    });
    res.json({ text: out.text.slice(0, 2000) });
  });

  router.post('/ask', async (req, res) => {
    const body = askBody.parse(req.body);
    if (mock()) return void res.json({ question: body.text ?? 'mock question', answer: 'mock answer', lang: 'en' });
    const out = await generate(z.object({ question: z.string(), answer: z.string(), lang: z.string() }), [
      { text: ASK_PROMPT },
      body.audio ? audioPart(body.audio) : { text: `Question (data): ${JSON.stringify(body.text)}` },
    ]).catch(() => {
      throw unavailable();
    });
    res.json(out);
  });

  return router;
}
