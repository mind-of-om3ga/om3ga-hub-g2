import { isMdAutoSaveEnabled, saveClearVoiceTranscriptAsMd, type SavedMdFile } from './mdFilesClient'
import {
  transcribeClearVoiceAudio,
  getLastClearVoiceEngine,
  fetchVoiceprintStatus,
  enrollVoiceprintAudio,
  clearVoiceprintProfile,
  signBiometricConsent,
} from './api'
import {
  isGlassesMicActive,
  setClearVoiceAudioTap,
  startCapture,
  stopCapture,
  type AudioFrameMeta,
} from './audio'
import { createNoteItem } from './hubExtrasClient'
import { getHubPrefs, updateHubPrefs } from './hubConfig'
import {
  setDisplayOff,
  validateBrightnessForClearVoice,
  type DisplayBrightnessLevel,
} from './displayState'
import { store } from './store'

export type ClearVoiceGate = 'wide' | 'table' | 'tight'
export type MovieMicSource = 'phone' | 'glasses'
export type MovieSensitivity = 'low' | 'normal' | 'high' | 'max'

export interface ClearVoiceEntry {
  id: number
  text: string
  ts: number
  peakRms: number
  isSelf: boolean
}

export interface ClearVoiceSettings {
  gate: ClearVoiceGate
  filterSelf: boolean
  dimOwnVoice: boolean
  dimSelfPeak: number
  voiceprintThreshold: number
  clearView: boolean
  saveOnExit: boolean
  movieMicSource: MovieMicSource
  movieSensitivity: MovieSensitivity
  moviePosPct: number
}

export interface ClearVoiceState {
  active: boolean
  movieMode: boolean
  frozen: boolean
  blinkOn: boolean
  transcribing: boolean
  engine: 'pc' | 'local'
  gate: ClearVoiceGate
  filterSelf: boolean
  dimOwnVoice: boolean
  dimSelfPeak: number
  voiceprintThreshold: number
  voiceprintSamples: number
  voiceprintModelLoaded: boolean
  voiceprintEnrolling: boolean
  voiceprintCountdown: number
  voiceprintMessage: string
  voiceprintConsentAt: number | null
  voiceprintEnrolledAt: number | null
  voiceprintHostedEnabled: boolean
  voiceprintRegionAllowed: boolean
  voiceprintRegionReason: string | null
  clearView: boolean
  saveOnExit: boolean
  selectedAction: 0 | 1 | 2 | 3 | 4
  scrollOffset: number
  entries: ClearVoiceEntry[]
  ambientFloor: number
  lastPeakRms: number
  lastAvgRms: number
  lastSpeakerSim: number | null
  lastRole: string
  lastDimmed: boolean
  selfSkippedCount: number
  statusFlash: string
  micError: string
  movieMicSource: MovieMicSource
  movieSensitivity: MovieSensitivity
  moviePosPct: number
  movieInputLevel: number
  movieMicEngine: 'web-phone' | 'sdk-phone' | 'glasses'
}

interface ClearVoiceJob {
  pcm: Uint8Array
  peakRms: number
  avgRms: number
  selfFrames: number
  otherFrames: number
}

const LS_KEY = 'om3ga_clear_voice_v2'
const TARGET_SR = 16000
const RING_SECONDS = 16
const RING_LEN = TARGET_SR * RING_SECONDS
const PRE_ROLL_SAMPLES = Math.round(TARGET_SR * 0.50)
const OVERLAP_SAMPLES = Math.round(TARGET_SR * 0.30)
const MIN_CHUNK_SAMPLES = Math.round(TARGET_SR * 0.32)
const SOFT_CUT_SAMPLES = Math.round(TARGET_SR * 1.4)
const MAX_CHUNK_SAMPLES = Math.round(TARGET_SR * 2.2)
const SILENCE_CUT_MS = 260
const BLINK_ON_MS = 750
const BLINK_OFF_MS = 280
const ACTION_DEBOUNCE_MS = 140
const MAX_ENTRIES = 60
const MAX_QUEUE_LEN = 8

// Default close-mic peak threshold (retained for settings compatibility)
const DEFAULT_DIM_SELF_PEAK_RMS = 0.14
// Default TitaNet cosine similarity threshold for own-voice verification
const DEFAULT_VP_THRESHOLD = 0.48

const GATE_PARAMS: Record<ClearVoiceGate, { mult: number; minThresh: number; shortLabel: string; label: string }> = {
  wide: { mult: 1.75, minThresh: 0.0026, shortLabel: 'Wide', label: 'WIDE' },
  table: { mult: 2.2, minThresh: 0.0038, shortLabel: 'Norm', label: 'NORMAL' },
  tight: { mult: 3.0, minThresh: 0.0065, shortLabel: 'Tight', label: 'TIGHT' },
}

const MOVIE_SOFT_CUT_SAMPLES = Math.round(TARGET_SR * 0.90)
const MOVIE_MAX_CHUNK_SAMPLES = Math.round(TARGET_SR * 1.65)
const MOVIE_OVERLAP_SAMPLES = Math.round(TARGET_SR * 0.22)
const MOVIE_SILENCE_CUT_MS = 180
const MOVIE_MAX_QUEUE_LEN = 2

const MOVIE_SENS_PARAMS: Record<
  MovieSensitivity,
  { mult: number; minThresh: number; gain: number; targetRms: number; maxBoost: number; label: string }
> = {
  low: { mult: 1.65, minThresh: 0.0024, gain: 1.15, targetRms: 0.085, maxBoost: 2.2, label: 'LOW' },
  normal: { mult: 1.45, minThresh: 0.0016, gain: 1.85, targetRms: 0.11, maxBoost: 3.4, label: 'NORMAL' },
  high: { mult: 1.28, minThresh: 0.0010, gain: 2.9, targetRms: 0.135, maxBoost: 4.8, label: 'HIGH' },
  max: { mult: 1.15, minThresh: 0.0006, gain: 4.2, targetRms: 0.155, maxBoost: 6.2, label: 'MAX' },
}

let movieInputLevel = 0
let movieLevelEmitAt = 0
let movieMicEngine: 'web-phone' | 'sdk-phone' | 'glasses' = 'glasses'
let movieWebMicStop: (() => Promise<void>) | null = null

