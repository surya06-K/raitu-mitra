import type { User } from './types'

const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/$/, '')
const KEY = 'raitu.session'
export type Session = { token: string; user: User }

let session: Session | null = read()
const listeners = new Set<() => void>()

function read(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null
    return s?.token && s.user ? s : null
  } catch {
    return null
  }
}
export const getSession = () => session
export function setSession(next: Session | null) {
  session = next
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch { /* storage blocked: session lasts until reload */ }
  listeners.forEach((l) => l())
}
export function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = session?.token
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError('Cannot reach the server. Check your internet connection and try again.', 0)
  }
  const data: unknown = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/')) setSession(null)
    const message = (data as { error?: { message?: string } } | null)?.error?.message
    throw new ApiError(message || `Request failed (${res.status})`, res.status)
  }
  if (data === null) throw new ApiError('The server sent an unreadable response.', res.status)
  return data as T
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')
