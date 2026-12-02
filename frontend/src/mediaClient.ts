import { store } from './store'

export type MediaTargetPref = 'auto' | 'linux' | 'mac'
export type MediaAction = 'play-pause' | 'next' | 'prev' | 'vol-up' | 'vol-down' | 'mute-toggle'

export interface MediaStatus {
  source: 'linux' | 'mac' | 'none'
  player: string
  playing: boolean
  title: string
  artist: string
  volumePct: number | null
  muted: boolean
  targetPref: MediaTargetPref
  updatedAt: number
}

let status: MediaStatus = {
  source: 'none',
  player: 'Media',
  playing: false,
  title: 'Tap Refresh or Play/Pause',
  artist: '',
  volumePct: null,
  muted: false,
  targetPref: 'auto',
  updatedAt: 0,
}
let busy = false
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeMedia(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

function cfg(): { baseUrl: string; headers: Record<string, string> } {
  const { backendUrl, token } = store.getState()
  const baseUrl = (backendUrl || '').replace(/\/+$/, '')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  return { baseUrl, headers }
}

export function getMediaStatus(): MediaStatus {
  return status
}

export function isMediaBusy(): boolean {
  return busy
}

export async function refreshMediaStatus(): Promise<MediaStatus> {
  const { baseUrl, headers } = cfg()
  if (!baseUrl) return status
  try {
    const res = await fetch(`${baseUrl}/api/media/status`, { headers })
    if (res.ok) {
      const data = await res.json()
      if (data?.status) {
        status = data.status as MediaStatus
        emit()
      }
    }
  } catch {}
  return status
}

export async function sendMediaAction(action: MediaAction): Promise<void> {
  const { baseUrl, headers } = cfg()
  if (!baseUrl) return
  busy = true
  emit()
  try {
    const res = await fetch(`${baseUrl}/api/media/control`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action }),
    })
    if (res.ok) {
      const data = await res.json()
      if (data?.status) status = data.status as MediaStatus
    }
  } catch {} finally {
    busy = false
    emit()
  }
}

export async function cycleMediaTarget(): Promise<void> {
  const order: MediaTargetPref[] = ['auto', 'linux', 'mac']
  const next = order[(order.indexOf(status.targetPref) + 1) % order.length]!
  const { baseUrl, headers } = cfg()
  if (!baseUrl) return
  try {
    const res = await fetch(`${baseUrl}/api/media/control`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'set-target', target: next }),
    })
    if (res.ok) {
      const data = await res.json()
      if (data?.status) {
        status = data.status as MediaStatus
        emit()
      }
    }
  } catch {}
}

export async function setMediaTarget(target: MediaTargetPref): Promise<void> {
  const { baseUrl, headers } = cfg()
  if (!baseUrl) {
    status = { ...status, targetPref: target }
    emit()
    return
  }
  try {
    const res = await fetch(`${baseUrl}/api/media/control`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'set-target', target }),
    })
    if (res.ok) {
      const data = await res.json()
      if (data?.status) {
        status = data.status as MediaStatus
        emit()
      }
    }
  } catch {}
}
