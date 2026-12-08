// Plan -> execute one step -> observe -> retry / fall back / replan -> report.
import type { Db } from '../db.js';
import { AppError, ToolError } from '../errors.js';
import { fallbackPlan, fallbackReplan, fallbackReport } from '../llm/fallback.js';
import { getLlm } from '../llm/index.js';
import type { PlanItem } from '../llm/types.js';
import { TOOLS } from '../tools/index.js';
import { clip, type Report, Run, Step, ToolName, Understood, User } from '../types.js';
import { addTrace, appendStep, getSteps, loadRun, ownedRun } from './store.js';

const MAX_REPLANS = 2;
const MAX_PLANS_PER_RUN = 5; // each plan is a paid AI call
const STALE = `interval '90 seconds'`;
const DISCLAIMER =
  'నమూనా సమాచారం మాత్రమే. వాడే ముందు ANGRAU/PJTSAU లేదా వ్యవసాయ అధికారితో నిర్ధారించుకోండి. / ' +
  'Sample data only. Confirm with ANGRAU/PJTSAU or an agriculture officer before use.';

const touch = (db: Db, runId: string) => db.query('update runs set updated_at = now() where id = $1', [runId]);
const message = (e: unknown) => clip(e instanceof Error ? e.message : 'Unknown error', 300);
/** What the farmer may see about a failure. Anything unexpected (SQL, network, schema) is only logged. */
function publicError(e: unknown): string {
  if (e instanceof ToolError) return e.message;
  console.error('tool error:', message(e));
  return e instanceof Error && e.name === 'TimeoutError' ? 'The service took too long' : 'Unexpected error';
}
const OFFICER_REASON = 'Share your name, phone number and crop details with an agriculture officer (needs your approval)';

/** The server decides which tools run and in what order; the AI supplies reasons and may ask for the officer. */
function normalisePlan(items: PlanItem[], u: Understood): PlanItem[] {
  const defaults = fallbackPlan(u);
  const order: ToolName[] = ['lookup_treatment', 'get_spray_window', 'calculate_dosage', 'notify_agri_officer'];
  return order.flatMap((tool) => {
    const item = items.find((i) => i.tool === tool) ?? defaults.find((i) => i.tool === tool);
    // The text next to the approval button is ours, never the AI's.
    return item ? [{ tool, reason: TOOLS[tool].risk === 'high' ? OFFICER_REASON : clip(item.reason, 300) }] : [];
  });
}

export async function planRun(db: Db, runId: string, userId: string): Promise<Run> {
  const row = await ownedRun(db, runId, userId);
  if (row.status !== 'understood') throw new AppError('CONFLICT', 'Confirm what was understood before planning');
  const understood: Understood = row.understood;
  const [plans] = await db.query(`select count(*)::int as n from trace_events where run_id = $1 and type = 'plan'`, [runId]);
  if (plans.n >= MAX_PLANS_PER_RUN) {
    throw new AppError('RATE_LIMITED', 'This diagnosis was planned too many times. Start a new one.');
  }

  let items: PlanItem[];
  try {
    items = await getLlm().plan(understood);
  } catch (e) {
    console.warn('plan fallback:', message(e));
    items = fallbackPlan(understood);
  }
  const steps = normalisePlan(items, understood).map((s, idx) => ({ ...s, idx, risk: TOOLS[s.tool].risk }));

  // One statement, so a concurrent call can neither duplicate steps nor see a planned run without them.
  const inserted = await db.query(
    `with claimed as (
       update runs set status = 'planned', updated_at = now() where id = $1 and status = 'understood' returning id
     )
     insert into run_steps (run_id, idx, tool, reason, risk)
     select claimed.id, s.idx, s.tool, s.reason, s.risk
     from claimed, jsonb_to_recordset($2::jsonb) as s(idx int, tool text, reason text, risk text)
     returning id`,
    [runId, JSON.stringify(steps)],
  );
  if (!inserted.length) throw new AppError('CONFLICT', 'Run is already planned');
  await addTrace(db, runId, 'plan', {
    message: `Planned ${steps.length} steps: ${steps.map((s) => s.tool).join(' -> ')}`,
    output: steps.map(({ tool, reason, risk }) => ({ tool, reason, risk })),
  });
  return loadRun(db, runId, userId);
}