function loadSettings(): ClearVoiceSettings {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ClearVoiceSettings>
      const gate: ClearVoiceGate =
        parsed.gate === 'wide' || parsed.gate === 'tight' ? parsed.gate : 'table'
      const dimSelfPeak =
        typeof parsed.dimSelfPeak === 'number' && parsed.dimSelfPeak >= 0.03 && parsed.dimSelfPeak <= 0.60
          ? parsed.dimSelfPeak
          : DEFAULT_DIM_SELF_PEAK_RMS
      const voiceprintThreshold =
        typeof parsed.voiceprintThreshold === 'number' &&
        parsed.voiceprintThreshold >= 0.25 &&
        parsed.voiceprintThreshold <= 0.80
          ? parsed.voiceprintThreshold
          : DEFAULT_VP_THRESHOLD
      return {
        gate,
        filterSelf: parsed.filterSelf === true,
        dimOwnVoice: parsed.dimOwnVoice !== false,
        dimSelfPeak,
        voiceprintThreshold,
        clearView: parsed.clearView === true,
        saveOnExit: parsed.saveOnExit === true,
        movieMicSource: parsed.movieMicSource === 'glasses' ? 'glasses' : 'phone',
        movieSensitivity:
          parsed.movieSensitivity === 'low' ||
          parsed.movieSensitivity === 'normal' ||
          parsed.movieSensitivity === 'max'
            ? parsed.movieSensitivity
            : 'high',
        moviePosPct:
          typeof parsed.moviePosPct === 'number' && Number.isFinite(parsed.moviePosPct)
            ? Math.max(0, Math.min(100, Math.round(parsed.moviePosPct)))
            : 0,
      }
    }
  } catch {}
  return {
    gate: 'table',
    filterSelf: false,
    dimOwnVoice: true,
    dimSelfPeak: DEFAULT_DIM_SELF_PEAK_RMS,
    voiceprintThreshold: DEFAULT_VP_THRESHOLD,
    clearView: false,
    saveOnExit: false,
    movieMicSource: 'phone',
    movieSensitivity: 'high',
    moviePosPct: 0,
  }
}

function saveSettings(s: ClearVoiceSettings): void {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s))
  } catch {}
}

let settings: ClearVoiceSettings = loadSettings()
let active = false
let movieMode = false
let preMovieBrightness: DisplayBrightnessLevel | null = null
let frozen = false
let blinkOn = true
let blinkTimer: ReturnType<typeof setTimeout> | null = null
let transcribing = false
let selectedAction: 0 | 1 | 2 | 3 | 4 = 0
let scrollOffset = 0
let lastActionMoveMs = 0

let entries: ClearVoiceEntry[] = []
let nextEntryId = 1
let savedThisSession = false
let ambientFloor = 0.003
let lastPeakRms = 0
let lastAvgRms = 0
let lastSpeakerSim: number | null = null
let lastRole = 'no-vp'
let lastDimmed = false
const VP_CACHE_KEY = 'om3ga_vp_samples_v1'
function readCachedVpSamples(): number {
  try {
    const n = Number(localStorage.getItem(VP_CACHE_KEY) || '0')
    return Number.isFinite(n) && n > 0 ? Math.min(5, Math.floor(n)) : 0
  } catch {
    return 0
  }
}
function writeCachedVpSamples(n: number): void {
  try {
    localStorage.setItem(VP_CACHE_KEY, String(Math.max(0, Math.min(5, Math.floor(n)))))
  } catch {}
}

let voiceprintSamples = readCachedVpSamples()
let voiceprintModelLoaded = voiceprintSamples > 0
let voiceprintEnrolling = false
let voiceprintCountdown = 0
let voiceprintMessage = ''
let vpConsentAt: number | null = null
let vpPolicyVersion = 'vp-2026-12-06'
let vpHostedEnabled = true
let vpEnrolledAt: number | null = null
let vpRegionAllowed = true
let vpRegionReason: string | null = null
let vpRetryTimer: ReturnType<typeof setTimeout> | null = null
let selfSkippedCount = 0
let statusFlash = ''
let statusFlashUntil = 0
let micError = ''

const ringBuf = new Int16Array(RING_LEN)
let totalWritten = 0
let inSpeech = false
let speechStartSample = 0
let lastVoiceMs = 0
let uttPeakRms = 0
let uttSumRms = 0
let uttChunkCount = 0
let uttSelfFrames = 0
let uttOtherFrames = 0
const jobQueue: ClearVoiceJob[] = []

const subs = new Set<() => void>()
function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeClearVoice(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function flashClearVoiceStatus(msg: string, durationMs = 2400): void {
  statusFlash = msg
  statusFlashUntil = Date.now() + durationMs
  emit()
  setTimeout(() => {
    if (Date.now() >= statusFlashUntil) {
      statusFlash = ''
      emit()
    }
  }, durationMs + 60)
}

function stopBlinkLoop(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer)
    blinkTimer = null
  }
  blinkOn = true
}

function scheduleNextBlink(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer)
    blinkTimer = null
  }
  if (!active || frozen || entries.length > 0) {
    blinkOn = true
    return
  }
  const delay = blinkOn ? BLINK_ON_MS : BLINK_OFF_MS
  blinkTimer = setTimeout(() => {
    blinkTimer = null
    if (!active || frozen || entries.length > 0) {
      blinkOn = true
      emit()
      return
    }
    blinkOn = !blinkOn
    emit()
    scheduleNextBlink()
  }, delay)
}

function startBlinkImmediate(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer)
    blinkTimer = null
  }
  blinkOn = true
  emit()
  scheduleNextBlink()
}

export function isClearVoiceActive(): boolean {
  return active
}

export function getClearVoiceSettings(): ClearVoiceSettings {
  return { ...settings }
}

export function getClearVoiceGateShort(g: ClearVoiceGate = settings.gate): string {
  return GATE_PARAMS[g].shortLabel
}

export function getClearVoiceGateLabel(g: ClearVoiceGate = settings.gate): string {
  return GATE_PARAMS[g].label
}

export function isClearVoiceDimFloorActive(): boolean {
  return active && !movieMode && settings.dimOwnVoice
}

