import { useEffect, useRef } from 'react'
import type { Step, Understood, User } from '../lib/types'
import { pretty } from './ui'

export function ApprovalCard({ step, user, understood, busy, onDecide }: {
  step: Step; user: User; understood: Understood; busy: string | null
  onDecide: (d: 'approve' | 'reject') => void
}) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [])

  const rows: [string, string][] = [
    ['Name', user.name],
    ['Phone', user.phone],
    ['District', understood.district],
    ['Diagnosis', `${pretty(understood.crop)}: ${pretty(understood.disease)} (${understood.severity} severity, ${understood.acres} acres)`],
  ]
  return (
    <section ref={ref} tabIndex={-1} aria-labelledby="approval-h" role="alert"
      className="rise overflow-hidden rounded-2xl border-4 border-chilli bg-white shadow-2xl shadow-chilli/20">
      <div className="bg-chilli px-4 py-3 text-white">
        <h2 id="approval-h" className="text-xl font-extrabold">✋ Your approval is needed</h2>
        <p lang="te" className="font-medium">మీ అనుమతి కావాలి</p>
      </div>
      <div className="p-4">
        <p className="font-semibold">The agent wants to notify an agriculture officer. This will be shared:</p>
        <dl className="mt-3 divide-y divide-paddy/15 rounded-xl border border-paddy/20">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-3 px-3 py-2">
              <dt className="w-24 shrink-0 text-sm font-semibold text-soil">{k}</dt>
              <dd className="font-bold break-words">{v}</dd>
            </div>
          ))}
        </dl>
        {step.reason && <p className="mt-3 text-sm text-soil">Why: {step.reason}</p>}
        <p className="mt-1 text-sm font-semibold">Nothing is sent unless you press Approve.</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button type="button" className="btn-danger" disabled={busy !== null} onClick={() => onDecide('reject')}>
            {busy === 'reject' ? 'Rejecting…' : '✕ Reject'}
          </button>
          <button type="button" className="btn-primary" disabled={busy !== null} onClick={() => onDecide('approve')}>
            {busy === 'approve' ? 'Sending…' : '✓ Approve and send'}
          </button>
        </div>
      </div>
    </section>
  )
}
