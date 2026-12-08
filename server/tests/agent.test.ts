import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getDb } from '../src/db.js';
import { createApp } from '../src/http.js';
import { calculateDosage } from '../src/tools/index.js';
import type { Run } from '../src/types.js';

const app = createApp();
let seq = 0;

function forecast() {
  const start = Math.ceil(Date.now() / 3600_000) * 3600;
  const time = Array.from({ length: 72 }, (_, i) => start + i * 3600);
  return { hourly: { time, precipitation_probability: time.map(() => 5), wind_speed_10m: time.map(() => 4) } };
}

beforeAll(async () => { await getDb(); });
afterAll(closeDb);
beforeEach(() => {
  delete process.env.SIMULATE_WEATHER_FAIL;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(forecast()))));
});

async function farmer() {
  const phone = String(9000000000 + seq++);
  const res = await request(app).post('/auth/register').send({ name: 'Ravi', phone, password: 'test-password-1', district: 'Guntur' });
  expect(res.status).toBe(201);
  expect(res.body.user.password_hash).toBeUndefined();
  return { authorization: `Bearer ${res.body.token}` };
}
type Auth = Awaited<ReturnType<typeof farmer>>;

async function create(auth: Auth, text: string): Promise<Run> {
  const res = await request(app).post('/runs').set(auth).send({ text, district: 'Guntur', acres: 2 });
  expect(res.status).toBe(201);
  return res.body.run;
}
async function post(auth: Auth, path: string): Promise<Run> {
  const res = await request(app).post(path).set(auth).send({});
  expect(res.status).toBe(200);
  return res.body.run;
}
async function drive(auth: Auth, id: string): Promise<Run> {
  for (let i = 0; i < 10; i++) {
    const run = await post(auth, `/runs/${id}/advance`);
    if (run.status !== 'running' && run.status !== 'planned') return run;
  }
  throw new Error('run did not settle');
}
async function planned(auth: Auth, text = 'my chilli leaves are curling') {
  const run = await create(auth, text);
  return post(auth, `/runs/${run.id}/plan`);
}
const escalations = async (runId: string) =>
  (await (await getDb()).query('select * from escalations where run_id = $1', [runId])).length;
const step = (run: Run, tool: string) => run.steps.find((s) => s.tool === tool)!;

describe('approval gate', () => {
  it('does not execute the high-risk step before approval, then executes it once', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    let run = await drive(auth, id);
    expect(run.status).toBe('awaiting_approval');
    const officer = step(run, 'notify_agri_officer');
    expect(officer).toMatchObject({ status: 'awaiting_approval', risk: 'high', attempts: 0, approvedAt: null });
    run = await post(auth, `/runs/${id}/advance`);
    expect(run.status).toBe('awaiting_approval');
    expect(await escalations(id)).toBe(0);

    await post(auth, `/runs/${id}/steps/${officer.id}/approve`);
    await Promise.all([post(auth, `/runs/${id}/advance`), post(auth, `/runs/${id}/advance`)]);
    run = await drive(auth, id);
    expect(run.status).toBe('completed');
    expect(step(run, 'notify_agri_officer')).toMatchObject({ status: 'done', attempts: 1 });
    expect(await escalations(id)).toBe(1);
    expect(run.report?.totalCost).toBe(880);
    expect(run.report?.sprayWindow).toBeTruthy();
    const again = await request(app).post(`/runs/${id}/steps/${officer.id}/approve`).set(auth).send({});
    expect(again.status).toBe(409);
  });

  it('sends nothing when rejected', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    const waiting = await drive(auth, id);
    await post(auth, `/runs/${id}/steps/${step(waiting, 'notify_agri_officer').id}/reject`);
    const run = await drive(auth, id);
    expect(run.status).toBe('completed');
    expect(step(run, 'notify_agri_officer').status).toBe('rejected');
    expect(run.report?.todo.join()).toContain('Officer not informed');
    expect(await escalations(id)).toBe(0);
  });

  it('gates even if the stored risk is tampered with', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    await (await getDb()).query(`update run_steps set risk = 'low' where run_id = $1`, [id]);
    expect((await drive(auth, id)).status).toBe('awaiting_approval');
    expect(await escalations(id)).toBe(0);
  });
});