export function getClearVoiceState(): ClearVoiceState {
  return {
    active,
    movieMode,
    frozen,
    blinkOn,
    transcribing,
    engine: getLastClearVoiceEngine(),
    gate: settings.gate,
    filterSelf: settings.filterSelf,
    dimOwnVoice: settings.dimOwnVoice,
    dimSelfPeak: settings.dimSelfPeak,
    voiceprintThreshold: settings.voiceprintThreshold,
    voiceprintSamples,
    voiceprintModelLoaded,
    voiceprintEnrolling,
    voiceprintCountdown,
    voiceprintMessage,
    voiceprintConsentAt: vpConsentAt,
    voiceprintEnrolledAt: vpEnrolledAt,
    voiceprintHostedEnabled: vpHostedEnabled,
    voiceprintRegionAllowed: vpRegionAllowed,
    voiceprintRegionReason: vpRegionReason,
    clearView: settings.clearView,
    saveOnExit: settings.saveOnExit,
    selectedAction,
    scrollOffset,
    entries,
    ambientFloor,
    lastPeakRms,
    lastAvgRms,
    lastSpeakerSim,
    lastRole,
    lastDimmed,
    selfSkippedCount,
    statusFlash: Date.now() < statusFlashUntil ? statusFlash : '',
    micError,
    movieMicSource: settings.movieMicSource,
    movieSensitivity: settings.movieSensitivity,
    moviePosPct: settings.moviePosPct,
    movieInputLevel,
    movieMicEngine,
  }
}

export function setClearVoiceGate(gate: ClearVoiceGate): void {
  settings = { ...settings, gate }
  saveSettings(settings)
  if (active) flashClearVoiceStatus(`Gate: ${GATE_PARAMS[gate].label}`, 1500)
  else emit()
}

export function cycleClearVoiceGate(): ClearVoiceGate {
  const order: ClearVoiceGate[] = ['wide', 'table', 'tight']
  const next = order[(order.indexOf(settings.gate) + 1) % order.length]!
  setClearVoiceGate(next)
  return next
}

export function toggleClearVoiceClearView(): boolean {
  settings = { ...settings, clearView: !settings.clearView }
  saveSettings(settings)
  emit()
  return settings.clearView
}

export function toggleClearVoiceSaveOnExit(): boolean {
  settings = { ...settings, saveOnExit: !settings.saveOnExit }
  saveSettings(settings)
  emit()
  return settings.saveOnExit
}

export function toggleClearVoiceDimOwnVoice(): boolean {
  const nextVal = !settings.dimOwnVoice
  settings = { ...settings, dimOwnVoice: nextVal }
  saveSettings(settings)
  if (active && !movieMode && nextVal && getHubPrefs().displayBrightness <= 1) {
    updateHubPrefs({ displayBrightness: 2 })
  }
  if (active) {
    flashClearVoiceStatus(nextVal ? 'Dim Own Voice: ON' : 'Dim Own Voice: OFF', 1600)
  } else {
    emit()
  }
  return nextVal
}

export function setClearVoiceDimThreshold(peak: number): void {
  const clamped = Math.max(0.03, Math.min(0.60, Number(peak) || DEFAULT_DIM_SELF_PEAK_RMS))
  settings = { ...settings, dimSelfPeak: clamped }
  saveSettings(settings)
  if (active) flashClearVoiceStatus(`Self Dim Cutoff: ${clamped.toFixed(3)}`, 1500)
  else emit()
}

export function setClearVoicePrintThreshold(thresh: number): void {
  const clamped = Math.max(0.25, Math.min(0.80, Number(thresh) || DEFAULT_VP_THRESHOLD))
  settings = { ...settings, voiceprintThreshold: clamped }
  saveSettings(settings)
  if (active) flashClearVoiceStatus(`Voiceprint Match: ${clamped.toFixed(2)}`, 1500)
  else emit()
}

export async function refreshVoiceprintStatus(attempt = 0): Promise<void> {
  if (vpRetryTimer) {
    clearTimeout(vpRetryTimer)
    vpRetryTimer = null
  }
  try {
    const st = await fetchVoiceprintStatus()
    voiceprintModelLoaded = st.modelLoaded
    voiceprintSamples = st.samples
    vpConsentAt = st.consent?.agreedAt ?? null
    if (st.policyVersion) vpPolicyVersion = st.policyVersion
    vpHostedEnabled = st.hostedEnabled
    vpEnrolledAt = st.enrolledAt
    vpRegionAllowed = st.voiceEnrollmentAllowed
    vpRegionReason = st.voiceEnrollmentReason
    writeCachedVpSamples(st.samples)
    emit()
  } catch {
    if (attempt < 5) {
      const delay = Math.min(8000, 1500 * (attempt + 1))
      vpRetryTimer = setTimeout(() => {
        vpRetryTimer = null
        void refreshVoiceprintStatus(attempt + 1)
      }, delay)
    }
  }
}

export async function signVoiceprintConsent(): Promise<boolean> {
  try {
    const r = await signBiometricConsent(vpPolicyVersion)
    if (r.ok) {
      vpConsentAt = r.agreedAt
      voiceprintMessage = ''
      emit()
      void refreshVoiceprintStatus()
      return true
    }
    voiceprintMessage = 'Consent not recorded - please try again.'
    emit()
    return false
  } catch (err) {
    voiceprintMessage = `Consent failed: ${(err as Error).message || 'network error'}`
    emit()
    return false
  }
}

