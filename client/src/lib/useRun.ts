import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorText } from './api'
import type { Run } from './types'

const DELAY = 600
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Loads one run and drives the advance loop. The loop only starts from a click
 * (run / resume / approve / reject), and only one /advance is ever in flight.
 */
export function useRun(id: string) {
  const [run, setRun] = useState<Run | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [looping, setLooping] = useState(false)
  const generation = useRef(0)
  const inflight = useRef<Promise<unknown>>(Promise.resolve())
  const base = `/runs/${encodeURIComponent(id)}`

  const load = useCallback(() => {
    api<{ run: Run }>(base).then(
      (r) => { setRun(r.run); setLoadError(null) },
      (e) => setLoadError(errorText(e)),
    )
  }, [base])

  useEffect(() => {
    load()
    const gen = generation
    return () => { gen.current++ }
  }, [load])

  const retryLoad = () => { setLoadError(null); load() }

  const stopLoop = () => { generation.current++; setLooping(false) }

  async function loop() {
    const mine = ++generation.current
    setLooping(true)
    setError(null)
    try {
      for (let i = 0; i < 40; i++) {
        await inflight.current.catch(() => {})
        if (mine !== generation.current) return
        const request = api<{ run: Run }>(`${base}/advance`, 'POST', {})
        inflight.current = request
        const { run: next } = await request
        if (mine !== generation.current) return
        setRun(next)
        if (next.status !== 'planned' && next.status !== 'running') break
        await sleep(DELAY)
        if (mine !== generation.current) return
      }
    } catch (e) {
      if (mine !== generation.current) return
      setError(errorText(e))
      load()
    }
    setLooping(false)
  }

  /** One user action. Returns the new run, or null if it failed. */
  async function act(name: string, path: string, method = 'POST', body: unknown = {}): Promise<Run | null> {
    const gen = generation.current
    setBusy(name)
    setError(null)
    try {
      const { run: next } = await api<{ run: Run }>(base + path, method, body)
      if (gen !== generation.current) return null
      setRun(next)
      return next
    } catch (e) {
      setError(errorText(e))
      load()
      return null
    } finally {
      setBusy(null)
    }
  }

  async function start(skipStepIds: string[]) {
    if (run?.status === 'planned') {
      const next = await act('run', '/plan', 'PATCH', { skipStepIds })
      if (!next) return
    }
    void loop()
  }

  async function decide(stepId: string, decision: 'approve' | 'reject') {
    stopLoop()
    const next = await act(decision, `/steps/${encodeURIComponent(stepId)}/${decision}`)
    if (next?.status === 'running') void loop()
  }

  async function cancel() {
    stopLoop()
    setBusy('cancel')
    await inflight.current.catch(() => {})
    await act('cancel', '/cancel')
  }

  return { run, loadError, error, busy, looping, retryLoad, act, start, decide, cancel }
}
