import { store } from './store'

export interface MarkdownSyncStatus {
  enabled: boolean
  exportDir: string
  resolvedDir: string
  lastSyncAt: number
  notesCount: number
  grokCount: number
}

export type MaybeMarkdownSyncStatus = MarkdownSyncStatus | null

function cfg(): { baseUrl: string; headers: Record<string, string> } {
  const { backendUrl, token } = store.getState()
  const baseUrl = (backendUrl || '').replace(/\/+$/, '')
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  return { baseUrl, headers }
}

export async function fetchMarkdownSyncStatus(): Promise<MaybeMarkdownSyncStatus> {
  const { baseUrl, headers } = cfg()
  if (!baseUrl) return null
  try {
    const res = await fetch(`${baseUrl}/api/markdown-sync`, { headers })
    if (res.ok) {
      const d = await res.json()
      return (d?.status as MarkdownSyncStatus) ?? null
    }
  } catch {}
  return null
}

export async function saveMarkdownSyncConfig(patch: { enabled?: boolean; exportDir?: string }): Promise<MaybeMarkdownSyncStatus> {
  const { baseUrl, headers } = cfg()
  if (!baseUrl) return null
  try {
    const res = await fetch(`${baseUrl}/api/markdown-sync`, {
      method: 'POST',
      headers,
      body: JSON.stringify(patch),
    })
    if (res.ok) {
      const d = await res.json()
      return (d?.status as MarkdownSyncStatus) ?? null
    }
  } catch {}
  return null
}

export async function triggerMarkdownSyncNow(): Promise<MaybeMarkdownSyncStatus> {
  const { baseUrl, headers } = cfg()
  if (!baseUrl) return null
  try {
    const res = await fetch(`${baseUrl}/api/markdown-sync/run`, {
      method: 'POST',
      headers,
      body: '{}',
    })
    if (res.ok) {
      const d = await res.json()
      return (d?.status as MarkdownSyncStatus) ?? null
    }
  } catch {}
  return null
}