export async function enrollSelfVoiceprint(reset = false): Promise<boolean> {
  if (voiceprintEnrolling) return false
  if (store.getState().hostedMode && !vpRegionAllowed) {
    voiceprintMessage = 'Voice Profile is not available in your region. ClearVoice live captions work normally without it.'
    emit()
    return false
  }
  if (store.getState().hostedMode && !vpHostedEnabled) {
    voiceprintMessage = 'Hosted voice profiles are not open yet - coming soon.'
    emit()
    return false
  }
  if (store.getState().hostedMode && !vpConsentAt) {
    voiceprintMessage = 'Signed biometric consent is required first - tap Review & Sign Biometric Consent.'
    emit()
    return false
  }
  if (isGlassesMicActive()) {
    voiceprintMessage = 'Glasses mic is busy — wait a second and try again.'
    emit()
    return false
  }
  voiceprintEnrolling = true
  voiceprintCountdown = 6
  voiceprintMessage = 'Speak naturally for 6 seconds into your G2 glasses...'
  emit()

  try {
    await startCapture()
  } catch (err) {
    voiceprintEnrolling = false
    voiceprintCountdown = 0
    voiceprintMessage = `Could not open G2 mic: ${(err as Error).message || 'connect glasses first'}`
    emit()
    return false
  }

  try {
    for (let sec = 6; sec >= 1; sec--) {
      voiceprintCountdown = sec
      voiceprintMessage = `Speak naturally... ${sec}s left`
      emit()
      await new Promise((r) => setTimeout(r, 1000))
    }
    voiceprintCountdown = 0
    voiceprintMessage = 'Saving voiceprint...'
    emit()

    const pcm = await stopCapture()
    if (!pcm || pcm.length < 16000) {
      voiceprintMessage = 'No G2 mic audio received — ensure glasses are worn and connected.'
      return false
    }

    const res = await enrollVoiceprintAudio(pcm, reset)
    voiceprintModelLoaded = true
    voiceprintSamples = res.samples
    writeCachedVpSamples(res.samples)
    const heard = res.transcript ? ` ("${res.transcript.slice(0, 55)}")` : ''
    voiceprintMessage = `Enrolled sample #${res.samples} (${res.durationSec}s)${heard}`
    if (active) flashClearVoiceStatus(`Voiceprint #${res.samples} saved`, 1800)
    return true
  } catch (err) {
    voiceprintMessage = `Enroll failed: ${(err as Error).message || 'error'}`
    return false
  } finally {
    voiceprintEnrolling = false
    voiceprintCountdown = 0
    emit()
  }
}

export async function clearSelfVoiceprint(): Promise<void> {
  try {
    await clearVoiceprintProfile()
    voiceprintSamples = 0
    writeCachedVpSamples(0)
    vpEnrolledAt = null
    vpConsentAt = null
    lastSpeakerSim = null
    lastRole = 'no-vp'
    voiceprintMessage = 'Voiceprint cleared.'
    if (active) flashClearVoiceStatus('Voiceprint cleared', 1500)
    emit()
  } catch (err) {
    voiceprintMessage = `Clear failed: ${(err as Error).message || 'PC offline'}`
    emit()
  }
}

export function setClearVoicePaused(paused: boolean): void {
  if (!active || frozen === paused) return
  frozen = paused
  scrollOffset = 0
  if (frozen) stopBlinkLoop()
  else if (entries.length === 0) startBlinkImmediate()
  emit()
}

export function toggleClearVoiceSelfFilter(): boolean {
  settings = { ...settings, filterSelf: !settings.filterSelf }
  saveSettings(settings)
  if (active) {
    flashClearVoiceStatus(settings.filterSelf ? 'Ignore Self: ON' : 'Ignore Self: OFF', 1500)
  } else {
    emit()
  }
  return settings.filterSelf
}

export function moveClearVoiceAction(delta: -1 | 1): void {
  if (!active || frozen) return
  const now = Date.now()
  if (now - lastActionMoveMs < ACTION_DEBOUNCE_MS) return
  const next = Math.max(0, Math.min(4, selectedAction + delta)) as 0 | 1 | 2 | 3 | 4
  if (next === selectedAction) return
  lastActionMoveMs = now
  selectedAction = next
  emit()
}

export function toggleClearVoiceFreeze(): void {
  if (!active) return
  frozen = !frozen
  scrollOffset = 0
  if (frozen) {
    stopBlinkLoop()
  } else if (entries.length === 0) {
    startBlinkImmediate()
  }
  emit()
}

export function scrollClearVoiceHistory(deltaLines: number): void {
  if (!active || !frozen) return
  scrollOffset = Math.max(0, scrollOffset + deltaLines)
  emit()
}

export function clampClearVoiceScroll(maxOffset: number): number {
  const clamped = Math.max(0, Math.min(maxOffset, scrollOffset))
  scrollOffset = clamped
  return clamped
}

export function saveClearVoiceTranscriptToMdNow(): SavedMdFile | null {
  if (entries.length === 0) return null
  const saved = saveClearVoiceTranscriptAsMd(entries.map((e) => e.text))
  if (saved) flashClearVoiceStatus('[✓ Saved .md file]', 2000)
  return saved
}

export async function saveClearVoiceToNotes(): Promise<void> {
  if (entries.length === 0) {
    flashClearVoiceStatus('Nothing to save yet', 1600)
    return
  }
  const stamp = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const subj = `Clear Voice ${stamp}`
  const body = entries.map((e) => e.text).join('\n')
  try {
    await createNoteItem(subj, body)
    flashClearVoiceStatus('[✓ Saved to Notes]', 2000)
  } catch (err) {
    console.error('[clearVoice] save note failed:', err)
    flashClearVoiceStatus('[✕ Save failed]', 2000)
  }
}

export function clearClearVoiceTranscript(): void {
  entries = []
  scrollOffset = 0
  selfSkippedCount = 0
  if (active && !frozen) startBlinkImmediate()
  else emit()
}

function extractRingSlice(startAbs: number, endAbs: number): Uint8Array | null {
  const earliestAvailable = Math.max(0, totalWritten - RING_LEN)
  const s = Math.max(earliestAvailable, startAbs)
  const count = endAbs - s
  if (count < MIN_CHUNK_SAMPLES) return null
  const out = new Int16Array(count)
  for (let i = 0; i < count; i++) {
    out[i] = ringBuf[(s + i) % RING_LEN]!
  }
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
}

function dedupeOverlapPrefix(prevText: string, nextText: string): string {
  const prevWords = prevText.trim().split(/\s+/)
  const nextWords = nextText.trim().split(/\s+/)
  if (prevWords.length === 0 || nextWords.length === 0) return nextText.trim()
  const norm = (w: string) => w.toLowerCase().replace(/[^a-z0-9']/g, '')
  const maxCheck = Math.min(4, prevWords.length, nextWords.length)
  for (let k = maxCheck; k >= 1; k--) {
    let match = true
    for (let i = 0; i < k; i++) {
      const a = norm(prevWords[prevWords.length - k + i] || '')
      const b = norm(nextWords[i] || '')
      if (!a || a !== b) {
        match = false
        break
      }
    }
    if (match) {
      return nextWords.slice(k).join(' ').trim()
    }
  }
  return nextText.trim()
}

const STOP_CLEAR_VOICE_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega|a\s*mega|amiga)[\s,.:;-]+(?:stop|close|exit|end|quit|turn\s+off|shut\s+off)(?:\s+(?:the\s+)?(?:clear\s*voice|captions?|live\s+captions?|closed\s+captions?|hearing\s*assist|movie(?:\s+mode)?|theater\s+mode|cinema\s+mode|app))?/i

const PAUSE_CLEAR_VOICE_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega)[\s,.:;-]+(?:pause|freeze|hold)(?:\s+(?:clear\s*voice|captions?|live\s+captions?))?/i