export async function advanceRun(db: Db, runId: string, user: User): Promise<Run> {
  const row = await ownedRun(db, runId, user.id);
  if (row.status === 'awaiting_approval' || row.status === 'completed') return loadRun(db, runId, user.id);
  if (row.status !== 'planned' && row.status !== 'running') {
    throw new AppError('CONFLICT', `Cannot advance a run in status '${row.status}'`);
  }

  const [busy] = await db.query(
    `select 1 as x from run_steps where run_id = $1 and status = 'running' and started_at > now() - ${STALE}`,
    [runId],
  );
  if (busy) return loadRun(db, runId, user.id);

  const [next] = await db.query(
    `select id, tool, approved_at from run_steps where run_id = $1 and status in ('pending','running','awaiting_approval') order by idx limit 1`,
    [runId],
  );
  if (!next) {
    await finalise(db, runId, row.understood);
    return loadRun(db, runId, user.id);
  }

  // Approval gate. Risk comes from the registry, never from stored or AI-provided data.
  const tool = TOOLS[next.tool as ToolName];
  if (tool.risk === 'high' && !next.approved_at) {
    // One statement, locking the run first, so approve / cancel cannot slip in between.
    const gated = await db.query(
      `with r as (select id from runs where id = $2 and status in ('planned','running') for update),
       s as (
         update run_steps set status = 'awaiting_approval'
         where id = $1 and run_id in (select id from r) and approved_at is null
           and status in ('pending','running','awaiting_approval') returning run_id
       )
       update runs set status = 'awaiting_approval', updated_at = now() where id in (select run_id from s) returning id`,
      [next.id, runId],
    );
    if (gated.length) {
      await addTrace(db, runId, 'approval', { message: `Waiting for your approval: ${next.tool}`, tool: next.tool });
    }
    return loadRun(db, runId, user.id);
  }

  // Claim: only one caller can move this step to 'running', and only while the run is still live.
  // Updating the run row first serialises this with cancel, plan edits and diagnosis edits.
  const claimed = await db.query(
    `with r as (
       update runs set status = 'running', updated_at = now() where id = $2 and status in ('planned','running') returning id
     )
     update run_steps set status = 'running', started_at = now()
     where id = $1 and run_id in (select id from r)
       and (status = 'pending' or (status = 'running' and started_at <= now() - ${STALE}))
       and not exists (select 1 from run_steps o where o.run_id = $2 and o.id <> $1
                       and o.status = 'running' and o.started_at > now() - ${STALE})
     returning id`,
    [next.id, runId],
  );
  if (!claimed.length) return loadRun(db, runId, user.id);

  await executeStep(db, runId, user, row.understood, next.id);

  const [left] = await db.query(
    `select 1 as x from run_steps where run_id = $1 and status in ('pending','running','awaiting_approval') limit 1`,
    [runId],
  );
  if (!left) await finalise(db, runId, row.understood);
  else await touch(db, runId);
  return loadRun(db, runId, user.id);
}

