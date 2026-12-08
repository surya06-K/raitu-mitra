import { useEffect, useRef, useState } from 'react'

const MAX_MS = 45_000

/** Records the mic and returns the clip as a data URL. Works without the browser's speech service. */
export function useRecorder(onClip: (dataUrl: string) => void) {
  const supported = 'MediaRecorder' in window && Boolean(navigator.mediaDevices?.getUserMedia)
  const ref = useRef<MediaRecorder | null>(null)
  const alive = useRef(true)
  const [listening, setListening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (ref.current?.state === 'recording') ref.current.stop()
    }
  }, [])

  async function toggle() {
    if (listening) { ref.current?.stop(); return }
    setError(null)
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      setError('Microphone is blocked or missing. Allow it in browser settings, or type instead.')
      return
    }
    const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 })
    const chunks: Blob[] = []
    const timer = setTimeout(() => recorder.state === 'recording' && recorder.stop(), MAX_MS)
    recorder.ondataavailable = (e) => { chunks.push(e.data) }
    recorder.onstop = () => {
      clearTimeout(timer)
      stream.getTracks().forEach((t) => t.stop())
      if (!alive.current) return
      setListening(false)
      const reader = new FileReader()
      reader.onload = () => onClip(reader.result as string)
      // Browsers label clips differently (parameters, video/mp4, or nothing), so send a plain audio type.
      const raw = (recorder.mimeType || chunks[0]?.type || '').split(';')[0].trim().toLowerCase()
      const type = raw.replace(/^video\//, 'audio/') || 'audio/mp4'
      const clip = new Blob(chunks, { type })
      if (!clip.size) { setError('Nothing was recorded. Try again, or type.'); return }
      reader.readAsDataURL(clip)
    }
    ref.current = recorder
    recorder.start()
    setListening(true)
  }
  return { supported, listening, error, toggle }
}

/** Telugu text-to-speech, if the device has a te-IN voice. */
export function useTeluguVoice(lang = 'te') {
  const synth = 'speechSynthesis' in window ? window.speechSynthesis : null
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null)
  const [speaking, setSpeaking] = useState(false)

  useEffect(() => {
    if (!synth) return
    const pick = () => setVoice(synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang)) ?? null)
    pick()
    synth.addEventListener('voiceschanged', pick)
    return () => {
      synth.removeEventListener('voiceschanged', pick)
      synth.cancel()
    }
  }, [synth, lang])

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
