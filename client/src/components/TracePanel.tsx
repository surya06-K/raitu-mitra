import { useEffect, useRef } from 'react'
import type { TraceEvent } from '../lib/types'
import { TOOLS } from './ui'

const KIND: Record<TraceEvent['type'], [string, string]> = {
  understand: ['UNDERSTAND', 'bg-violet-300 text-violet-950'],
  plan: ['PLAN', 'bg-sky-300 text-sky-950'],
  tool_call: ['TOOL CALL', 'bg-turmeric text-paddy'],
  observation: ['RESULT', 'bg-emerald-300 text-emerald-950'],
  retry: ['↻ RETRY', 'bg-orange-400 text-orange-950'],
  replan: ['⤳ REPLAN', 'bg-fuchsia-300 text-fuchsia-950'],
  approval: ['✋ APPROVAL', 'bg-white text-chilli'],
  error: ['✕ ERROR', 'bg-red-600 text-white'],
  report: ['REPORT', 'bg-lime-300 text-lime-950'],
}

function Json({ label, value }: { label: string; value: unknown }) {
  if (value === undefined || value === null) return null
  return (
    <details className="mt-1">
      <summary className="cursor-pointer py-1 text-xs font-semibold text-emerald-200 hover:text-white">{label} JSON</summary>
      <pre className="max-h-64 overflow-auto rounded-lg bg-black/40 p-2 text-xs whitespace-pre-wrap break-words text-emerald-50">{JSON.stringify(value, null, 2)}</pre>
    </details>
  )
}

export function TracePanel({ trace, live }: { trace: TraceEvent[]; live: boolean }) {
  const list = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [trace.length])

  return (
    <section aria-labelledby="trace-h" className="rounded-2xl bg-[#0d2418] p-4 font-mono text-emerald-50 shadow-xl">
      <div className="flex items-center justify-between gap-2">
        <h2 id="trace-h" className="font-sans text-lg font-bold text-white">Agent trace</h2>
        <span className="flex items-center gap-2 text-xs">
          {live && <span aria-hidden className="size-2.5 animate-pulse rounded-full bg-turmeric" />}
          {live ? 'LIVE' : `${trace.length} ${trace.length === 1 ? 'event' : 'events'}`}
        </span>
      </div>
      {trace.length === 0 ? (
        <p className="mt-3 text-sm text-emerald-200">No events yet. Every tool call will appear here.</p>
      ) : (
        <ol ref={list} aria-live="polite" className="mt-3 max-h-[70vh] space-y-3 overflow-y-auto border-l-2 border-emerald-700 pl-3 lg:max-h-[calc(100vh-9rem)]">
          {trace.map((e) => {
            const [label, cls] = KIND[e.type] ?? [e.type, 'bg-white text-paddy']
            return (
              <li key={e.id} className={`rise rounded-lg p-2.5 ${e.type === 'error' ? 'bg-red-950 ring-1 ring-red-500' : e.type === 'retry' || e.type === 'replan' ? 'bg-white/10 ring-1 ring-orange-300/70' : 'bg-white/5'}`}>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded px-1.5 py-0.5 font-semibold ${cls}`}>{label}</span>
                  {e.tool && <span className="font-semibold text-white">{TOOLS[e.tool]?.[0]} {e.tool}</span>}
                  {e.attempt != null && e.attempt > 1 && <span className="text-orange-300">attempt {e.attempt}</span>}
                  <span className="ml-auto text-emerald-300">
                    {e.durationMs != null ? `${e.durationMs} ms` : new Date(e.createdAt).toLocaleTimeString()}
                  </span>
                </div>
                <p className="mt-1 font-sans text-sm break-words">{e.message}</p>
                <Json label="Input" value={e.input} />
                <Json label="Output" value={e.output} />
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
