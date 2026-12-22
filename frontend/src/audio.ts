import { AudioInputSource, waitForEvenAppBridge } from '@evenrealities/even_hub_sdk'
import { hasMicConsent, requestMicConsent } from './micConsent'

// Unified G2 BLE microphone multiplexer:
// - Foreground capture (`startCapture` / `stopCapture`) gets exclusive audio while active.
// - Clear Voice tap (`setClearVoiceAudioTap`) takes priority over the background wake tap
//   so only one transcription pipeline runs at a time without cycling BLE audio.
// - Background tap (`setBackgroundAudioTap` for "Hey OM3GA") runs whenever both are idle.

let chunks: Uint8Array[] = []
let unsubscribe: (() => void) | null = null
let hwOpen = false
let hwSource: AudioInputSource | null = null
let fgActive = false
let fgSource: AudioInputSource = AudioInputSource.Glasses
let cvSource: AudioInputSource = AudioInputSource.Glasses
let fgOnLevel: ((rms: number) => void) | null = null
let fgAutoStopSilenceMs = 0
let fgInitialWaitMs = 0
let fgMaxDurationMs = 0
let fgOnAutoStop: (() => void) | null = null
let fgStartedAt = 0
let fgHeardSpeech = false
let fgSpeechStartAt = 0
let fgLastSpeechAt = 0
let fgNoiseFloor = 0.014
let fgAutoStopFired = false
let fgWatchdog: ReturnType<typeof setInterval> | null = null
let bgTap: ((pcm: Uint8Array) => void) | null = null
let dictTap: ((pcm: Uint8Array) => void) | null = null

export type MicCaptureSource = 'glasses' | 'phone'

export interface CaptureOptions {
  source?: MicCaptureSource
  onLevel?: (rms: number) => void
  autoStopSilenceMs?: number
  initialWaitMs?: number
  maxDurationMs?: number
  onAutoStop?: () => void
}

function clearFgVad(): void {
  if (fgWatchdog) {
    clearInterval(fgWatchdog)
    fgWatchdog = null
  }
  fgAutoStopSilenceMs = 0
  fgInitialWaitMs = 0
  fgMaxDurationMs = 0
  fgOnAutoStop = null
  fgOnLevel = null
  fgHeardSpeech = false
  fgSpeechStartAt = 0
  fgLastSpeechAt = 0
  fgAutoStopFired = false
}

function triggerFgAutoStop(): void {
  if (!fgActive || fgAutoStopFired) return
  fgAutoStopFired = true
  const cb = fgOnAutoStop
  if (fgWatchdog) {
    clearInterval(fgWatchdog)
    fgWatchdog = null
  }
  if (cb) cb()
}

function feedFgVad(u8: Uint8Array): void {
  if (!fgActive) return
  const wantVad = !fgAutoStopFired && Boolean(fgOnAutoStop) && fgAutoStopSilenceMs > 0
  if (!wantVad && !fgOnLevel) return
  const sampleCount = Math.floor(u8.byteLength / 2)
  if (sampleCount <= 0) return
  const dv = new DataView(u8.buffer, u8.byteOffset, sampleCount * 2)
  let sumSq = 0
  for (let i = 0; i < sampleCount; i++) {
    const norm = dv.getInt16(i * 2, true) / 32768
    sumSq += norm * norm
  }
  const rms = Math.sqrt(sumSq / sampleCount)
  if (fgOnLevel) fgOnLevel(rms)
  if (!wantVad) return
  const now = Date.now()
  const thresh = Math.min(0.24, Math.max(0.008, fgNoiseFloor * 1.9))
  if (rms > thresh) {
    fgNoiseFloor = fgNoiseFloor * 0.985 + rms * 0.015
    if (!fgHeardSpeech) {
      fgHeardSpeech = true
      fgSpeechStartAt = now
    }
    fgLastSpeechAt = now
  } else {
    fgNoiseFloor = fgNoiseFloor * 0.93 + rms * 0.07
    if (
      fgHeardSpeech &&
      now - fgSpeechStartAt >= 350 &&
      now - fgLastSpeechAt >= fgAutoStopSilenceMs
    ) {
      triggerFgAutoStop()
    }
  }
}
// Page-lifecycle emergency release: the Even app can dismiss the WebView without
// unmounting React, so this closes the G2 BLE mic from pagehide/visibility events.
export async function emergencyReleaseAudio(): Promise<void> {
  try {
    fgActive = false
    clearFgVad()
    bgTap = null
    cvTap = null
    cvAllowBg = false
    cvSource = AudioInputSource.Glasses
    dictTap = null
    bgPacketCount = 0
    lastBgPacketAt = 0
    bgOpenedAt = 0
    if (!hwOpen) return
    unsubscribe?.()
    unsubscribe = null
    hwOpen = false
    hwSource = null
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
let cvAllowBg = false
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
    const wantOpen = fgActive || bgTap !== null || cvTap !== null || dictTap !== null
    const wantSource: AudioInputSource = fgActive ? fgSource : cvTap ? cvSource : AudioInputSource.Glasses
    const bridge = await getBridge()

    // Switch hardware mic cleanly when moving between Glasses and Phone sources
    if (wantOpen && hwOpen && hwSource !== wantSource) {
      try {
        await bridge.audioControl(false)
      } catch (err) {
        console.warn('[audio] audioControl(false) before source switch failed:', err)
      }
      unsubscribe?.()
      unsubscribe = null
      hwOpen = false
      hwSource = null
      await new Promise((r) => setTimeout(r, 120))
    }

    if (wantOpen && !hwOpen) {
      if (!hasMicConsent()) {
        if (!fgActive && !cvTap && !dictTap) {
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
        if (dictTap) {
          try { dictTap(u8) } catch {}
        }
        if (fgActive) {
          chunks.push(u8)
          feedFgVad(u8)
          if (bgTap) {
            bgPacketCount++
            lastBgPacketAt = Date.now()
            try { bgTap(u8) } catch {}
          }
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
          if (cvAllowBg && bgTap) {
            bgPacketCount++
            lastBgPacketAt = Date.now()
            try { bgTap(u8) } catch {}
          }
        } else if (bgTap) {
          bgPacketCount++
          lastBgPacketAt = Date.now()
          bgTap(u8)
        }
      })
      try {
        const opened = await bridge.audioControl(true, wantSource)
        if (opened === false) throw new Error(`audioControl(true, ${wantSource}) returned false`)
        hwOpen = true
        hwSource = wantSource
        if (bgTap) bgOpenedAt = Date.now()
        return true
      } catch (err) {
        console.warn('[audio] audioControl(true) failed:', err)
        unsubscribe?.()
        unsubscribe = null
        hwOpen = false
        hwSource = null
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
      hwSource = null
    }
    return hwOpen
  })()

  try {
    return await syncPromise
  } finally {
    syncPromise = null
  }
}

