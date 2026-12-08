// SQL for runs, steps and trace events.
import type { Db } from '../db.js';
import { AppError } from '../errors.js';
import type { Run, RunSummary, Step, ToolName, TraceEvent, TracePayload, TraceType, Understood } from '../types.js';

export const iso = (v: unknown): string => new Date(v as string).toISOString();

export function toStep(r: any): Step {
  return {
    id: r.id, idx: r.idx, tool: r.tool, reason: r.reason, risk: r.risk, status: r.status,
    input: r.input ?? null, output: r.output ?? null, error: r.error, attempts: r.attempts,
    durationMs: r.duration_ms, approvedAt: r.approved_at ? iso(r.approved_at) : null,
  };
}

export const MAX_RUNS_PER_HOUR = 20;

/** Raw run row; 404 for missing runs and for other users' runs. */
export async function ownedRun(db: Db, runId: string, userId: string) {
  const [row] = await db.query('select * from runs where id = $1 and user_id = $2', [runId, userId]);
  if (!row) throw new AppError('NOT_FOUND', 'Run not found');
  return row;
}

export const getSteps = async (db: Db, runId: string): Promise<Step[]> =>
  (await db.query('select * from run_steps where run_id = $1 order by idx', [runId])).map(toStep);

export async function loadRun(db: Db, runId: string, userId: string): Promise<Run> {
  const r = await ownedRun(db, runId, userId);
  const steps = await getSteps(db, runId);
  const events = await db.query('select * from trace_events where run_id = $1 order by id', [runId]);
  return {
    id: r.id, status: r.status, inputText: r.input_text, hadImage: r.had_image, understood: r.understood,
    steps,
    trace: events.map((e): TraceEvent => ({ ...e.payload, id: Number(e.id), type: e.type, createdAt: iso(e.created_at) })),
    report: r.report ?? null,
    createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
  };
}

export async function addTrace(db: Db, runId: string, type: TraceType, payload: TracePayload): Promise<void> {
  await db.query('insert into trace_events (run_id, type, payload) values ($1, $2, $3::jsonb)', [
    runId, type, JSON.stringify(payload),
  ]);
}

/**
 * Takes a quota slot BEFORE any AI call: insert first, then count (own row included), so parallel
 * requests cannot all pass. The row stays hidden from the list until fillRun gives it a diagnosis.
 */
export async function reserveRun(db: Db, userId: string): Promise<string> {
  const [row] = await db.query(
    `insert into runs (user_id, status, understood) values ($1, 'failed', '{}'::jsonb) returning id`,
    [userId],
  );
  const [count] = await db.query(
    `select count(*)::int as n from runs where user_id = $1 and created_at > now() - interval '1 hour'`,
    [userId],
  );
  if (count.n > MAX_RUNS_PER_HOUR) {
    await releaseRun(db, row.id);
    throw new AppError('RATE_LIMITED', 'Limit of 20 new diagnoses per hour reached. Try again later.');
  }
  return row.id;
}

export const releaseRun = (db: Db, runId: string) => db.query('delete from runs where id = $1', [runId]);

export async function fillRun(
  db: Db,
  runId: string,
  run: { status: string; inputText: string; hadImage: boolean; understood: Understood },
): Promise<void> {
  await db.query(
    `update runs set status = $2, input_text = $3, had_image = $4, understood = $5::jsonb, updated_at = now() where id = $1`,
    [runId, run.status, run.inputText, run.hadImage, JSON.stringify(run.understood)],
  );
}

export async function listRuns(db: Db, userId: string, page: number) {
  const rows = await db.query(
    `select id, status, understood->>'crop' as crop, understood->>'disease' as disease, created_at
     from runs where user_id = $1 and understood ? 'crop' order by created_at desc, id limit 11 offset $2`,
    [userId, (page - 1) * 10],
  );
  const runs: RunSummary[] = rows.slice(0, 10).map((r) => ({
    id: r.id, status: r.status, crop: r.crop, disease: r.disease, createdAt: iso(r.created_at),
  }));
  return { runs, page, hasMore: rows.length > 10 };
}

/** Adds a step only while the run is still running (never to a cancelled or completed run). */
export async function appendStep(db: Db, runId: string, tool: ToolName, reason: string, risk: string): Promise<void> {
  await db.query(
    `insert into run_steps (run_id, idx, tool, reason, risk)
     select r.id, (select coalesce(max(idx), -1) + 1 from run_steps where run_id = r.id), $2::text, $3::text, $4::text
     from runs r where r.id = $1 and r.status = 'running'`,
    [runId, tool, reason, risk],
  );
}