const RESUME_CLEAR_VOICE_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega)[\s,.:;-]+(?:resume|unpause|continue|unfreeze|start)(?:\s+(?:clear\s*voice|captions?|live\s+captions?))?/i

const DISPLAY_OFF_CV_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega)[\s,.:;-]+(?:turn\s+(?:the\s+)?display\s+off|turn\s+off\s+(?:the\s+)?display|display\s+off|screen\s+off)/i

const BRIGHTNESS_LEVEL_CV_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega)[\s,.:;-]+(?:(?:set|turn|put|change|dim|brighten)\s+(?:(?:the\s+)?(?:display|glasses|screen|brightness)(?:\s+brightness)?\s+)?|(?:the\s+)?(?:display|glasses|screen|brightness)(?:\s+brightness)?\s+)(?:to\s+|at\s+)?level\s+(1|2|3|4|5|one|two|three|four|five)\b/i

const DIM_STEP_CV_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega)[\s,.:;-]+(?:dim\s+(?:the\s+)?(?:display|glasses|screen)|brightness\s+down)/i

const BRIGHTEN_STEP_CV_RE =
  /(?:hey|hi|ok|okay|yo)?[\s,.:;-]*(?:om3ga|omega|oh?\s*mega)[\s,.:;-]+(?:brighten\s+(?:the\s+)?(?:display|glasses|screen)|brightness\s+up)/i

const STRICT_HEY_OMEGA_CV_RE =
  /(?:hey|hi|ok|okay|yo)[\s,.:;-]*(?:om3ga|omega|oh?\s*mega|a\s*mega|amiga)\b/i

function allowsCvVoiceCmd(text: string): boolean {
  if (movieMode) return STRICT_HEY_OMEGA_CV_RE.test(text)
  return Boolean(getHubPrefs().quickOmegaCommands) || STRICT_HEY_OMEGA_CV_RE.test(text)
}

function downsampleMovieToInt16(input: Float32Array, inRate: number, outRate: number): Uint8Array {
  if (inRate <= outRate) {
    const out = new Int16Array(input.length)
    for (let i = 0; i < input.length; i++) {
      const v = Math.max(-1, Math.min(1, input[i]!))
      out[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767)
    }
    return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
  }
  const ratio = inRate / outRate
  const newLen = Math.max(1, Math.floor(input.length / ratio))
  const out = new Int16Array(newLen)
  for (let i = 0; i < newLen; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.min(input.length, Math.floor((i + 1) * ratio))
    let acc = 0
    let cnt = 0
    for (let j = start; j < end; j++) {
      acc += input[j]!
      cnt++
    }
    const v = Math.max(-1, Math.min(1, cnt > 0 ? acc / cnt : 0))
    out[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767)
  }
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
}

function boostMoviePcmChunk(pcm: Uint8Array, sens: MovieSensitivity): Uint8Array {
  const sp = MOVIE_SENS_PARAMS[sens]
  const n = Math.floor(pcm.byteLength / 2)
  if (n <= 0) return pcm
  const dv = new DataView(pcm.buffer, pcm.byteOffset, n * 2)
  let sq = 0
  for (let i = 0; i < n; i++) {
    const norm = dv.getInt16(i * 2, true) / 32768
    sq += norm * norm
  }
  const rms = Math.sqrt(sq / n)
  const autoBoost = rms > 0.0004 ? Math.min(sp.maxBoost, sp.targetRms / rms) : sp.gain
  const mult = Math.max(sp.gain, autoBoost)
  if (mult <= 1.05) return pcm
  const out = new Int16Array(n)
  for (let i = 0; i < n; i++) {
    const raw = (dv.getInt16(i * 2, true) / 32768) * mult
    // Soft tanh saturation keeps loud theater effects/explosions clean without hard clipping
    const shaped = Math.abs(raw) > 0.72 ? Math.tanh(raw) : raw
    out[i] = shaped < 0 ? Math.round(shaped * 32768) : Math.round(shaped * 32767)
  }
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
}

async function stopMovieWebMic(): Promise<void> {
  const stop = movieWebMicStop
  movieWebMicStop = null
  if (stop) {
    try {
      await stop()
    } catch {}
  }
}

async function startMoviePhoneWebMic(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return false
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    try {
      await ctx.resume()
    } catch {}
    const src = ctx.createMediaStreamSource(stream)
    const proc = ctx.createScriptProcessor(2048, 1, 1)
    const silentGain = ctx.createGain()
    silentGain.gain.value = 0

    proc.onaudioprocess = (ev) => {
      if (!active || !movieMode) return
      const ch = ev.inputBuffer.getChannelData(0)
      const pcm = downsampleMovieToInt16(ch, ctx.sampleRate, TARGET_SR)
      onClearVoicePcmChunk(pcm)
    }
    src.connect(proc)
    proc.connect(silentGain)
    silentGain.connect(ctx.destination)

    movieWebMicStop = async () => {
      try { proc.disconnect() } catch {}
      try { silentGain.disconnect() } catch {}
      try { src.disconnect() } catch {}
      stream.getTracks().forEach((t) => t.stop())
      try { await ctx.close() } catch {}
    }
    return true
  } catch (err) {
    console.warn('[clearVoice] WebView far-field phone mic unavailable, falling back to SDK phone mic:', err)
    return false
  }
}

