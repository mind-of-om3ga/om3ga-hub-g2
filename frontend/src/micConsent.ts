import {
  readPersistedSync,
  writePersisted,
  registerPersistedKey,
  waitForPersistenceHydration,
} from './persistStorage'

const LS_MIC_CONSENT_KEY = 'om3ga_mic_consent_v1'

interface MicConsentRecord {
  granted: boolean
  grantedAt: number
  version: number
}

function loadConsent(): boolean {
  try {
    const raw = readPersistedSync(LS_MIC_CONSENT_KEY)
    if (!raw) return false
    const parsed = JSON.parse(raw) as Partial<MicConsentRecord>
    return parsed?.granted === true
  } catch {
    return false
  }
}

let granted = loadConsent()
let pendingReason: string | null = null
let pendingResolvers: Array<(allowed: boolean) => void> = []
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((fn) => fn())
}

registerPersistedKey(LS_MIC_CONSENT_KEY, () => {
  const next = loadConsent()
  if (next !== granted) {
    granted = next
    if (granted && pendingResolvers.length > 0) {
      const resolvers = pendingResolvers
      pendingResolvers = []
      pendingReason = null
      resolvers.forEach((r) => r(true))
    }
    emit()
  }
})

export function hasMicConsent(): boolean {
  return granted
}

export function grantMicConsent(): void {
  granted = true
  const rec: MicConsentRecord = { granted: true, grantedAt: Date.now(), version: 1 }
  writePersisted(LS_MIC_CONSENT_KEY, JSON.stringify(rec))
  emit()
}

export function revokeMicConsent(): void {
  granted = false
  const rec: MicConsentRecord = { granted: false, grantedAt: 0, version: 1 }
  writePersisted(LS_MIC_CONSENT_KEY, JSON.stringify(rec))
  emit()
}

export function getPendingMicConsent(): { reason: string } | null {
  return pendingReason ? { reason: pendingReason } : null
}

export function subscribeMicConsent(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function resolveMicConsent(allowed: boolean): void {
  if (allowed) {
    grantMicConsent()
  }
  const resolvers = pendingResolvers
  pendingResolvers = []
  pendingReason = null
  emit()
  resolvers.forEach((r) => r(allowed))
}

export async function requestMicConsent(reason = 'Voice commands & live captions'): Promise<boolean> {
  if (granted) return true
  await waitForPersistenceHydration()
  if (loadConsent()) {
    granted = true
    return true
  }
  return new Promise<boolean>((resolve) => {
    pendingResolvers.push(resolve)
    if (!pendingReason) {
      pendingReason = reason
      emit()
    }
  })
}
