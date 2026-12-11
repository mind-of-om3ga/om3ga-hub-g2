import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { store } from './store'

type HydrateCallback = (raw: string) => void

const cache = new Map<string, string>()
const watchers = new Map<string, Set<HydrateCallback>>()
const dirtyKeys = new Set<string>()
const LOCAL_ONLY_KEYS = new Set<string>(['om3ga_portfolio_api_creds_v1', 'om3ga_saved_md_files_v1'])
let serverHydrated = false
let started = false

let resolveBarrier: (() => void) | null = null
const hydrationBarrier = new Promise<void>((r) => {
  resolveBarrier = r
})

async function getBridgeFast() {
  try {
    return await Promise.race([
      waitForEvenAppBridge(),
      new Promise<null>((r) => setTimeout(() => r(null), 2500)),
    ])
  } catch {
    return null
  }
}

function backendAuth(): { baseUrl: string; headers: Record<string, string> } | null {
  const { backendUrl, token } = store.getState()
  const baseUrl = (backendUrl || '').replace(/\/+$/, '')
  if (!baseUrl) return null
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers['Authorization'] = `Bearer ${token}`
  return { baseUrl, headers }
}

function isTriviallyEmpty(val: string | undefined | null): boolean {
  if (!val) return true
  const t = val.trim()
  return t === '' || t === '[]' || t === '{}'
}

async function pushToServer(prefsObj: Record<string, string>): Promise<void> {
  const cfg = backendAuth()
  const safePrefs: Record<string, string> = {}
  for (const [k, v] of Object.entries(prefsObj)) {
    if (!LOCAL_ONLY_KEYS.has(k)) safePrefs[k] = v
  }
  if (!cfg || Object.keys(safePrefs).length === 0) return
  try {
    await fetch(`${cfg.baseUrl}/api/ui-prefs`, {
      method: 'POST',
      headers: cfg.headers,
      body: JSON.stringify({ prefs: safePrefs }),
    })
  } catch {}
}

export function waitForPersistenceHydration(): Promise<void> {
  ensureHydrationStarted()
  return hydrationBarrier
}

export function readPersistedSync(key: string): string | null {
  if (cache.has(key)) return cache.get(key)!
  try {
    const v = window.localStorage.getItem(key)
    if (v != null && v !== '') {
      cache.set(key, v)
      return v
    }
  } catch {}
  return null
}

const writeTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function writePersisted(key: string, value: string): void {
  cache.set(key, value)
  dirtyKeys.add(key)

  try { window.localStorage.setItem(key, value) } catch {}

  if (LOCAL_ONLY_KEYS.has(key)) {
    void (async () => {
      const bridge = await getBridgeFast()
      if (bridge) {
        try { await bridge.setLocalStorage(key, value) } catch {}
      }
    })()
    return
  }

  const prev = writeTimers.get(key)
  if (prev) clearTimeout(prev)
  writeTimers.set(
    key,
    setTimeout(() => {
      writeTimers.delete(key)
      const latest = cache.get(key) ?? value
      void (async () => {
        const bridge = await getBridgeFast()
        if (bridge) {
          try { await bridge.setLocalStorage(key, latest) } catch {}
        }
      })()
      if (!LOCAL_ONLY_KEYS.has(key)) void pushToServer({ [key]: latest })
    }, 180)
  )
}

export function registerPersistedKey(key: string, onHydrate: HydrateCallback): () => void {
  let set = watchers.get(key)
  if (!set) {
    set = new Set()
    watchers.set(key, set)
  }
  set.add(onHydrate)

  const existing = cache.get(key)
  if (existing != null && existing !== '') {
    // Deferred to a microtask: this is called at module scope all over the app, and
    // synchronously re-entering caller module code here can hit bindings still in
    // their temporal dead zone (= blank-screen boot crash on every launch after the
    // first, once the key has a stored value).
    queueMicrotask(() => {
      try { onHydrate(existing) } catch (err) { console.warn('[persist] deferred hydrate failed:', key, err) }
    })
  }

  ensureHydrationStarted()
  void hydrateSingleFromBridge(key)

  return () => {
    set?.delete(onHydrate)
  }
}

async function hydrateSingleFromBridge(key: string): Promise<void> {
  if (dirtyKeys.has(key)) return
  const bridge = await getBridgeFast()
  if (!bridge) return
  try {
    const val = await bridge.getLocalStorage(key)
    if (typeof val === 'string' && val.trim() !== '' && !dirtyKeys.has(key)) {
      const prev = cache.get(key)
      if (isTriviallyEmpty(val) && !isTriviallyEmpty(prev)) return
      if (val !== prev) {
        cache.set(key, val)
        try { window.localStorage.setItem(key, val) } catch {}
        watchers.get(key)?.forEach((cb) => cb(val))
      }
    }
  } catch {}
}

async function hydrateFromServerIfAvailable(): Promise<void> {
  const cfg = backendAuth()
  if (!cfg || serverHydrated) return
  try {
    const res = await fetch(`${cfg.baseUrl}/api/ui-prefs`, { headers: cfg.headers })
    if (!res.ok) return
    const data = await res.json()
    const serverPrefs = (data?.prefs ?? {}) as Record<string, string>
    serverHydrated = true

    const bridge = await getBridgeFast()
    const toPushBack: Record<string, string> = {}

    for (const key of watchers.keys()) {
      if (LOCAL_ONLY_KEYS.has(key)) continue
      if (dirtyKeys.has(key)) {
        const localVal = cache.get(key)
        if (localVal && !isTriviallyEmpty(localVal)) toPushBack[key] = localVal
        continue
      }
      const srvVal = serverPrefs[key]
      const curVal = cache.get(key)

      if (typeof srvVal === 'string' && !isTriviallyEmpty(srvVal)) {
        if (isTriviallyEmpty(curVal)) {
          cache.set(key, srvVal)
          try { window.localStorage.setItem(key, srvVal) } catch {}
          if (bridge) {
            try { await bridge.setLocalStorage(key, srvVal) } catch {}
          }
          watchers.get(key)?.forEach((cb) => cb(srvVal))
        } else if (curVal && curVal !== srvVal) {
          toPushBack[key] = curVal
        }
      } else if (curVal && !isTriviallyEmpty(curVal)) {
        toPushBack[key] = curVal
      }
    }

    if (Object.keys(toPushBack).length > 0) {
      void pushToServer(toPushBack)
    }
  } catch {}
}

function ensureHydrationStarted(): void {
  if (started) return
  started = true

  void (async () => {
    const bridge = await getBridgeFast()
    if (bridge) {
      for (const key of watchers.keys()) {
        await hydrateSingleFromBridge(key)
      }
    }
    await hydrateFromServerIfAvailable()
    resolveBarrier?.()
  })()

  store.subscribe(() => {
    if (!serverHydrated && store.getState().backendUrl) {
      void hydrateFromServerIfAvailable()
    }
  })
}
