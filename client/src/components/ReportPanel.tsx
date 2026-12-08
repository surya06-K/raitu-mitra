import { useTeluguVoice } from '../lib/speech'
import type { Report } from '../lib/types'

export function ReportPanel({ report }: { report: Report }) {
  const voice = useTeluguVoice()
  return (
    <section className="card rise border-2 border-leaf" aria-labelledby="report-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="report-h" className="h2">3 · Your action report <span lang="te" className="font-medium text-soil">మీ నివేదిక</span></h2>
        {voice.available && (
          <button type="button" className="btn-accent" onClick={() => voice.toggle(report.te)}>
            {voice.speaking ? '■ Stop reading' : '🔊 చదివి వినిపించు'}
          </button>
        )}
      </div>
      {!voice.available && <p className="mt-1 text-xs text-soil">Read-aloud needs a Telugu (te-IN) voice, which this device does not have.</p>}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-paddy p-3 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-200">Total cost (estimate)</p>
          <p className="text-2xl font-extrabold">{report.totalCost != null ? `₹${report.totalCost.toLocaleString('en-IN')}` : '—'}</p>
        </div>
        <div className="rounded-xl bg-turmeric p-3 text-paddy">
          <p className="text-xs font-semibold uppercase tracking-wide">Spray window</p>
          <p className="font-extrabold break-words">{report.sprayWindow ?? '—'}</p>
        </div>
      </div>

      <p lang="te" className="mt-4 text-lg whitespace-pre-line">{report.te}</p>
      <p className="mt-3 border-t border-paddy/15 pt-3 whitespace-pre-line">{report.en}</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <List title="✓ Done" items={report.done} none="Nothing was completed." cls="border-emerald-600 bg-emerald-50" />
        <List title="☐ Still needs you" items={report.todo} none="Nothing pending." cls="border-amber-600 bg-amber-50" />
      </div>
      <p className="mt-4 rounded-lg bg-paper p-3 text-sm">⚠ {report.disclaimer}</p>
    </section>
  )
}

function List({ title, items, none, cls }: { title: string; items: string[]; none: string; cls: string }) {
  return (
    <div className={`rounded-xl border p-3 ${cls}`}>
      <h3 className="font-bold">{title}</h3>
      {items.length === 0 ? <p className="text-sm text-soil">{none}</p> : (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
      )}
    </div>
  )
}