async function executeStep(db: Db, runId: string, user: User, understood: Understood, stepId: string): Promise<void> {
  const steps = await getSteps(db, runId);
  const step = steps.find((s) => s.id === stepId);
  if (!step) return;
  const name = step.tool;
  const tool = TOOLS[name];
  const started = Date.now();
  let input: unknown = null;
  let output: unknown;
  let error: string | null = null;
  let attempts = 0;

  try {
    const built = await tool.buildInput({ db, understood, user, steps });
    if (built === null) {
      await db.query(`update run_steps set status = 'skipped', error = $2, finished_at = now() where id = $1`, [
        stepId, 'Required information is not available',
      ]);
      await addTrace(db, runId, 'observation', { message: `Skipped ${name}: required information is not available`, tool: name });
      return;
    }
    input = tool.input.parse(built);
  } catch (e) {
    error = `Invalid tool input: ${publicError(e)}`;
  }

  if (!error) {
    while (attempts < 2) {
      attempts++;
      await addTrace(db, runId, 'tool_call', { message: `Calling ${name}`, tool: name, input, attempt: attempts });
      try {
        output = tool.output.parse(await tool.execute(input, { db, runId, stepId, userId: user.id }));
        error = null;
        break;
      } catch (e) {
        error = publicError(e);
        if (attempts < 2) {
          await addTrace(db, runId, 'retry', { message: `${name} failed (${error}). Retrying.`, tool: name, attempt: attempts + 1 });
          await new Promise((r) => setTimeout(r, process.env.NODE_ENV === 'test' ? 0 : 500));
        }
      }
    }
  }

  const durationMs = Date.now() - started;
  if (error) output = tool.fallback;
  // The step stays 'running' until any follow-up steps are written, so a concurrent advance
  // cannot run ahead or complete the run in the meantime.
  const finish = () =>
    db.query(
      `update run_steps set status = $2, input = $3::jsonb, output = $4::jsonb, error = $5, attempts = $6,
         duration_ms = $7, finished_at = now() where id = $1 and status = 'running'`,
      [stepId, error ? 'failed' : 'done', JSON.stringify(input), JSON.stringify(output), error, attempts, durationMs],
    );

  if (error) {
    await addTrace(db, runId, 'error', {
      message: `${name} failed: ${error}. Using fallback.`, tool: name, output, durationMs, attempt: attempts,
    });
    await replan(db, runId, understood, stepId, `${name} failed: ${error}`);
    await finish();
    return;
  }
  await addTrace(db, runId, 'observation', { message: `${name} succeeded`, tool: name, output, durationMs, attempt: attempts });

  if (name === 'lookup_treatment' && !(output as { found: boolean }).found) {
    await db.query(
      `update run_steps set status = 'skipped', error = 'No verified treatment entry' where run_id = $1 and tool = 'calculate_dosage' and status = 'pending'`,
      [runId],
    );
    const hasOfficer = steps.some((s) => s.tool === 'notify_agri_officer');
    if (!hasOfficer) {
      await appendStep(db, runId, 'notify_agri_officer', OFFICER_REASON, TOOLS.notify_agri_officer.risk);
    }
    await addTrace(db, runId, 'replan', {
      message: `No verified treatment: dosage skipped${hasOfficer ? '' : ', officer step added'}`,
    });
  }
  await finish();
}

async function replan(db: Db, runId: string, understood: Understood, failedId: string, failure: string): Promise<void> {
  const allowed = await db.query(
    'update runs set replan_count = replan_count + 1 where id = $1 and replan_count < $2 returning id',
    [runId, MAX_REPLANS],
  );
  if (!allowed.length) return;

  const steps = (await getSteps(db, runId)).map((s) => (s.id === failedId ? { ...s, status: 'failed' as const } : s));
  const input = { understood, steps, failure };
  let items: PlanItem[];
  try {
    items = await getLlm().replan(input);
  } catch (e) {
    console.warn('replan fallback:', message(e));
    items = fallbackReplan(input);
  }

  // A replan may reword pending steps and add the officer. It never removes steps or touches approvals.
  for (const item of items) {
    const pending = steps.find((s) => s.tool === item.tool && s.status === 'pending');
    if (pending && TOOLS[pending.tool].risk === 'low') {
      await db.query(`update run_steps set reason = $2 where id = $1 and status = 'pending'`, [pending.id, clip(item.reason, 300)]);
    }
  }
  const wantsOfficer = items.some((i) => i.tool === 'notify_agri_officer') || failure.startsWith('lookup_treatment');
  if (wantsOfficer && !steps.some((s) => s.tool === 'notify_agri_officer')) {
    await appendStep(db, runId, 'notify_agri_officer', OFFICER_REASON, TOOLS.notify_agri_officer.risk);
  }
  const after = await getSteps(db, runId);
  const remaining = after.filter((s) => s.status === 'pending').map((s) => s.tool);
  await addTrace(db, runId, 'replan', { message: `Replanned after failure. Remaining: ${remaining.join(' -> ') || 'report only'}` });
}

const LABELS: Record<ToolName, [done: string, todo: string]> = {
  lookup_treatment: ['Looked up the treatment', 'Confirm the treatment with an agriculture officer'],
  get_spray_window: ['Checked the weather forecast', 'Check the weather before spraying'],
  calculate_dosage: ['Calculated dosage and cost', 'Get the correct dose from an agriculture officer'],
  notify_agri_officer: ['Sent your case to the agriculture officer', 'Officer not informed: contact them yourself if needed'],
};

