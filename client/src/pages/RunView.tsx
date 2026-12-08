import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApprovalCard } from '../components/ApprovalCard'
import { PlanPanel } from '../components/PlanPanel'
import { ReportPanel } from '../components/ReportPanel'
import { TracePanel } from '../components/TracePanel'
import { UnderstoodPanel } from '../components/UnderstoodPanel'
import { Chip, ErrorNote, SampleNotice, Spinner } from '../components/ui'
import { useOptions, useSession } from '../lib/hooks'
import { useRun } from '../lib/useRun'

export function RunPage() {
  const { id = '' } = useParams()
  return <RunView key={id} id={id} />
}

function RunView({ id }: { id: string }) {
  const user = useSession()?.user
  const options = useOptions()
  const { run, loadError, error, busy, looping, retryLoad, act, start, decide, cancel } = useRun(id)
  const [dirty, setDirty] = useState(false)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  if (!run) {
    return loadError ? <ErrorNote message={loadError} onRetry={retryLoad} /> : <Spinner label="Opening diagnosis…" />
  }

  const skipped = new Set(run.steps.filter((s) => toggled[s.id] ?? s.status === 'skipped').map((s) => s.id))
  const waiting = run.status === 'awaiting_approval' ? run.steps.find((s) => s.status === 'awaiting_approval') : undefined
  const locked = looping || !['needs_clarification', 'understood', 'planned'].includes(run.status)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-paddy">Diagnosis</h1>
          <Chip status={run.status} />
        </div>
        <Link to="/" className="btn-ghost">+ New</Link>
      </div>

      {error && <ErrorNote message={error} />}
      {options.error && <ErrorNote message={`Could not load lists: ${options.error}`} onRetry={options.reload} />}
      {run.status === 'cancelled' && <p role="status" className="card font-semibold">You stopped this diagnosis. Nothing more will run. Use History → Rerun to start again.</p>}
      {run.status === 'failed' && <ErrorNote message="This diagnosis failed. Check the trace, then rerun it from History." />}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:grid-cols-[minmax(0,1fr)_minmax(0,32rem)]">
        <div className="space-y-4">
          {waiting && user && (
            <ApprovalCard step={waiting} user={user} understood={run.understood} busy={busy} onDecide={(d) => void decide(waiting.id, d)} />
          )}
          {run.report && <ReportPanel report={run.report} />}
          <UnderstoodPanel
            key={JSON.stringify(run.understood)}
            run={run} options={options.data} locked={locked || busy !== null && busy !== 'save'} saving={busy === 'save'} onDirty={setDirty}
            onSave={(v) => void act('save', '/understood', 'PATCH', v).then((r) => { if (r) { setDirty(false); setToggled({}) } })}
          />
          <PlanPanel
            run={run} looping={looping} busy={busy} dirty={dirty && !locked} skipped={skipped}
            onToggle={(stepId) => setToggled((t) => ({ ...t, [stepId]: !skipped.has(stepId) }))}
            onPlan={() => void act('plan', '/plan')}
            onRun={() => {
              document.getElementById('plan-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              void start([...skipped])
            }}
            onStop={() => void cancel()}
          />
          <SampleNotice />
        </div>
        <div className="lg:sticky lg:top-4">
          <TracePanel trace={run.trace} live={looping} />
        </div>
      </div>
    </div>
  )
}
