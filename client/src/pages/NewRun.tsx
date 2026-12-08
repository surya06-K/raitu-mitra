import { useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { api, errorText } from '../lib/api'
import { useOptions, useSession } from '../lib/hooks'
import { compressImage } from '../lib/image'
import { useRecorder } from '../lib/speech'
import type { Run } from '../lib/types'
import { Empty, ErrorNote, SampleNotice, Spinner } from '../components/ui'

export function NewRunPage() {
  const user = useSession()?.user
  const options = useOptions()
  const navigate = useNavigate()
  const [image, setImage] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [note, setNote] = useState('')
  const [district, setDistrict] = useState(user?.district ?? '')
  const [acres, setAcres] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [writing, setWriting] = useState(false)
  const mic = useRecorder(async (audio) => {
    setWriting(true)
    setError(null)
    try {
      const { text } = await api<{ text: string }>('/voice/transcribe', 'POST', { audio })
      if (text) setNote((n) => (n ? `${n} ${text}` : text).slice(0, 2000))
      else setError('We did not hear anything. Try again, or type.')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setWriting(false)
    }
  })

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPreparing(true)
    setError(null)
    try {
      setImage(await compressImage(file))
    } catch (err) {
      setError(errorText(err))
    } finally {
      setPreparing(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!note.trim() && !image) { setError('Add a leaf photo or write a note first.'); return }
    setBusy(true)
    setError(null)
    try {
      const { run } = await api<{ run: Run }>('/runs', 'POST', { text: note.trim(), image: image ?? undefined, district, acres: Number(acres) })
      navigate(`/runs/${run.id}`)
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  const districts = options.data?.districts ?? []
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-paddy">New diagnosis</h1>
        <p lang="te" className="text-lg text-soil">మీ పంటకు ఏమైంది? ఫోటో తీయండి లేదా చెప్పండి.</p>
      </header>

      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <section className="card space-y-3" aria-labelledby="photo-h">
          <h2 id="photo-h" className="h2">📷 Leaf photo <span className="text-sm font-medium text-soil">(optional)</span></h2>
          {image ? (
            <img src={image} alt="Selected crop leaf" className="aspect-[4/3] w-full rounded-xl bg-paper object-contain" />
          ) : (
            <Empty title={preparing ? 'Preparing photo…' : 'No photo yet'}>A close, clear photo of one sick leaf in daylight works best.</Empty>
          )}
          <div className="flex flex-wrap gap-2">
            {[['Take photo', 'environment'], ['Choose from gallery', undefined]].map(([label, capture]) => (
              <label key={label} className="btn-ghost flex-1 focus-within:outline-3 focus-within:outline-sky-600">
                {label}
                <input type="file" accept="image/*" capture={capture as 'environment' | undefined} className="sr-only" disabled={preparing || busy} onChange={pick} />
              </label>
            ))}
            {image && <button type="button" className="btn-danger" disabled={busy} onClick={() => setImage(null)}>Remove</button>}
          </div>
        </section>

        <section className="card space-y-3">
          <label className="label" htmlFor="note">Tell me what you see (Telugu or English)</label>
          <textarea id="note" lang="te" className="field" rows={5} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder="ఉదా: మిర్చి ఆకులు ముడుచుకుపోతున్నాయి…" />
          {mic.supported ? (
            <button type="button" className={`w-full ${mic.listening ? 'btn bg-chilli text-white' : 'btn-primary'}`} aria-pressed={mic.listening} onClick={mic.toggle} disabled={busy || writing}>
              {mic.listening ? '● Listening… tap to stop' : writing ? 'Writing what you said…' : '🎤 తెలుగులో చెప్పండి (Speak)'}
            </button>
          ) : (
            <p className="text-sm text-soil">🎤 Recording is not supported in this browser. Please type.</p>
          )}
          {mic.error && <p role="alert" className="text-sm font-semibold text-chilli">{mic.error}</p>}
          <div className="grid grid-cols-[2fr_1fr] gap-3">
            <label className="label">District
              <select className="field" required value={district} onChange={(e) => setDistrict(e.target.value)} disabled={options.loading}>
                <option value="" disabled>{options.loading ? 'Loading…' : 'Choose'}</option>
                {districts.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
              </select>
            </label>
            <label className="label">Acres
              <input className="field" type="number" inputMode="decimal" min="0.1" max="100" step="any" required value={acres} onChange={(e) => setAcres(e.target.value)} />
            </label>
          </div>
          {options.error && <ErrorNote message={options.error} onRetry={options.reload} />}
        </section>

        <div className="space-y-3 md:col-span-2">
          {error && <ErrorNote message={error} />}
          <button className="btn-accent w-full text-lg" disabled={busy || preparing || writing || mic.listening || !districts.length}>
            {busy ? <Spinner label="The agent is looking at your crop…" /> : 'Diagnose my crop →'}
          </button>
          <SampleNotice />
        </div>
      </form>
    </div>
  )
}