async function attachMovieModeMic(): Promise<void> {
  await stopMovieWebMic()
  micError = ''
  if (settings.movieMicSource === 'phone') {
    await setClearVoiceAudioTap(null)
    const webOk = await startMoviePhoneWebMic()
    if (webOk) {
      movieMicEngine = 'web-phone'
      return
    }
    const sdkOk = await setClearVoiceAudioTap(onClearVoicePcmChunk, 'phone')
    if (sdkOk) {
      movieMicEngine = 'sdk-phone'
      return
    }
    micError = 'Phone mic unavailable — switching to G2 Glasses Mic'
  }
  movieMicEngine = 'glasses'
  const ok = await setClearVoiceAudioTap(onClearVoicePcmChunk, 'glasses')
  if (!ok) {
    micError = 'Waiting for G2 glasses BLE audio...'
  }
}

export async function setMovieMicSource(source: MovieMicSource): Promise<void> {
  if (settings.movieMicSource === source) return
  settings = { ...settings, movieMicSource: source }
  saveSettings(settings)
  if (active && movieMode) {
    inSpeech = false
    jobQueue.length = 0
    ambientFloor = 0.0025
    await attachMovieModeMic()
    flashClearVoiceStatus(`Mic: ${source === 'phone' ? 'Phone Mic' : 'G2 Glasses'}`, 1600)
  } else {
    emit()
  }
}

export function setMovieSensitivity(sens: MovieSensitivity): void {
  if (settings.movieSensitivity === sens) return
  settings = { ...settings, movieSensitivity: sens }
  saveSettings(settings)
  if (active && movieMode) {
    ambientFloor = Math.min(ambientFloor, 0.004)
    flashClearVoiceStatus(`Sensitivity: ${MOVIE_SENS_PARAMS[sens].label}`, 1500)
  } else {
    emit()
  }
}

export function setMoviePosPct(pct: number): void {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)))
  if (settings.moviePosPct === clamped) return
  settings = { ...settings, moviePosPct: clamped }
  saveSettings(settings)
  if (active && movieMode) {
    const lbl = clamped === 0 ? 'Top (0%)' : clamped === 100 ? 'Bottom (100%)' : `${clamped}%`
    flashClearVoiceStatus(`Position: ${lbl}`, 1300)
  } else {
    emit()
  }
}

export function nudgeMoviePosPct(delta: number): void {
  setMoviePosPct(settings.moviePosPct + delta)
}

const HALLUCINATION_RE =
  /^(\[.*\]|\(.*\)|thank you\.?|thanks for watching\.?|thanks\.?|you\.?|clear voice\.?|hey omega\.?|clear voice,\s*hey omega\.?)$/i

const WORD_TO_LVL: Record<string, DisplayBrightnessLevel> = {
  '1': 1, one: 1, '2': 2, two: 2, '3': 3, three: 3, '4': 4, four: 4, '5': 5, five: 5,
}

const SELF_CARRYOVER_MS = 4200
let lastConfirmedSelfMs = 0
let lastConfirmedOtherMs = 0

