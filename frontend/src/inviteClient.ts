import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { storageSet } from 'even-toolkit/storage'
import { store } from './store'
import { bootstrap, checkHealth } from './api'
import { getAiChatSlots, updateAiChatSlot } from './grokClient'
import { getHubPrefs, updateHubPrefs } from './hubConfig'
import { getVoiceWakeStatus, toggleVoiceWakeFromUi } from './voiceWakeClient'

const LS_URL = 'cc-g2.backendUrl'
const LS_TOK = 'cc-g2.token'
const DEFAULT_HOSTED_URL = 'https://api.om3ga.ai'

export interface InviteActivationNotice {
  label: string
  includeAi: boolean
  reclaimed: boolean
}

let lastNotice: InviteActivationNotice | null = null
const noticeSubs = new Set<() => void>()

export function getLastInviteNotice(): InviteActivationNotice | null {
  return lastNotice
}

export function clearLastInviteNotice(): void {
  lastNotice = null
  noticeSubs.forEach((fn) => fn())
}

export function subscribeInviteNotice(fn: () => void): () => void {
  noticeSubs.add(fn)
  return () => {
    noticeSubs.delete(fn)
  }
}

async function readEvenUserIdentity(): Promise<{ evenUid: string; evenName: string }> {
  try {
    const bridge = await Promise.race([
      waitForEvenAppBridge(),
      new Promise<null>((r) => setTimeout(() => r(null), 2000)),
    ])
    if (!bridge || typeof bridge.getUserInfo !== 'function') {
      return { evenUid: '', evenName: '' }
    }
    const info = (await Promise.race([
      bridge.getUserInfo(),
      new Promise<null>((r) => setTimeout(() => r(null), 2000)),
    ])) as { uid?: string | number; name?: string } | null
    const evenUid = info?.uid != null ? String(info.uid).trim() : ''
    const evenName = typeof info?.name === 'string' ? info.name.trim() : ''
    return { evenUid, evenName }
  } catch {
    return { evenUid: '', evenName: '' }
  }
}

export async function redeemInviteCode(
  rawCode: string,
  apiBase = DEFAULT_HOSTED_URL
): Promise<{ ok: boolean; label?: string; includeAi?: boolean; error?: string }> {
  const cleaned = rawCode.trim().toUpperCase()
  if (!cleaned) {
    return { ok: false, error: 'Enter your invite code first.' }
  }

  const { evenUid, evenName } = await readEvenUserIdentity()
  const base = apiBase.replace(/\/+$/, '')

  try {
    const res = await fetch(`${base}/api/public/hub/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ code: cleaned, evenUid, evenName }),
    })
    const body = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      backendUrl?: string
      token?: string
      label?: string
      includeAi?: boolean
      reclaimed?: boolean
      error?: string
    }

    if (!res.ok || !body.ok || !body.token) {
      return {
        ok: false,
        error: body.error || `Invite activation failed (HTTP ${res.status}).`,
      }
    }

    const url = (body.backendUrl || base).replace(/\/+$/, '')
    const token = body.token.trim()

    await Promise.all([
      storageSet(LS_URL, url).catch(() => {}),
      storageSet(LS_TOK, token).catch(() => {}),
    ])
    store.setCredentials(url, token)

    const health = await checkHealth(url, token)
    if (health.ok) {
      store.setHostedMode(Boolean(health.hostedMode))
      store.setConnection('ok')
      await bootstrap()
    } else {
      store.setHostedMode(true)
      store.setConnection('error', health.reason ?? 'Health check failed after invite activation')
    }

    // Auto-wire Slot 1 Grok (server-side beta key) & unhide AI Chat if bundled
    if (body.includeAi !== false) {
      const slot1 = getAiChatSlots()[0]
      if (!slot1 || slot1.provider === 'none' || !slot1.apiKey.trim()) {
        updateAiChatSlot('slot1', {
          provider: 'grok',
          apiKey: '',
          webSearch: true,
        })
      }
      const prefs = getHubPrefs()
      if (prefs.hiddenModules.includes('grok')) {
        updateHubPrefs({
          hiddenModules: prefs.hiddenModules.filter((m) => m !== 'grok'),
        })
      }
    }

    // Enable "Hey Omega" hands-free voice wake automatically
    if (!getVoiceWakeStatus().enabled) {
      void toggleVoiceWakeFromUi()
    }

    lastNotice = {
      label: body.label || 'Beta Tester',
      includeAi: body.includeAi !== false,
      reclaimed: Boolean(body.reclaimed),
    }
    noticeSubs.forEach((fn) => fn())

    return {
      ok: true,
      label: lastNotice.label,
      includeAi: lastNotice.includeAi,
    }
  } catch (err) {
    return {
      ok: false,
      error: (err as Error).message || 'Could not reach api.om3ga.ai. Check internet connection.',
    }
  }
}
