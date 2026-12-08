import type { ReactNode } from 'react'
import type { RunStatus, StepStatus } from '../lib/types'

const CHIP: Record<StepStatus | RunStatus, [string, string]> = {
  pending: ['Pending', 'bg-paper text-soil border-soil/30'],
  running: ['Running', 'bg-sky-100 text-sky-900 border-sky-400 animate-pulse'],
  done: ['Done', 'bg-emerald-100 text-emerald-900 border-emerald-500'],
  failed: ['Failed', 'bg-red-100 text-red-900 border-red-500'],
  awaiting_approval: ['Awaiting approval', 'bg-turmeric text-paddy border-amber-700'],
  rejected: ['Rejected', 'bg-orange-100 text-orange-900 border-orange-500'],
  skipped: ['Skipped', 'bg-white text-soil border-dashed border-soil/50'],
  needs_clarification: ['Needs your input', 'bg-turmeric text-paddy border-amber-700'],
  understood: ['Understood', 'bg-paper text-paddy border-paddy/30'],
  planned: ['Plan ready', 'bg-paper text-paddy border-paddy/30'],
  completed: ['Completed', 'bg-emerald-100 text-emerald-900 border-emerald-500'],
  cancelled: ['Stopped', 'bg-white text-soil border-soil/50'],
}

export function Chip({ status }: { status: StepStatus | RunStatus }) {
  const [label, cls] = CHIP[status] ?? [status, 'bg-paper text-soil border-soil/30']
  return <span className={`inline-block shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-bold ${cls}`}>{label}</span>
}

export const Spinner = ({ label = 'Loading…' }: { label?: string }) => (
  <span role="status" className="inline-flex items-center gap-2">
    <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
    {label}
  </span>
)

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-chilli bg-red-50 p-3 text-chilli">
      <p className="font-semibold">{message}</p>
      {onRetry && <button type="button" className="btn-danger" onClick={onRetry}>Try again</button>}
    </div>
  )
}

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="rounded-2xl border-2 border-dashed border-paddy/25 p-6 text-center text-soil">
    <p className="font-bold text-paddy">{title}</p>
    {children && <div className="mt-1 text-sm">{children}</div>}
  </div>
)

export const SampleNotice = () => (
  <p className="rounded-xl border border-amber-600/50 bg-amber-50 px-3 py-2 text-sm text-amber-950">
    <strong>Sample data:</strong> treatment, dose and price information is for demonstration. Verify with your agriculture officer before spraying.
    <span lang="te" className="block">ఇది నమూనా సమాచారం. పిచికారీ చేసే ముందు వ్యవసాయ అధికారిని సంప్రదించండి.</span>
  </p>
)

export const pretty = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const TOOLS: Record<string, [string, string]> = {
  lookup_treatment: ['🌿', 'Look up treatment'],
  get_spray_window: ['🌦️', 'Check spray weather'],
  calculate_dosage: ['🧮', 'Calculate dose and cost'],
  notify_agri_officer: ['📣', 'Notify agriculture officer'],
}
