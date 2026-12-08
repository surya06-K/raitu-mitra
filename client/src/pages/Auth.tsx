import { useState, type FormEvent } from 'react'
import { api, errorText, setSession, type Session } from '../lib/api'
import { useOptions } from '../lib/hooks'
import { ErrorNote, SampleNotice, Spinner } from '../components/ui'

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const options = useOptions()
  const register = mode === 'register'
  const districts = options.data?.districts ?? []

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const get = (k: string) => String(form.get(k) ?? '')
    setBusy(true)
    setError(null)
    try {
      const body = register
        ? { name: get('name').trim(), phone: get('phone'), password: get('password'), district: get('district') }
        : { phone: get('phone'), password: get('password') }
      setSession(await api<Session>(`/auth/${mode}`, 'POST', body))
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto grid min-h-screen max-w-5xl items-center gap-8 p-4 lg:grid-cols-2">
      <div>
        <p className="inline-block rounded-full bg-turmeric px-3 py-1 text-sm font-bold text-paddy">AI crop helper · AP &amp; Telangana</p>
        <h1 lang="te" className="mt-3 text-5xl font-bold text-paddy sm:text-7xl">రైతు మిత్ర</h1>
        <p className="text-3xl font-extrabold tracking-tight text-paddy">Raitu Mitra</p>
        <p lang="te" className="mt-3 text-lg">ఆకు ఫోటో తీయండి, మీ మాటల్లో చెప్పండి. ఏం చేయాలో తెలుగులో తెలుసుకోండి.</p>
        <ol className="mt-4 flex flex-wrap gap-2 text-sm font-semibold">
          {['📷 Photo or voice', '🧠 See what it understood', '🗺 Watch the plan run', '✋ You approve'].map((s) => (
            <li key={s} className="rounded-lg border border-paddy/20 bg-white px-3 py-1.5">{s}</li>
          ))}
        </ol>
      </div>

      <div className="space-y-4">
        <div className="card">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1">
            {(['login', 'register'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} disabled={busy}
                className={`btn ${mode === m ? 'bg-paddy text-white' : 'text-paddy'}`}
                onClick={() => { setMode(m); setError(null) }}>
                {m === 'login' ? 'Log in' : 'Register'}
              </button>
            ))}
          </div>
          <form onSubmit={submit} className="mt-4 space-y-3">
            {register && <label className="label">Name<input name="name" className="field" required autoComplete="name" /></label>}
            <label className="label">Phone (10 digits)
              <input name="phone" className="field" type="tel" inputMode="numeric" pattern="[0-9]{10}" maxLength={10} required autoComplete="tel-national" />
            </label>
            <label className="label">Password{register && ' (at least 8 characters)'}
              <input name="password" className="field" type="password" minLength={register ? 8 : undefined} required autoComplete={register ? 'new-password' : 'current-password'} />
            </label>
            {register && (
              <>
                <label className="label">District
                  <select name="district" className="field" required disabled={!districts.length} defaultValue="" key={districts.length}>
                    <option value="" disabled>{options.loading ? 'Loading districts…' : 'Choose district'}</option>
                    {districts.map((d) => <option key={d.name} value={d.name}>{d.name} ({d.state})</option>)}
                  </select>
                </label>
                {options.error && <ErrorNote message={options.error} onRetry={options.reload} />}
                {options.data && !districts.length && <ErrorNote message="No districts are available yet." onRetry={options.reload} />}
              </>
            )}
            {error && <ErrorNote message={error} />}
            <button className="btn-accent w-full text-lg" disabled={busy || (register && !districts.length)}>
              {busy ? <Spinner label="Please wait…" /> : register ? 'Create account' : 'Log in'}
            </button>
          </form>
        </div>
        <SampleNotice />
      </div>
    </main>
  )
}
