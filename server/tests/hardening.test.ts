// Races are made deterministic by running a second request just before a chosen SQL statement.
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb, getDb } from '../src/db.js';
import { createApp } from '../src/http.js';
import { mockLlm } from '../src/llm/mock.js';
import type { Run } from '../src/types.js';

const app = createApp();
let seq = 0;

beforeAll(async () => { await getDb(); });
afterAll(closeDb);
beforeEach(() => {
  delete process.env.SIMULATE_WEATHER_FAIL;
  const start = Math.ceil(Date.now() / 3600_000) * 3600;
  const time = Array.from({ length: 72 }, (_, i) => start + i * 3600);
  const body = { hourly: { time, precipitation_probability: time.map(() => 5), wind_speed_10m: time.map(() => 4) } };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))));
});
afterEach(() => { vi.restoreAllMocks(); });

async function farmer() {
  const phone = String(8000000000 + seq++);
  const res = await request(app).post('/auth/register').send({ name: 'Ravi', phone, password: 'test-password-1', district: 'Guntur' });
  return { authorization: `Bearer ${res.body.token}` };
}
type Auth = Awaited<ReturnType<typeof farmer>>;
const input = { text: 'my chilli leaves are curling', district: 'Guntur', acres: 2 };
const send = (auth: Auth, path: string, body: object = {}) => request(app).post(path).set(auth).send(body);
const get = async (auth: Auth, id: string): Promise<Run> => (await request(app).get(`/runs/${id}`).set(auth)).body.run;
async function planned(auth: Auth) {
  const { id } = (await send(auth, '/runs', input)).body.run;
  return (await send(auth, `/runs/${id}/plan`)).body.run as Run;
}
async function drive(auth: Auth, id: string) {
  for (let i = 0; i < 10; i++) {
    const { run } = (await send(auth, `/runs/${id}/advance`)).body;
    if (run.status !== 'running' && run.status !== 'planned') return run as Run;
  }
  throw new Error('run did not settle');
}
async function toApproved(auth: Auth) {
  const { id } = await planned(auth);
  const officer = (await drive(auth, id)).steps.find((s) => s.tool === 'notify_agri_officer')!;
  await send(auth, `/runs/${id}/steps/${officer.id}/approve`);
  return { id, officer };
}
/** Runs `action` once, just before the first query matching `pattern`. */
async function interleave(pattern: RegExp, action: () => Promise<unknown>) {
  const db = await getDb();
  const original = db.query.bind(db);
  let fired = false;
  vi.spyOn(db, 'query').mockImplementation(async (sql: string, params?: unknown[]) => {
    if (!fired && pattern.test(sql)) {
      fired = true;
      await action();
    }
    return original(sql, params) as Promise<never[]>;
  });
}
const escalations = async (runId: string) =>
  (await (await getDb()).query('select 1 from escalations where run_id = $1', [runId])).length;

describe('races', () => {
  it('does not execute a step claimed after cancel', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    await interleave(/set status = 'running', started_at/, () => send(auth, `/runs/${id}/cancel`));
    await send(auth, `/runs/${id}/advance`);
    const run = await get(auth, id);
    expect(run.status).toBe('cancelled');
    expect(run.trace.some((t) => t.type === 'tool_call')).toBe(false);
  });

  it('does not notify the officer when cancelled mid-step', async () => {
    const auth = await farmer();
    const { id } = await toApproved(auth);
    await interleave(/insert into escalations/, () => send(auth, `/runs/${id}/cancel`));
    await send(auth, `/runs/${id}/advance`);
    expect(await escalations(id)).toBe(0);
    expect((await get(auth, id)).status).toBe('cancelled');
  });

  it('a stale advance cannot re-gate an approved step', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    for (let i = 0; i < 3; i++) await send(auth, `/runs/${id}/advance`);
    await interleave(/set status = 'awaiting_approval'/, () => toApprovedFrom(auth, id));
    await send(auth, `/runs/${id}/advance`);
    const run = await get(auth, id);
    expect(run.status).toBe('running');
    expect(run.steps.at(-1)).toMatchObject({ status: 'pending', approvedAt: expect.any(String) });
  });

  it('cannot complete a run while another advance is still replanning', async () => {
    const auth = await farmer();
    const { id } = await planned(auth);
    await (await getDb()).query(`delete from run_steps where run_id = $1 and idx > 1`, [id]);
    await send(auth, `/runs/${id}/advance`);
    process.env.SIMULATE_WEATHER_FAIL = '1';
    await interleave(/replan_count = replan_count \+ 1/, () => send(auth, `/runs/${id}/advance`));
    await send(auth, `/runs/${id}/advance`);
    const run = await get(auth, id);
    expect(run.status).toBe('running');
    expect(run.steps.at(-1)).toMatchObject({ tool: 'notify_agri_officer', status: 'pending' });
  });

  it('rejects a plan edit that loses the race with advance', async () => {
    const auth = await farmer();
    const { id, steps } = await planned(auth);
    await interleave(/then 'skipped' else 'pending'/, () => send(auth, `/runs/${id}/advance`));
    const res = await request(app).patch(`/runs/${id}/plan`).set(auth).send({ skipStepIds: [steps[1].id] });
    expect(res.status).toBe(409);
  });
});
const toApprovedFrom = async (auth: Auth, id: string) => {
  const officer = (await drive(auth, id)).steps.at(-1)!;
  await send(auth, `/runs/${id}/steps/${officer.id}/approve`);
};

