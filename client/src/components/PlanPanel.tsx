import type { Run } from '../lib/types'
import { Chip, Empty, TOOLS } from './ui'

export function PlanPanel({ run, looping, busy, dirty, skipped, onToggle, onPlan, onRun, onStop }: {
  run: Run; looping: boolean; busy: string | null; dirty: boolean; skipped: Set<string>
  onToggle: (id: string) => void; onPlan: () => void; onRun: () => void; onStop: () => void
}) {
  const steps = [...run.steps].sort((a, b) => a.idx - b.idx)
  const editable = run.status === 'planned' && !looping
  const active = looping ? steps.find((s) => s.status === 'pending' && !skipped.has(s.id))?.id : undefined
  const stopping = busy === 'cancel'
  const canStop = looping || stopping || run.status === 'running' || run.status === 'awaiting_approval'
  const finished = steps.filter((s) => ['done', 'failed', 'rejected', 'skipped'].includes(s.status)).length

  return (
    <section className="card" aria-labelledby="plan-h">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="plan-h" className="h2">2 · My plan <span lang="te" className="font-medium text-soil">ప్రణాళిక</span></h2>
        {steps.length > 0 && <span className="text-sm font-semibold text-soil">{finished}/{steps.length} steps</span>}
      </div>

      {steps.length === 0 ? (
        <div className="mt-3">
          <Empty title="No plan yet">
            {run.status === 'needs_clarification' ? 'Confirm the details above first.' : 'Check the details above, then create the plan.'}
          </Empty>
        </div>
      ) : (
        <ol className="mt-3 space-y-2">
          {steps.map((s, i) => {
            const [icon, name] = TOOLS[s.tool] ?? ['🔧', s.tool]
            const unticked = editable && skipped.has(s.id)
            const status = s.id === active ? 'running' : unticked ? 'skipped' : s.status
            return (
              <li key={s.id} className={`flex gap-3 rounded-xl border p-3 ${status === 'running' ? 'border-sky-500 bg-sky-50' : status === 'awaiting_approval' ? 'border-amber-600 bg-amber-50' : 'border-paddy/15'}`}>
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-paddy text-sm font-bold text-white">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 font-bold">{icon} {name}</p>
                    <Chip status={status} />
                  </div>
                  <p className="font-mono text-xs text-soil">{s.tool}{s.durationMs != null && ` · ${s.durationMs} ms`}{s.attempts > 1 && ` · ${s.attempts} attempts`}</p>
                  <p className="mt-1 text-sm">{s.reason}</p>
                  {s.risk === 'high' && <p className="mt-1 text-xs font-bold text-chilli">⚠ Shares your details. Needs your approval.</p>}
                  {s.error && <p className="mt-1 text-sm font-semibold text-chilli">{s.error}</p>}
                  {editable && (
                    <label className="mt-2 flex min-h-8 items-center gap-2 text-sm font-semibold">
                      <input type="checkbox" className="size-5 accent-leaf" checked={!skipped.has(s.id)} onChange={() => onToggle(s.id)} />
                      Include this step
                    </label>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <div className="mt-4 flex flex-wrap gap-3">
        {run.status === 'understood' && (
          <button type="button" className="btn-primary flex-1" disabled={busy !== null || dirty} onClick={onPlan}>
            {busy === 'plan' ? 'Planning…' : 'Create plan'}
          </button>
        )}
        {(run.status === 'planned' || run.status === 'running') && !looping && !stopping && (
          <button type="button" className="btn-accent flex-1 text-lg" disabled={busy !== null || dirty} onClick={onRun}>
            ▶ {run.status === 'running' || finished > skippedCount(steps) ? 'Resume' : 'Run plan'}
          </button>
        )}
        {looping && <p className="flex flex-1 items-center font-semibold text-sky-900" role="status">⏳ Agent is working, step by step…</p>}
        {canStop && (
          <button type="button" className="btn-danger" disabled={busy !== null} onClick={onStop}>
            {stopping ? 'Stopping…' : '■ Stop'}
          </button>
        )}
      </div>
      {dirty && <p className="mt-2 text-sm font-semibold text-amber-900">Save your corrections above before continuing.</p>}
    </section>
  )
}

const skippedCount = (steps: Run['steps']) => steps.filter((s) => s.status === 'skipped').length
