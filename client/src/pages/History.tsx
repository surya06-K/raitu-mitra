import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api, errorText } from '../lib/api'
import { useGet } from '../lib/hooks'
import type { Run, RunSummary } from '../lib/types'
import { Chip, Empty, ErrorNote, Spinner, pretty } from '../components/ui'

export function HistoryPage() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1)
  const { data, error, loading, reload } = useGet<{ runs: RunSummary[]; page: number; hasMore: boolean }>(`/runs?page=${page}`)
  const [rerunning, setRerunning] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const navigate = useNavigate()

  async function rerun(id: string) {
    setRerunning(id)
    setActionError(null)
    try {
      const { run } = await api<{ run: Run }>(`/runs/${encodeURIComponent(id)}/rerun`, 'POST', {})
      navigate(`/runs/${run.id}`)
    } catch (e) {
      setActionError(errorText(e))
      setRerunning(null)
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-3xl font-extrabold tracking-tight text-paddy">History <span lang="te" className="text-xl font-medium text-soil">చరిత్ర</span></h1>
      {actionError && <ErrorNote message={actionError} />}
      {loading && <Spinner label="Loading history…" />}
      {error && <ErrorNote message={error} onRetry={reload} />}
      {data && data.runs.length === 0 && (
        <Empty title={page === 1 ? 'No diagnoses yet' : 'Nothing on this page'}>
          <Link to="/" className="btn-accent mt-2">Start a diagnosis</Link>
        </Empty>
      )}
      {data && data.runs.length > 0 && (
        <ul className="space-y-3">
          {data.runs.map((r) => (
            <li key={r.id} className="card flex flex-wrap items-center gap-3">
              <div className="flex min-w-0 flex-1 basis-64 items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold break-words">{pretty(r.crop)} · {pretty(r.disease)}</p>
                  <p className="text-sm text-soil">{new Date(r.createdAt).toLocaleString('en-IN')}</p>
                </div>
                <Chip status={r.status} />
              </div>
              <div className="flex gap-2">
                <Link to={`/runs/${r.id}`} className="btn-primary">Open</Link>
                <button type="button" className="btn-ghost" disabled={rerunning !== null} onClick={() => void rerun(r.id)}>
                  {rerunning === r.id ? 'Copying…' : '↻ Rerun'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || data?.hasMore) && (
        <nav aria-label="History pages" className="flex items-center justify-between">
          <button type="button" className="btn-ghost" disabled={page === 1 || loading} onClick={() => setParams({ page: String(page - 1) })}>← Newer</button>
          <span className="text-sm font-semibold">Page {page}</span>
          <button type="button" className="btn-ghost" disabled={!data?.hasMore} onClick={() => setParams({ page: String(page + 1) })}>Older →</button>
        </nav>
      )}
    </div>
  )
}
