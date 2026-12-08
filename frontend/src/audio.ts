import { waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { hasMicConsent, requestMicConsent } from './micConsent'

// Unified G2 BLE microphone multiplexer:
// - Foreground capture (`startCapture` / `stopCapture`) gets exclusive audio while active.
// - Clear Voice tap (`setClearVoiceAudioTap`) takes priority over the background wake tap
//   so only one transcription pipeline runs at a time without cycling BLE audio.
// - Background tap (`setBackgroundAudioTap` for "Hey OM3GA") runs whenever both are idle.

let chunks: Uint8Array[] = []
let unsubscribe: (() => void) | null = null
let hwOpen = false
let fgActive = false
let bgTap: ((pcm: Uint8Array) => void) | null = null
// Page-lifecycle emergency release: the Even app can dismiss the WebView without
// unmounting React, so this closes the G2 BLE mic from pagehide/visibility events.
export async function emergencyReleaseAudio(): Promise<void> {
  try {
    fgActive = false
    bgTap = null
    cvTap = null
    bgPacketCount = 0
    lastBgPacketAt = 0
    bgOpenedAt = 0
    if (!hwOpen) return
    unsubscribe?.()
    unsubscribe = null
    hwOpen = false
    const bridge = await Promise.race([
      getBridge(),
      new Promise<null>((r) => setTimeout(() => r(null), 800)),
    ])
    if (bridge) await bridge.audioControl(false)
  } catch {}
}

export interface AudioFrameMeta {
  speakerRole?: string
  direction?: number | null
}

let cvTap: ((pcm: Uint8Array, meta?: AudioFrameMeta) => void) | null = null
let bgPacketCount = 0
let lastBgPacketAt = 0
let bgOpenedAt = 0
let syncPromise: Promise<boolean> | null = null

async function getBridge() {
  return waitForEvenAppBridge()
}

function toUint8(pcm: unknown): Uint8Array | null {
  if (!pcm) return null
  if (pcm instanceof Uint8Array) return new Uint8Array(pcm)
  if (Array.isArray(pcm)) return new Uint8Array(pcm)
  if (typeof pcm === 'string') {
    try {
      const bin = atob(pcm)
      const out = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
      return out
    } catch {
      return null
    }
  }
  if (typeof pcm === 'object' && pcm && 'buffer' in (pcm as ArrayBufferView)) {
    const v = pcm as ArrayBufferView
    return new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  }
  return null
}

async function ensureHardwareState(): Promise<boolean> {
  if (syncPromise) return syncPromise
  syncPromise = (async () => {
    const wantOpen = fgActive || bgTap !== null || cvTap !== null
    const bridge = await getBridge()

    if (wantOpen && !hwOpen) {
      if (!hasMicConsent()) {
        if (!fgActive && !cvTap) {
          return false
        }
        const reason = cvTap ? 'ClearVoice live captions' : 'Voice commands & dictation'
        const allowed = await requestMicConsent(reason)
        if (!allowed) {
          if (cvTap && !fgActive) cvTap = null
          return false
        }
      }
      unsubscribe?.()
      unsubscribe = bridge.onEvenHubEvent((event) => {
        const ae = event.audioEvent
        if (!ae) return
        const u8 = toUint8(ae.audioPcm as unknown)
        if (!u8 || u8.length === 0) return
        if (fgActive) {
          chunks.push(u8)
        } else if (cvTap) {
          cvTap(u8, {
            speakerRole:
              typeof ae.speakerRole === 'string'
                ? ae.speakerRole
                : typeof (ae as unknown as Record<string, unknown>)['speaker_role'] === 'string'
                  ? String((ae as unknown as Record<string, unknown>)['speaker_role'])
                  : undefined,
            direction: typeof ae.direction === 'number' || ae.direction === null ? ae.direction : undefined,
          })
        } else if (bgTap) {
          bgPacketCount++
          lastBgPacketAt = Date.now()
          bgTap(u8)
        }
      })
      try {
        await bridge.audioControl(true)
        hwOpen = true
        if (bgTap) bgOpenedAt = Date.now()
        return true
      } catch (err) {
        console.warn('[audio] audioControl(true) failed:', err)
        unsubscribe?.()
        unsubscribe = null
        hwOpen = false
        return false
      }
    }

    if (!wantOpen && hwOpen) {
      try {
        await bridge.audioControl(false)
      } catch (err) {
        console.warn('[audio] audioControl(false) failed:', err)
      }
      unsubscribe?.()
      unsubscribe = null
      hwOpen = false
    }
    return hwOpen
  })()

  try {
    return await syncPromise
  } finally {
    syncPromise = null
  }
}

export async function startCapture(): Promise<void> {
  if (fgActive) return
  chunks = []
  fgActive = true
  const ok = await ensureHardwareState()
  if (!ok) {
    fgActive = false
    throw new Error('Failed to open glasses microphone')
  }
}

export async function stopCapture(): Promise<Uint8Array | null> {
  if (!fgActive) return null
  fgActive = false
  const captured = chunks
  chunks = []
  await ensureHardwareState()

  if (captured.length === 0) return null
  const total = captured.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of captured) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export async function setBackgroundAudioTap(
  tap: ((pcm: Uint8Array) => void) | null
): Promise<boolean> {
  bgTap = tap
  if (!tap) {
    bgPacketCount = 0
    lastBgPacketAt = 0
    bgOpenedAt = 0
  } else {
    bgOpenedAt = Date.now()
  }
  return ensureHardwareState()
}

export async function setClearVoiceAudioTap(
  tap: ((pcm: Uint8Array, meta?: AudioFrameMeta) => void) | null
): Promise<boolean> {
  cvTap = tap
  return ensureHardwareState()
}

export function isGlassesMicActive(): boolean {
  return fgActive
}

export function isBackgroundMicRunning(): boolean {
  return hwOpen && bgTap !== null
}

export function isClearVoiceMicRunning(): boolean {
  return hwOpen && cvTap !== null
}

export function getBackgroundMicPacketCount(): number {
  return bgPacketCount
}

export function getLastBackgroundPacketAt(): number {
  return lastBgPacketAt
}

export function getBackgroundOpenedAt(): number {
  return bgOpenedAt
}

export async function restartBackgroundAudioTap(): Promise<boolean> {
  if (fgActive || cvTap !== null || bgTap === null) return hwOpen
  if (syncPromise) return syncPromise
  try {
    const bridge = await getBridge()
    if (hwOpen) {
      try {
        await bridge.audioControl(false)
      } catch {}
      unsubscribe?.()
      unsubscribe = null
      hwOpen = false
    }
    await new Promise((r) => setTimeout(r, 150))
    lastBgPacketAt = 0
    bgOpenedAt = Date.now()
    return await ensureHardwareState()
  } catch {
    return false
  }
}
