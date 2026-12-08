import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { getDb, type Db } from '../db.js';
import { AppError } from '../errors.js';
import { getLlm } from '../llm/index.js';
import type { Understanding } from '../llm/types.js';
import { advanceRun, cancelRun, decideStep, planRun, skipSteps } from '../runs/orchestrator.js';
import { addTrace, fillRun, listRuns, loadRun, ownedRun, releaseRun, reserveRun } from '../runs/store.js';
import { clip, CROPS, type DiseasePair, type Understood, type User } from '../types.js';

const acres = z.number().positive().max(100);
const createBody = z
  .object({
    text: z.string().trim().max(2000).default(''),
    image: z
      .string()
      .max(2_900_000)
      .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/, 'Image must be a base64 jpeg, png or webp data URL')
      .optional(),
    district: z.string().min(1).max(100),
    acres,
  })
  .refine((b) => b.text || b.image, 'Add a photo or describe the problem');
const understoodBody = z.object({
  crop: z.enum(CROPS),
  disease: z.string().min(1).max(100),
  symptoms: z.array(z.string().max(300)).max(20),
  district: z.string().min(1).max(100),
  acres,
});
const skipBody = z.object({ skipStepIds: z.array(z.uuid()).max(20) });
const pageQuery = z.coerce.number().int().min(1).max(10_000).default(1);

const me = (res: Response) => res.locals.user as User;
function param(req: Request, name: 'id' | 'stepId'): string {
  const parsed = z.uuid().safeParse(req.params[name]);
  if (!parsed.success) throw new AppError('NOT_FOUND', 'Not found');
  return parsed.data;
}

async function assertDistrict(db: Db, name: string) {
  const [row] = await db.query('select 1 as x from districts where name = $1', [name]);
  if (!row) throw new AppError('VALIDATION', 'Unknown district');
}
const diseasePairs = (db: Db) => db.query<DiseasePair>('select crop, disease from diseases order by crop, disease');

/** Never trust the AI: unknown pairs become 'unknown', district and acres come from the farmer. */
function toUnderstood(ai: Understanding, allowed: DiseasePair[], district: string, area: number): Understood {
  const disease = allowed.some((p) => p.crop === ai.crop && p.disease === ai.disease) ? ai.disease : 'unknown';
  const confidence = Math.min(1, Math.max(0, ai.confidence));
  const needsClarification = confidence < 0.6 || ai.crop === 'unknown' || disease === 'unknown';
  return {
    crop: ai.crop,
    disease,
    symptoms: ai.symptoms.slice(0, 20).map((s) => clip(s, 300)),
    confidence,
    severity: ai.severity,
    needsClarification,
    question: needsClarification
      ? clip(ai.question ?? '', 500) ||
        'పంట పేరు, లక్షణాలు నిర్ధారించండి. / Please confirm the crop and describe the symptoms, or send a clearer photo.'
      : null,
    district,
    acres: area,
  };
}