describe('tools and failures', () => {
  it('calculate_dosage is exact and rejects bad input', () => {
    expect(calculateDosage({ dosePerAcre: 400, unit: 'ml', acres: 2.5, pricePerUnit: 1.1 }))
      .toEqual({ totalQuantity: 1000, unit: 'ml', estimatedCost: 1100, waterLitres: 500 });
    expect(() => calculateDosage({ dosePerAcre: 400, unit: 'ml', acres: 0, pricePerUnit: 1 })).toThrow();
  });

  it('runs two concurrent advances as one execution', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    await Promise.all([post(auth, `/runs/${id}/advance`), post(auth, `/runs/${id}/advance`)]);
    const run: Run = (await request(app).get(`/runs/${id}`).set(auth)).body.run;
    expect(run.trace.filter((t) => t.type === 'tool_call' && t.tool === 'lookup_treatment')).toHaveLength(1);
  });

  it('weather failure retries, falls back, replans and still completes', async () => {
    process.env.SIMULATE_WEATHER_FAIL = '1';
    const auth = await farmer();
    const { id } = await planned(auth);
    let run = await drive(auth, id);
    await post(auth, `/runs/${id}/steps/${step(run, 'notify_agri_officer').id}/approve`);
    run = await drive(auth, id);
    expect(run.status).toBe('completed');
    expect(step(run, 'get_spray_window')).toMatchObject({ status: 'failed', attempts: 2, output: { available: false } });
    const types = run.trace.map((t) => t.type);
    expect(types).toEqual(expect.arrayContaining(['retry', 'error', 'replan', 'report']));
    expect(step(run, 'calculate_dosage').status).toBe('done');
    expect(run.report?.sprayWindow).toBeNull();
  });

  it('unknown disease asks for clarification, then plans the officer', async () => {
    const auth = await farmer();
    const created = await create(auth, 'something wrong');
    expect(created.status).toBe('needs_clarification');
    expect(created.understood.question).toBeTruthy();
    await request(app).patch(`/runs/${created.id}/understood`).set(auth)
      .send({ crop: 'cotton', disease: 'unknown', symptoms: ['holes'], district: 'Guntur', acres: 1 }).expect(200);
    const plan = await post(auth, `/runs/${created.id}/plan`);
    expect(step(plan, 'notify_agri_officer')).toBeTruthy();
    const run = await drive(auth, created.id);
    expect(step(run, 'calculate_dosage').status).toBe('skipped');
    expect(run.status).toBe('awaiting_approval');
  });

  it('adds the officer step when the treatment row is missing', async () => {
    const auth = await farmer();
    const created = await create(auth, 'groundnut rust'); // medium severity
    const plan = await post(auth, `/runs/${created.id}/plan`);
    // Farmer's plan without an officer step, and no database row.
    const db = await getDb();
    await db.query(`delete from run_steps where run_id = $1 and tool = 'notify_agri_officer'`, [plan.id]);
    await db.query(`delete from diseases where crop = 'groundnut' and disease = 'rust'`);
    const run = await drive(auth, plan.id);
    expect(step(run, 'lookup_treatment').output).toEqual({ found: false });
    expect(step(run, 'notify_agri_officer').status).toBe('awaiting_approval');
  });
});

describe('access control', () => {
  it("hides other users' runs on every run route", async () => {
    const owner = await farmer();
    const other = await farmer();
    const plan = await planned(owner);
    const base = `/runs/${plan.id}`;
    const sid = plan.steps[0].id;
    const attempts = [
      request(app).get(base),
      request(app).patch(`${base}/understood`).send({}),
      request(app).post(`${base}/plan`),
      request(app).patch(`${base}/plan`).send({ skipStepIds: [] }),
      request(app).post(`${base}/advance`),
      request(app).post(`${base}/steps/${sid}/approve`),
      request(app).post(`${base}/steps/${sid}/reject`),
      request(app).post(`${base}/cancel`),
      request(app).post(`${base}/rerun`),
    ];
    for (const attempt of attempts) {
      const res = await attempt.set(other);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    }
    expect((await request(app).get('/runs').set(other)).body.runs).toEqual([]);
    expect((await request(app).get(base)).status).toBe(401);
  });
});