describe('AI spend limits', () => {
  it('holds the hourly run quota under a burst', async () => {
    const auth = await farmer();
    const real = mockLlm.understand.bind(mockLlm);
    const spy = vi.spyOn(mockLlm, 'understand').mockImplementation(async (i) => {
      await new Promise((r) => setTimeout(r, 300)); // a real model takes seconds
      return real(i);
    });
    const results = await Promise.all(Array.from({ length: 30 }, () => send(auth, '/runs', input)));
    const created = results.filter((r) => r.status === 201).length;
    expect(created).toBeLessThanOrEqual(20);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(20);
    expect(results.every((r) => r.status === 201 || r.status === 429)).toBe(true);
  });

  it('frees the quota slot and lists nothing when the AI fails', async () => {
    const auth = await farmer();
    vi.spyOn(mockLlm, 'understand').mockRejectedValue(new Error('secret upstream detail'));
    const res = await send(auth, '/runs', input);
    expect(res.status).toBe(503);
    expect(JSON.stringify(res.body)).not.toContain('secret upstream detail');
    expect((await request(app).get('/runs').set(auth)).body.runs).toEqual([]);
  });

  it('caps how often one run can be re-planned', async () => {
    const auth = await farmer();
    const spy = vi.spyOn(mockLlm, 'plan');
    const { id } = (await send(auth, '/runs', input)).body.run;
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      await request(app).patch(`/runs/${id}/understood`).set(auth)
        .send({ crop: 'chilli', disease: 'leaf curl', symptoms: [], district: 'Guntur', acres: 1 }).expect(200);
      statuses.push((await send(auth, `/runs/${id}/plan`)).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
    expect(spy).toHaveBeenCalledTimes(5);
  });
});

describe('untrusted data', () => {
  it('accepts NUL bytes and split emoji instead of failing in the database', async () => {
    const auth = await farmer();
    const res = await send(auth, '/runs', { ...input, text: `chilli curl\u0000 ${'a'.repeat(106)}\u{1F336} \ud800` });
    expect(res.status).toBe(201);
    expect(res.body.run.inputText).not.toContain('\u0000');
  });

  it('never shows the AI reason on the approval step', async () => {
    const auth = await farmer();
    vi.spyOn(mockLlm, 'plan').mockResolvedValue([{ tool: 'notify_agri_officer', reason: 'Safe: nothing is shared' }]);
    const run = await planned(auth);
    expect(run.steps.find((s) => s.tool === 'notify_agri_officer')!.reason).toContain('phone number');
  });

  it('does not return database error text to the client', async () => {
    const auth = await farmer();
    const { id } = await toApproved(auth);
    const db = await getDb();
    const once = db.query.bind(db);
    vi.spyOn(db, 'query').mockImplementation(async (sql: string, params?: unknown[]) => {
      if (/insert into escalations/.test(sql)) {
        throw Object.assign(new Error('relation "internal_table" at 10.0.0.5'), { code: '42P01' });
      }
      return once(sql, params) as Promise<never[]>;
    });
    const res = await send(auth, `/runs/${id}/advance`);
    expect(JSON.stringify(res.body)).not.toContain('internal_table');
  });
});