export function runsRouter() {
  const router = Router();
  router.use(requireAuth);

  router.post('/', async (req, res) => {
    const body = createBody.parse(req.body);
    const db = await getDb();
    await assertDistrict(db, body.district);
    const allowed = await diseasePairs(db);
    const [, mimeType, data] = body.image?.match(/^data:([^;]+);base64,(.+)$/) ?? [];

    const id = await reserveRun(db, me(res).id);
    const started = Date.now();
    let ai: Understanding;
    try {
      ai = await getLlm().understand({ text: body.text, image: data ? { mimeType, data } : undefined, allowed });
    } catch (e) {
      // A farmer should not lose quota to an AI outage.
      await releaseRun(db, id);
      console.error('understand failed:', e instanceof Error ? e.message.slice(0, 200) : 'unknown');
      throw new AppError('AI_UNAVAILABLE', 'The AI service is unavailable right now. Please try again.');
    }
    const understood = toUnderstood(ai, allowed, body.district, body.acres);
    await fillRun(db, id, {
      status: understood.needsClarification ? 'needs_clarification' : 'understood',
      inputText: body.text,
      hadImage: !!body.image,
      understood,
    });
    await addTrace(db, id, 'understand', {
      message: understood.needsClarification
        ? 'Not sure enough: asking you to confirm'
        : `Understood: ${understood.crop} / ${understood.disease} (${Math.round(understood.confidence * 100)}%)`,
      output: understood,
      durationMs: Date.now() - started,
    });
    res.status(201).json({ run: await loadRun(db, id, me(res).id) });
  });

  router.get('/', async (req, res) => {
    res.json(await listRuns(await getDb(), me(res).id, pageQuery.parse(req.query.page)));
  });

  router.get('/:id', async (req, res) => {
    res.json({ run: await loadRun(await getDb(), param(req, 'id'), me(res).id) });
  });

  router.patch('/:id/understood', async (req, res) => {
    const id = param(req, 'id');
    const db = await getDb();
    const row = await ownedRun(db, id, me(res).id);
    const body = understoodBody.parse(req.body);
    await assertDistrict(db, body.district);
    if (body.disease !== 'unknown') {
      const allowed = await diseasePairs(db);
      if (!allowed.some((p) => p.crop === body.crop && p.disease === body.disease)) {
        throw new AppError('VALIDATION', 'That disease is not listed for this crop');
      }
    }
    const understood: Understood = {
      ...body,
      severity: (row.understood as Understood).severity,
      confidence: 1,
      needsClarification: false,
      question: null,
    };
    const updated = await db.query(
      `with u as (
         update runs set understood = $2::jsonb, status = 'understood', updated_at = now()
         where id = $1 and status in ('needs_clarification','understood','planned') returning id
       ), d as (delete from run_steps where run_id in (select id from u))
       select id from u`,
      [id, JSON.stringify(understood)],
    );
    if (!updated.length) throw new AppError('CONFLICT', 'The diagnosis can no longer be edited');
    await addTrace(db, id, 'understand', { message: `You confirmed: ${body.crop} / ${body.disease}`, output: understood });
    res.json({ run: await loadRun(db, id, me(res).id) });
  });

  router.post('/:id/plan', async (req, res) => {
    res.json({ run: await planRun(await getDb(), param(req, 'id'), me(res).id) });
  });

  router.patch('/:id/plan', async (req, res) => {
    const id = param(req, 'id');
    const db = await getDb();
    await ownedRun(db, id, me(res).id);
    const { skipStepIds } = skipBody.parse(req.body);
    res.json({ run: await skipSteps(db, id, me(res).id, skipStepIds) });
  });

  router.post('/:id/advance', async (req, res) => {
    res.json({ run: await advanceRun(await getDb(), param(req, 'id'), me(res)) });
  });

  for (const action of ['approve', 'reject'] as const) {
    router.post(`/:id/steps/:stepId/${action}`, async (req, res) => {
      const run = await decideStep(await getDb(), param(req, 'id'), param(req, 'stepId'), me(res).id, action === 'approve');
      res.json({ run });
    });
  }

  router.post('/:id/cancel', async (req, res) => {
    res.json({ run: await cancelRun(await getDb(), param(req, 'id'), me(res).id) });
  });

  router.post('/:id/rerun', async (req, res) => {
    const db = await getDb();
    const row = await ownedRun(db, param(req, 'id'), me(res).id);
    const understood: Understood = { ...row.understood, needsClarification: false, question: null };
    const id = await reserveRun(db, me(res).id);
    await fillRun(db, id, {
      status: 'understood', inputText: row.input_text, hadImage: row.had_image, understood,
    });
    await addTrace(db, id, 'understand', { message: 'Copied from an earlier diagnosis', output: understood });
    res.status(201).json({ run: await loadRun(db, id, me(res).id) });
  });

  return router;
}