export async function startCapture(opts?: CaptureOptions): Promise<void> {
  if (fgActive) return
  chunks = []
  clearFgVad()
  fgActive = true
  fgSource = opts?.source === 'phone' ? AudioInputSource.Phone : AudioInputSource.Glasses
  fgOnLevel = opts?.onLevel ?? null
  fgStartedAt = Date.now()
  fgNoiseFloor = 0.014
  fgAutoStopSilenceMs = opts?.autoStopSilenceMs ?? 0
  fgInitialWaitMs = opts?.initialWaitMs ?? 0
  fgMaxDurationMs = opts?.maxDurationMs ?? 0
  fgOnAutoStop = opts?.onAutoStop ?? null
  const ok = await ensureHardwareState()
  if (!ok) {
    fgActive = false
    fgSource = AudioInputSource.Glasses
    clearFgVad()
    throw new Error(`Failed to open ${opts?.source === 'phone' ? 'phone' : 'glasses'} microphone`)
  }
  if (fgOnAutoStop && (fgAutoStopSilenceMs > 0 || fgInitialWaitMs > 0 || fgMaxDurationMs > 0)) {
    fgWatchdog = setInterval(() => {
      if (!fgActive || fgAutoStopFired) return
      const now = Date.now()
      if (fgHeardSpeech && fgAutoStopSilenceMs > 0 && now - fgSpeechStartAt >= 350 && now - fgLastSpeechAt >= fgAutoStopSilenceMs) {
        triggerFgAutoStop()
        return
      }
      if (!fgHeardSpeech && fgInitialWaitMs > 0 && now - fgStartedAt >= fgInitialWaitMs) {
        triggerFgAutoStop()
        return
      }
      if (fgMaxDurationMs > 0 && now - fgStartedAt >= fgMaxDurationMs) {
        triggerFgAutoStop()
      }
    }, 250)
  }
}

export async function stopCapture(): Promise<Uint8Array | null> {
  if (!fgActive) return null
  fgActive = false
  fgSource = AudioInputSource.Glasses
  clearFgVad()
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
  tap: ((pcm: Uint8Array, meta?: AudioFrameMeta) => void) | null,
  source: MicCaptureSource = 'glasses',
  allowWake = false
): Promise<boolean> {
  cvTap = tap
  cvAllowBg = Boolean(tap && allowWake)
  cvSource = tap && source === 'phone' ? AudioInputSource.Phone : AudioInputSource.Glasses
  return ensureHardwareState()
}

export async function setDictationAudioTap(
  tap: ((pcm: Uint8Array) => void) | null
): Promise<boolean> {
  dictTap = tap
  return ensureHardwareState()
}

export function isDictationMicRunning(): boolean {
  return hwOpen && dictTap !== null
}

export function isGlassesMicActive(): boolean {
  return fgActive
}

export function isBackgroundMicRunning(): boolean {
  return hwOpen && bgTap !== null
}

export function isClearVoiceMicRunning(): boolean {
  return hwOpen && cvTap !== null && !cvAllowBg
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
      hwSource = null
    }
    await new Promise((r) => setTimeout(r, 150))
    lastBgPacketAt = 0
    bgOpenedAt = Date.now()
    return await ensureHardwareState()
  } catch {
    return false
  }
}
