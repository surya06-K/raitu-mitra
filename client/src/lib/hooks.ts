import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { api, errorText, getSession, subscribe } from './api'
import type { Options } from './types'

export const useSession = () => useSyncExternalStore(subscribe, getSession)

/** GET with loading / error / reload. */
export function useGet<T>(path: string) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key: '', data: null, error: null })
  const [tick, setTick] = useState(0)
  const key = `${path}#${tick}`
  useEffect(() => {
    let live = true
    api<T>(path).then(
      (data) => { if (live) setState({ key, data, error: null }) },
      (e) => { if (live) setState({ key, data: null, error: errorText(e) }) },
    )
    return () => { live = false }
  }, [path, key])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  const fresh = state.key === key
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, loading: !fresh, reload }
}

export const useOptions = () => useGet<Options>('/options')