function buildReportFacts(steps: Step[]) {
  const done: string[] = [];
  const todo: string[] = [];
  for (const s of steps) {
    const ok = s.status === 'done' && (s.output as any)?.found !== false;
    (ok ? done : todo).push(LABELS[s.tool][ok ? 0 : 1]);
  }
  if (done.includes(LABELS.calculate_dosage[0])) todo.push('Buy the product and spray wearing gloves and a mask');
  const out = (tool: ToolName) => steps.find((s) => s.tool === tool && s.status === 'done')?.output as any;
  return {
    done,
    todo,
    totalCost: (out('calculate_dosage')?.estimatedCost ?? null) as number | null,
    sprayWindow: (out('get_spray_window')?.bestWindow ?? null) as string | null,
  };
}

async function finalise(db: Db, runId: string, understood: Understood): Promise<void> {
  const steps = await getSteps(db, runId);
  const facts = buildReportFacts(steps);
  const input = { understood, steps, done: facts.done, todo: facts.todo };
  let text: { te: string; en: string };
  try {
    text = await getLlm().report(input);
    if (!text.te.trim() || !text.en.trim()) throw new Error('Empty report');
  } catch (e) {
    console.warn('report fallback:', message(e));
    text = fallbackReport(input);
  }
  const report: Report = { te: text.te, en: text.en, ...facts, disclaimer: DISCLAIMER };
  const saved = await db.query(
    `update runs set status = 'completed', report = $2::jsonb, updated_at = now()
     where id = $1 and status in ('planned','running')
       and not exists (select 1 from run_steps where run_id = $1 and status in ('pending','running','awaiting_approval'))
     returning id`,
    [runId, JSON.stringify(report)],
  );
  if (saved.length) await addTrace(db, runId, 'report', { message: 'Report ready' });
}

export async function decideStep(db: Db, runId: string, stepId: string, userId: string, approve: boolean): Promise<Run> {
  const row = await ownedRun(db, runId, userId);
  const [step] = await db.query('select tool from run_steps where id = $1 and run_id = $2', [stepId, runId]);
  if (!step) throw new AppError('NOT_FOUND', 'Step not found');
  if (row.status !== 'awaiting_approval') throw new AppError('CONFLICT', 'This run is not waiting for approval');
  const updated = await db.query(
    `with r as (select id from runs where id = $2 and status = 'awaiting_approval' for update),
     s as (
       update run_steps set ${approve ? `status = 'pending', approved_at = now()` : `status = 'rejected', finished_at = now()`}
       where id = $1 and run_id in (select id from r) and status = 'awaiting_approval' returning run_id
     )
     update runs set status = 'running', updated_at = now() where id in (select run_id from s) returning id`,
    [stepId, runId],
  );
  if (!updated.length) throw new AppError('CONFLICT', 'This step is not waiting for approval');
  await addTrace(db, runId, 'approval', { message: `You ${approve ? 'approved' : 'rejected'} ${step.tool}`, tool: step.tool });
  return loadRun(db, runId, userId);
}

export async function skipSteps(db: Db, runId: string, userId: string, skipIds: string[]): Promise<Run> {
  const row = await ownedRun(db, runId, userId);
  if (row.status !== 'planned') throw new AppError('CONFLICT', 'The plan can only be edited before running');
  const steps = await getSteps(db, runId);
  if (skipIds.some((id) => !steps.some((s) => s.id === id))) throw new AppError('VALIDATION', 'Unknown step id');
  const saved = await db.query(
    `with r as (update runs set updated_at = now() where id = $1 and status = 'planned' returning id),
     s as (
       update run_steps set status = case when id::text = any(string_to_array($2, ',')) then 'skipped' else 'pending' end
       where run_id in (select id from r) and status in ('pending','skipped')
     )
     select id from r`,
    [runId, skipIds.join(',')],
  );
  if (!saved.length) throw new AppError('CONFLICT', 'The plan can only be edited before running');
  return loadRun(db, runId, userId);
}

export async function cancelRun(db: Db, runId: string, userId: string): Promise<Run> {
  await ownedRun(db, runId, userId);
  const cancelled = await db.query(
    `with r as (
       update runs set status = 'cancelled', updated_at = now()
       where id = $1 and status not in ('completed','cancelled') returning id
     ),
     s as (
       update run_steps set status = 'skipped' where run_id in (select id from r) and status in ('pending','awaiting_approval')
     )
     select id from r`,
    [runId],
  );
  if (!cancelled.length) throw new AppError('CONFLICT', 'This run can no longer be cancelled');
  return loadRun(db, runId, userId);
}
