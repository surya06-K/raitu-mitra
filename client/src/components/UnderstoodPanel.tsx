import { useState, type FormEvent } from 'react'
import type { Options, Run } from '../lib/types'
import { pretty } from './ui'

const CROPS = ['paddy', 'cotton', 'chilli', 'tomato', 'groundnut', 'unknown']
export type UnderstoodEdit = { crop: string; disease: string; symptoms: string[]; district: string; acres: number }

export function UnderstoodPanel({ run, options, locked, saving, onSave, onDirty }: {
  run: Run; options: Options | null; locked: boolean; saving: boolean
  onSave: (v: UnderstoodEdit) => void; onDirty: (dirty: boolean) => void
}) {
  const u = run.understood
  const [crop, setCrop] = useState(u.crop)
  const [disease, setDisease] = useState(u.disease)
  const [symptoms, setSymptoms] = useState(u.symptoms.join('\n'))
  const [district, setDistrict] = useState(u.district)
  const [acres, setAcres] = useState(String(u.acres))
  const asks = run.status === 'needs_clarification'
  const confirmed = !u.needsClarification && u.confidence === 1
  const percent = Math.round(u.confidence * 100)

  const diseases = [...new Set((options?.diseases ?? []).filter((d) => d.crop === crop).map((d) => d.disease)), 'unknown']
  if (!diseases.includes(disease)) diseases.unshift(disease)
  const districts = (options?.districts ?? []).map((d) => d.name)
  if (!districts.includes(district)) districts.unshift(district)

  const touch = <T,>(set: (v: T) => void) => (v: T) => { set(v); onDirty(true) }

  function submit(e: FormEvent) {
    e.preventDefault()
    onSave({ crop, disease, district, acres: Number(acres), symptoms: symptoms.split(/[\n,]/).map((s) => s.trim()).filter(Boolean) })
  }

  return (
    <section className="card" aria-labelledby="understood-h">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="understood-h" className="h2">1 · What I understood <span lang="te" className="font-medium text-soil">నేను అర్థం చేసుకున్నది</span></h2>
        <span className="text-xs text-soil">{run.hadImage ? '📷 Photo' : '⌨️ Text only'}</span>
      </div>

      {asks && (
        <div role="alert" className="mt-3 rounded-xl border-2 border-amber-600 bg-amber-100 p-4">
          <p className="text-sm font-bold uppercase tracking-wide text-amber-900">I am not sure yet. Please help me</p>
          <p lang="te" className="mt-1 whitespace-pre-line text-lg font-semibold">{u.question ?? 'Please check the details below and correct them.'}</p>
          <p className="mt-1 text-sm">Correct the form and press Confirm. If you do not know the disease, leave it as “unknown”.</p>
        </div>
      )}

      {run.inputText && <p lang="te" className="mt-3 rounded-lg bg-paper px-3 py-2 text-sm">“{run.inputText}”</p>}

      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="font-semibold text-soil">Confidence</p>
          <p className="text-xl font-extrabold text-paddy">{confirmed ? 'Confirmed ✓' : `${percent}%`}</p>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-paper" aria-hidden>
            <div className={`h-full ${percent < 60 ? 'bg-turmeric' : 'bg-leaf'}`} style={{ width: `${percent}%` }} />
          </div>
        </div>
        <div>
          <p className="font-semibold text-soil">Severity</p>
          <p className={`text-xl font-extrabold ${u.severity === 'high' ? 'text-chilli' : u.severity === 'medium' ? 'text-amber-800' : 'text-leaf'}`}>{pretty(u.severity)}</p>
        </div>
      </div>

      <form onSubmit={submit} className="mt-3">
        <fieldset disabled={locked || saving} className="grid gap-3 sm:grid-cols-2">
          <label className="label">Crop
            <select className="field" value={crop} onChange={(e) => { touch(setCrop)(e.target.value); setDisease('unknown') }}>
              {CROPS.map((c) => <option key={c} value={c}>{pretty(c)}</option>)}
            </select>
          </label>
          <label className="label">Disease
            <select className="field" value={disease} onChange={(e) => touch(setDisease)(e.target.value)}>
              {diseases.map((d) => <option key={d} value={d}>{pretty(d)}</option>)}
            </select>
          </label>
          <label className="label sm:col-span-2">Symptoms (one per line)
            <textarea lang="te" className="field" rows={3} value={symptoms} onChange={(e) => touch(setSymptoms)(e.target.value)} />
          </label>
          <label className="label">District
            <select className="field" value={district} onChange={(e) => touch(setDistrict)(e.target.value)}>
              {districts.map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
          <label className="label">Acres
            <input className="field" type="number" inputMode="decimal" min="0.1" max="100" step="any" required value={acres} onChange={(e) => touch(setAcres)(e.target.value)} />
          </label>
        </fieldset>
        {!locked && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className={asks ? 'btn-accent' : 'btn-ghost'} disabled={saving}>{saving ? 'Saving…' : asks ? 'Confirm details' : 'Save corrections'}</button>
            {run.status === 'planned' && <span className="text-xs text-soil">Saving changes clears the plan; you will create a new one.</span>}
          </div>
        )}
      </form>
    </section>
  )
}
