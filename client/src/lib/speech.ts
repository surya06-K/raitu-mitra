import { useEffect, useRef, useState } from 'react'

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void; stop(): void; abort(): void
}
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone permission is blocked. Allow it in browser settings, or type your note.',
  'no-speech': 'We did not hear anything. Tap the mic and try again, or type.',
  'audio-capture': 'No microphone found. Please type your note.',
  network: 'Voice typing needs internet and is not responding. Please type your note.',
  'language-not-supported': 'Telugu voice typing is not available in this browser. Please type your note.',
}

export function useDictation(onText: (text: string) => void) {
  const w = window as unknown as SpeechWindow
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  const ref = useRef<Recognition | null>(null)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => () => ref.current?.abort(), [])

  function toggle() {
    if (listening) { ref.current?.stop(); return }
    if (!Ctor) return
    const r = new Ctor()
    r.lang = 'te-IN'
    r.continuous = true
    r.interimResults = false
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) onText(e.results[i][0].transcript.trim())
      }
    }
    r.onerror = (e) => { if (e.error !== 'aborted') setError(ERRORS[e.error] ?? 'Voice typing failed. Please type your note.') }
    r.onend = () => setListening(false)
    ref.current = r
    setError(null)
    try {
      r.start()
      setListening(true)
    } catch {
      setError('Voice typing could not start. Please type your note.')
    }
  }
  return { supported: Boolean(Ctor), listening, error, toggle }
}

/** Telugu text-to-speech, if the device has a te-IN voice. */
export function useTeluguVoice() {
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (!synth) return
    const pick = () => setVoice(synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('te')) ?? null)
    pick()
    synth.addEventListener('voiceschanged', pick)
    return () => {
      synth.removeEventListener('voiceschanged', pick)
      synth.cancel()
    }
  }, [synth])

  function toggle(text: string) {
    if (!synth || !voice) return
    if (speaking) { synth.cancel(); setSpeaking(false); return }
    const u = new SpeechSynthesisUtterance(text)
    u.voice = voice
    u.lang = voice.lang
    u.rate = 0.9
    u.onend = u.onerror = () => setSpeaking(false)
    synth.cancel()
    synth.speak(u)
    setSpeaking(true)
  }
  return { available: Boolean(voice), speaking, toggle }
}