function countSpokenWords(text: string): number {
  const cleaned = text.replace(/[^a-z0-9'\s]/gi, ' ').trim()
  if (!cleaned) return 0
  return cleaned.split(/\s+/).filter(Boolean).length
}

function classifySpeaker(
  job: ClearVoiceJob,
  speakerSim: number | null,
  rawText = ''
): {
  isSelfForDim: boolean
  isSelfForFilter: boolean
  roleLabel: string
} {
  const now = Date.now()
  const words = countSpokenWords(rawText)
  const recentSelf =
    voiceprintSamples > 0 &&
    lastConfirmedSelfMs > 0 &&
    now - lastConfirmedSelfMs <= SELF_CARRYOVER_MS &&
    lastConfirmedSelfMs >= lastConfirmedOtherMs

  if (speakerSim !== null) {
    const isSelfVp = speakerSim >= settings.voiceprintThreshold
    const isSelfFilterVp = speakerSim >= Math.min(0.75, settings.voiceprintThreshold + 0.08)
    if (isSelfVp) {
      lastConfirmedSelfMs = now
      return {
        isSelfForDim: true,
        isSelfForFilter: isSelfFilterVp,
        roleLabel: 'self(vp)',
      }
    }
    const holdFloor = Math.max(0.28, settings.voiceprintThreshold - 0.14)
    if (recentSelf && speakerSim >= holdFloor) {
      if (speakerSim >= Math.max(0.32, settings.voiceprintThreshold - 0.08)) {
        lastConfirmedSelfMs = now
      }
      return {
        isSelfForDim: true,
        isSelfForFilter: false,
        roleLabel: 'self(hold)',
      }
    }
    if (
      recentSelf &&
      words > 0 &&
      words <= 2 &&
      speakerSim >= Math.max(0.18, settings.voiceprintThreshold - 0.22)
    ) {
      return {
        isSelfForDim: true,
        isSelfForFilter: false,
        roleLabel: 'self(carry)',
      }
    }
    if (words >= 2 || speakerSim < holdFloor) {
      lastConfirmedOtherMs = now
    }
    return {
      isSelfForDim: false,
      isSelfForFilter: false,
      roleLabel: 'other(vp)',
    }
  }
  if (job.selfFrames > 0 || job.otherFrames > 0) {
    const isSelfHost = job.selfFrames >= 2 && job.selfFrames >= Math.ceil(job.otherFrames * 1.5)
    if (isSelfHost) lastConfirmedSelfMs = now
    else lastConfirmedOtherMs = now
    return {
      isSelfForDim: isSelfHost,
      isSelfForFilter: job.selfFrames >= 3 && job.selfFrames >= job.otherFrames * 2,
      roleLabel: isSelfHost ? 'self(sdk)' : 'other(sdk)',
    }
  }
  if (recentSelf && words > 0 && words <= 3) {
    return {
      isSelfForDim: true,
      isSelfForFilter: false,
      roleLabel: 'self(short)',
    }
  }
  // No voiceprint enrolled (or offline) — keep captions steady bright instead of guessing by volume
  return {
    isSelfForDim: false,
    isSelfForFilter: false,
    roleLabel: 'bright(no-vp)',
  }
}

async function processNextClearVoiceJob(): Promise<void> {
  if (transcribing || !active || isGlassesMicActive()) return
  const job = jobQueue.shift()
  if (!job) return

  transcribing = true
  emit()

  try {
    const sendPcm = movieMode ? boostMoviePcmChunk(job.pcm, settings.movieSensitivity) : job.pcm
    const res = await transcribeClearVoiceAudio(sendPcm)
    const rawText = res.text
    if (getLastClearVoiceEngine() === 'pc' && res.voiceprintSamples > 0) {
      voiceprintSamples = res.voiceprintSamples
      writeCachedVpSamples(res.voiceprintSamples)
      voiceprintModelLoaded = true
    }
    const spk = classifySpeaker(job, res.speakerSim, rawText)
    lastPeakRms = job.peakRms
    lastAvgRms = job.avgRms
    lastSpeakerSim = res.speakerSim
    lastRole = spk.roleLabel
    lastDimmed = spk.isSelfForDim
    if (!active || !rawText || rawText.length < 2) return

    if (allowsCvVoiceCmd(rawText)) {
    if (DISPLAY_OFF_CV_RE.test(rawText)) {
      await stopClearVoice()
      setDisplayOff(true)
      return
    }
    const lvlMatch = rawText.match(BRIGHTNESS_LEVEL_CV_RE)
    if (lvlMatch?.[1]) {
      const target = WORD_TO_LVL[lvlMatch[1].toLowerCase()]
      if (target) {
        const chk = validateBrightnessForClearVoice(target, isClearVoiceDimFloorActive())
        if (!chk.ok) {
          flashClearVoiceStatus(chk.error || 'Cannot dim any lower', 3200)
        } else {
          updateHubPrefs({ displayBrightness: target })
          flashClearVoiceStatus(`Brightness: Level ${target}`, 1600)
        }
      }
      return
    }
    if (DIM_STEP_CV_RE.test(rawText)) {
      const cur = getHubPrefs().displayBrightness
      const target = Math.max(1, cur - 1) as DisplayBrightnessLevel
      const chk = validateBrightnessForClearVoice(target, isClearVoiceDimFloorActive())
      if (!chk.ok) {
        flashClearVoiceStatus(chk.error || 'Cannot dim any lower', 3200)
      } else {
        updateHubPrefs({ displayBrightness: target })
        flashClearVoiceStatus(`Brightness: Level ${target}`, 1600)
      }
      return
    }
    if (BRIGHTEN_STEP_CV_RE.test(rawText)) {
      const cur = getHubPrefs().displayBrightness
      const target = Math.min(5, cur + 1) as DisplayBrightnessLevel
      updateHubPrefs({ displayBrightness: target })
      flashClearVoiceStatus(`Brightness: Level ${target}`, 1600)
      return
    }

    if (
      STOP_CLEAR_VOICE_RE.test(rawText) ||
      /\b(?:stop|exit|end|close|quit)\s+(?:the\s+)?(?:movie|theater|cinema)\s+mode\b/i.test(rawText)
    ) {
      void stopClearVoice()
      return
    }
    if (PAUSE_CLEAR_VOICE_RE.test(rawText)) {
      setClearVoicePaused(true)
      return
    }
    if (RESUME_CLEAR_VOICE_RE.test(rawText)) {
      setClearVoicePaused(false)
      return
    }
    }
    if (frozen) return

    if (HALLUCINATION_RE.test(rawText)) return

    if (!movieMode && settings.filterSelf && spk.isSelfForFilter) {
      selfSkippedCount++
      emit()
      return
    }

    const prev = entries[entries.length - 1]
    const deduped = prev ? dedupeOverlapPrefix(prev.text, rawText) : rawText.trim()
    if (!deduped || deduped.length < 2) return
    if (prev && prev.text.toLowerCase() === deduped.toLowerCase()) return

    stopBlinkLoop()
    entries = [
      ...entries.slice(-(MAX_ENTRIES - 1)),
      { id: nextEntryId++, text: deduped, ts: Date.now(), peakRms: job.peakRms, isSelf: movieMode ? false : spk.isSelfForDim },
    ]
    emit()
  } finally {
    transcribing = false
    emit()
    if (jobQueue.length > 0 && active) {
      void processNextClearVoiceJob()
    }
  }
}

function enqueueClearVoiceJob(job: ClearVoiceJob): void {
  if (!active || isGlassesMicActive()) return
  const qLimit = movieMode ? MOVIE_MAX_QUEUE_LEN : MAX_QUEUE_LEN
  while (jobQueue.length >= qLimit) {
    jobQueue.shift()
  }
  jobQueue.push(job)
  if (!transcribing) {
    void processNextClearVoiceJob()
  }
}

function onClearVoicePcmChunk(u8: Uint8Array, meta?: AudioFrameMeta): void {
  if (!active || isGlassesMicActive()) {
    inSpeech = false
    return
  }
  const sampleCount = Math.floor(u8.byteLength / 2)
  if (sampleCount <= 0) return

  const dv = new DataView(u8.buffer, u8.byteOffset, sampleCount * 2)
  let sumSq = 0
  for (let i = 0; i < sampleCount; i++) {
    const s16 = dv.getInt16(i * 2, true)
    ringBuf[totalWritten % RING_LEN] = s16
    totalWritten++
    const norm = s16 / 32768
    sumSq += norm * norm
  }
  const rms = Math.sqrt(sumSq / sampleCount)
  const now = Date.now()
  const sp = MOVIE_SENS_PARAMS[settings.movieSensitivity]
  if (movieMode) {
    movieInputLevel = Math.min(100, Math.round(rms * sp.gain * 320))
    if (now - movieLevelEmitAt >= 180) {
      movieLevelEmitAt = now
      emit()
    }
  }
  const gp = GATE_PARAMS[settings.gate]
  const thresh = movieMode
    ? Math.min(0.032, Math.max(sp.minThresh, ambientFloor * sp.mult))
    : Math.min(0.055, Math.max(gp.minThresh, ambientFloor * gp.mult))

  const role = (meta?.speakerRole || '').toLowerCase()
  if (rms > thresh) {
    if (!inSpeech) {
      inSpeech = true
      speechStartSample = Math.max(0, totalWritten - PRE_ROLL_SAMPLES)
      uttPeakRms = rms
      uttSumRms = rms
      uttChunkCount = 1
      uttSelfFrames = role === 'self' ? 1 : 0
      uttOtherFrames = role === 'other' ? 1 : 0
    } else {
      if (rms > uttPeakRms) uttPeakRms = rms
      uttSumRms += rms
      uttChunkCount++
      if (role === 'self') uttSelfFrames++
      else if (role === 'other') uttOtherFrames++
    }
    lastVoiceMs = now

    const softCut = movieMode ? MOVIE_SOFT_CUT_SAMPLES : SOFT_CUT_SAMPLES
    const maxCut = movieMode ? MOVIE_MAX_CHUNK_SAMPLES : MAX_CHUNK_SAMPLES
    const overlap = movieMode ? MOVIE_OVERLAP_SAMPLES : OVERLAP_SAMPLES
    const durSamples = totalWritten - speechStartSample
    const hitSoftDip = durSamples >= softCut && rms < thresh * 1.32
    if (durSamples >= maxCut || hitSoftDip) {
      const pcm = extractRingSlice(speechStartSample, totalWritten)
      const peak = uttPeakRms
      const avg = uttSumRms / Math.max(1, uttChunkCount)
      const sFrames = uttSelfFrames
      const oFrames = uttOtherFrames
      lastPeakRms = peak
      speechStartSample = Math.max(0, totalWritten - overlap)
      uttPeakRms = rms
      uttSumRms = rms
      uttChunkCount = 1
      uttSelfFrames = role === 'self' ? 1 : 0
      uttOtherFrames = role === 'other' ? 1 : 0
      if (pcm) {
        enqueueClearVoiceJob({ pcm, peakRms: peak, avgRms: avg, selfFrames: sFrames, otherFrames: oFrames })
      }
    }
  } else {
    const floorCap = movieMode ? 0.014 : 0.024
    const floorMin = movieMode ? 0.0005 : 0.0012
    ambientFloor = Math.max(floorMin, Math.min(floorCap, ambientFloor * 0.94 + rms * 0.06))
    const silCut = movieMode ? MOVIE_SILENCE_CUT_MS : SILENCE_CUT_MS
    if (inSpeech && now - lastVoiceMs >= silCut) {
      inSpeech = false
      const pcm = extractRingSlice(speechStartSample, totalWritten)
      const peak = uttPeakRms
      const avg = uttSumRms / Math.max(1, uttChunkCount)
      const sFrames = uttSelfFrames
      const oFrames = uttOtherFrames
      lastPeakRms = peak
      uttPeakRms = 0
      uttSumRms = 0
      uttChunkCount = 0
      uttSelfFrames = 0
      uttOtherFrames = 0
      if (pcm) {
        enqueueClearVoiceJob({ pcm, peakRms: peak, avgRms: avg, selfFrames: sFrames, otherFrames: oFrames })
      }
    }
  }
}

export async function startClearVoice(): Promise<void> {
  if (active && !movieMode) return
  if (active && movieMode) {
    movieMode = false
    movieInputLevel = 0
    await stopMovieWebMic()
    movieMicEngine = 'glasses'
    await setClearVoiceAudioTap(onClearVoicePcmChunk, 'glasses')
    if (preMovieBrightness !== null) {
      updateHubPrefs({ displayBrightness: preMovieBrightness })
      preMovieBrightness = null
    }
    if (settings.dimOwnVoice && getHubPrefs().displayBrightness <= 1) {
      updateHubPrefs({ displayBrightness: 2 })
    }
    flashClearVoiceStatus('Clear Voice Mode', 1500)
    return
  }
  movieMode = false
  setDisplayOff(false)
  if (settings.dimOwnVoice && getHubPrefs().displayBrightness <= 1) {
    updateHubPrefs({ displayBrightness: 2 })
  }
  void refreshVoiceprintStatus()
  active = true
  frozen = false
  entries = []
  savedThisSession = false
  selectedAction = 0
  scrollOffset = 0
  inSpeech = false
  lastConfirmedSelfMs = 0
  lastConfirmedOtherMs = 0
  jobQueue.length = 0
  micError = ''
  statusFlash = ''
  statusFlashUntil = 0
  const ok = await setClearVoiceAudioTap(onClearVoicePcmChunk)
  if (!ok) {
    micError = 'Waiting for G2 glasses BLE audio...'
  }
  if (entries.length === 0) {
    startBlinkImmediate()
  } else {
    emit()
  }
}

export async function startMovieMode(): Promise<void> {
  if (active && movieMode) return
  if (!movieMode) {
    preMovieBrightness = getHubPrefs().displayBrightness
  }
  movieMode = true
  movieInputLevel = 0
  setDisplayOff(false)
  updateHubPrefs({ displayBrightness: 3 })
  if (active) {
    frozen = false
    entries = []
    inSpeech = false
    jobQueue.length = 0
    ambientFloor = 0.0025
    await attachMovieModeMic()
    flashClearVoiceStatus('Movie Mode · L3 CC', 1800)
    emit()
    return
  }
  active = true
  frozen = false
  entries = []
  savedThisSession = false
  selectedAction = 0
  scrollOffset = 0
  inSpeech = false
  ambientFloor = 0.0025
  lastConfirmedSelfMs = 0
  lastConfirmedOtherMs = 0
  jobQueue.length = 0
  micError = ''
  statusFlash = 'Movie Mode · L3 CC'
  statusFlashUntil = Date.now() + 1800
  await attachMovieModeMic()
  if (entries.length === 0) {
    startBlinkImmediate()
  } else {
    emit()
  }
}

export async function stopClearVoice(): Promise<void> {
  if (!active) return
  const wasMovie = movieMode
  if (!wasMovie && entries.length > 0 && !savedThisSession) {
    if (settings.saveOnExit) {
      savedThisSession = true
      void saveClearVoiceToNotes()
    }
    if (isMdAutoSaveEnabled('clearvoice')) {
      savedThisSession = true
      saveClearVoiceTranscriptAsMd(entries.map((e) => e.text))
    }
  }
  active = false
  movieMode = false
  frozen = false
  inSpeech = false
  lastConfirmedSelfMs = 0
  lastConfirmedOtherMs = 0
  jobQueue.length = 0
  stopBlinkLoop()
  movieInputLevel = 0
  await stopMovieWebMic()
  await setClearVoiceAudioTap(null)
  if (wasMovie && preMovieBrightness !== null) {
    const restore = preMovieBrightness
    preMovieBrightness = null
    updateHubPrefs({ displayBrightness: restore })
  }
  emit()
}
