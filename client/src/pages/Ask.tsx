import { useState, type FormEvent } from 'react'
import { api, errorText } from '../lib/api'
import { useRecorder, useTeluguVoice } from '../lib/speech'
import { Empty, ErrorNote, Spinner } from '../components/ui'

type Reply = { question: string; answer: string; lang: string }

export function AskPage() {
  const [text, setText] = useState('')
  const [replies, setReplies] = useState<Reply[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const voice = useTeluguVoice(replies[0]?.lang.slice(0, 2).toLowerCase() || 'te')

  async function ask(body: { text?: string; audio?: string }) {
    setBusy(true)
    setError(null)
    try {
      const reply = await api<Reply>('/voice/ask', 'POST', body)
      setReplies((r) => [reply, ...r])
      setText('')
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }
  const mic = useRecorder((audio) => void ask({ audio }))

  function submit(e: FormEvent) {
    e.preventDefault()
    if (text.trim()) void ask({ text: text.trim() })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <header>
        <h1 className="text-3xl font-extrabold tracking-tight text-paddy">Ask a farming question</h1>
        <p lang="te" className="text-lg text-soil">మీ భాషలో అడగండి. అదే భాషలో సమాధానం వస్తుంది.</p>
      </header>
      <form onSubmit={submit} className="card space-y-3">
        {mic.supported && (
          <button type="button" className={`w-full ${mic.listening ? 'btn bg-chilli text-white' : 'btn-primary'}`} aria-pressed={mic.listening} onClick={mic.toggle} disabled={busy}>
            {mic.listening ? '● Listening… tap to send' : '🎤 మాట్లాడండి (Speak)'}
          </button>
        )}
        {mic.error && <p role="alert" className="text-sm font-semibold text-chilli">{mic.error}</p>}
        <label className="label" htmlFor="q">Or type your question</label>
        <textarea id="q" className="field" rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn-accent w-full" disabled={busy || mic.listening || !text.trim()}>
          {busy ? <Spinner label="Thinking…" /> : 'Ask →'}
        </button>
      </form>
      {error && <ErrorNote message={error} />}
      {!replies.length && !busy && <Empty title="No questions yet">Try: వరిలో యూరియా ఎప్పుడు వేయాలి?</Empty>}
      <ul className="space-y-3" aria-live="polite">
        {replies.map((r, i) => (
          <li key={replies.length - i} className="card space-y-2">
            <p className="font-bold text-paddy">{r.question}</p>
            <p className="whitespace-pre-wrap">{r.answer}</p>
            {i === 0 && voice.available && (
              <button type="button" className="btn-ghost" onClick={() => voice.toggle(r.answer)}>{voice.speaking ? 'Stop' : '🔊 Listen'}</button>
            )}
          </li>
        ))}
      </ul>
      <p className="text-sm text-soil">AI answers can be wrong. Confirm with your agriculture officer before acting.</p>
    </div>
  )
}
