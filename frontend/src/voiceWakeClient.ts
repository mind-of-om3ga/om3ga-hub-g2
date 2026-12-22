import { requestMicConsent } from './micConsent'
import { transcribeWakeAudio } from './api'
import {
  isGlassesMicActive,
  isClearVoiceMicRunning,
  setBackgroundAudioTap,
  isBackgroundMicRunning,
  getBackgroundMicPacketCount,
  getLastBackgroundPacketAt,
  getBackgroundOpenedAt,
  restartBackgroundAudioTap,
} from './audio'
import { getHubPrefs, subscribeHubConfig, updateHubPrefs, ALL_HUB_MODULES } from './hubConfig'
import { isClearVoiceDimFloorActive } from './clearVoiceClient'
import { setDisplayOff, validateBrightnessForClearVoice, type DisplayBrightnessLevel } from './displayState'
import {
  findContactByVoiceQuery,
  sendSmsReply,
  getLiveCallAlert,
  performLiveCallAction,
  type ContactEntry,
} from './smsClient'
import { askGrok, setActiveGrokSessionId, refreshGrokSessions, selectAiSlotByVoiceAlias, getWiredAiSlots, getAiSlotDisplayName, AI_PROVIDER_DEFAULTS } from './grokClient'
import { askO3, setO3Cursor } from './o3Client'
import { askOmegaSearch, setSearchCursor } from './searchClient'
import { startDriveNavigation, stopDriveNavigation, isNavActive } from './driveNavClient'
import {
  PRIVATE_AUDIO_NOTES_ENABLED,
  startPrivateAudioNoteRecording,
  stopPrivateAudioNoteRecording,
  isPrivateAudioNoteRecording,
  formatAudioDuration,
} from './audioNotesClient'
import { refreshCalendarAgenda } from './calendarClient'
import { refreshCryptoPrices } from './cryptoClient'
import { loadEmailAccounts } from './emailClient'
import { sendMediaAction } from './mediaClient'
import {
  translateSpanish,
  getCopilotLang,
  setCopilotLang,
  cycleCopilotLang,
  type CopilotLang,
} from './hubExtrasClient'

export type VoiceWakeTargetScreen =
  | { screen: 'home' }
  | { screen: 'back' }
  | { screen: 'hub' }
  | { screen: 'exit-hub' }
  | { screen: 'voice-commands' }
  | { screen: 'grok' }
  | { screen: 'o3' }
  | { screen: 'search' }
  | { screen: 'terminals' }
  | { screen: 'messages'; contact?: string; address?: string }
  | { screen: 'calls' }
  | { screen: 'email' }
  | { screen: 'calendar' }
  | { screen: 'crypto' }
  | { screen: 'nav' }
  | { screen: 'notes' }
  | { screen: 'spanish' }
  | { screen: 'open-widgets' }
  | { screen: 'close-widgets' }
  | { screen: 'clear-voice-start' }
  | { screen: 'movie-mode-start' }
  | { screen: 'clear-voice-stop' }
  | { screen: 'copilot-conv-start' }
  | { screen: 'copilot-conv-stop' }


export const VOICE_COMMANDS_LIST: readonly string[] = [
  'Say "Hey Omega, ..." for every command (turn on Quick "Omega" Commands to say "Omega" or "Omega, ..." without "Hey")',
  '── NAVIGATION & SCREENS ──',
  'Go home / Go back (previous screen)',
  'Go to dashboard / Open hub',
  'Exit / Exit Omega Hub (return to Even Realities)',
  'Open widgets / Close widgets',
  'List all voice commands',
  'Cancel / Never mind',
  '── DISPLAY & BRIGHTNESS ──',
  'Display off / Display on',
  'Dim display / Brightness down (1 level at a time)',
  'Brighten display / Brightness up (1 level at a time)',
  'Brighten to level 5 / Dim to level 2 (jump directly to level 1-5)',
  'Set brightness to level 1-5 (20%-100%)',
  '── CLEAR VOICE & MOVIE MODE ──',
  'Start Clear Voice / Live captions',
  'Start Movie Mode / Stop Movie Mode (L1 closed captions)',
  'Stop Clear Voice',
  'Pause / Resume (while in Clear Voice)',
  'Stop (while in Clear Voice)',
  '── LANGUAGE CO-PILOT ──',
  'Start Copilot conversation mode',
  'Stop Copilot conversation mode',
  'Open Language Co-Pilot',
  'Translate [to es/ru/zh] <phrase>',
  '── AI & TERMINALS ──',
  'Open AI Chat / Start new chat / Follow up (2s silence auto-submit)',
  'Ask Grok, Gemini, ChatGPT <question>',
  'Accept / Do it again / Cancel (hands-free on confirm screens)',
  'Answer call / Decline call (while ringing)',
  'Open / Ask Grok, Claude, Gemini, ChatGPT, DeepSeek, Perplexity, or AI Agent',
  'Open Terminals / Open Claude Code',
  ...(import.meta.env.VITE_OM3GA_PUBLIC === 'true' ? [] : ['Open O3 / Ask O3 <question>']),
  'Search <query> / What <question> / Look up <query> (Omega Search)',
  '── COMMS & APPS ──',
  'Text <contact> (2-step SMS)',
  'Open messages / Open calls',
  'Open email / Open calendar',
  'Open notes / Open crypto',
  '── DRIVE NAVIGATION ──',
  'Navigate to <place>',
  'Go to Navigator / Open navigation / Stop navigation',
  ...(PRIVATE_AUDIO_NOTES_ENABLED
    ? [
        '── BACKGROUND VOICE DICTATION ──',
        'Start dictation / Stop dictation (flashing ● REC)',
      ]
    : []),
  '── MEDIA CONTROLS ──',
  'Play / Pause',
  'Next track / Previous track',
  'Volume up / Volume down',
]

export type VoiceWakeOverlayState =
  | 'off'
  | 'listening'
  | 'processing'
  | 'confirm-contact'
  | 'dictate-message'
  | 'confirm-message'
  | 'result'

export interface VoiceWakeOverlayModel {
  state: VoiceWakeOverlayState
  blinkOn: boolean
  contactName: string
  contactAddress: string
  draftMessage: string
  selectedOption: 0 | 1 | 2
  statusLine: string
}

export interface VoiceWakeStatus {
  enabled: boolean
  listening: boolean
  packetsReceived: number
  pausedByAppMic: boolean
  armed: boolean
  transcribing: boolean
  micError: string
  lastHeard: string
  lastCommand: string
  lastAt: number
}

interface SmsFlowState {
  stage: 'confirm-contact' | 'dictate-message' | 'confirm-message'
  contact: ContactEntry
  draftMessage: string
  selectedOption: 0 | 1 | 2
  expiresAt: number
}

const TARGET_SR = 16000
const RING_SECONDS = 18
const RING_LEN = TARGET_SR * RING_SECONDS
const PRE_ROLL_SAMPLES = Math.round(TARGET_SR * 0.25)
const OVERLAP_SAMPLES = Math.round(TARGET_SR * 0.45)
const MIN_UTTERANCE_SAMPLES = Math.round(TARGET_SR * 0.28)
const MAX_WAKE_SAMPLES = Math.round(TARGET_SR * 5)
const MAX_DICTATE_SAMPLES = Math.round(TARGET_SR * 15)
const SILENCE_WAKE_MS = 450
const SILENCE_ARMED_MS = 700
const SILENCE_CONFIRM_MS = 450
const SILENCE_DICTATE_MS = 2000
const ARMED_WINDOW_MS = 10000
const CONFIRM_TIMEOUT_MS = 12000
const DICTATE_TIMEOUT_MS = 30000
const BLINK_ON_MS = 750
const BLINK_OFF_MS = 280
const OPTION_MOVE_DEBOUNCE_MS = 140

let glassesBridge: ((cmd: VoiceWakeTargetScreen) => void) | null = null
export function registerGlassesVoiceBridge(fn: (cmd: VoiceWakeTargetScreen) => void): void {
  glassesBridge = fn
}

let activeViewGetter: (() => string) | null = null
export function registerActiveViewGetter(fn: () => string): void {
  activeViewGetter = fn
}

export type AppVoiceAction =
  | 'confirm-accept'
  | 'confirm-retry'
  | 'confirm-cancel'
  | 'grok-new-chat'
  | 'grok-reply'
  | 'abort-recording'
  | 'submit-recording'

let appActionBridge: ((action: AppVoiceAction) => boolean) | null = null
export function registerAppActionVoiceBridge(fn: (action: AppVoiceAction) => boolean): void {
  appActionBridge = fn
}

export function stripTrailingOmegaStop(text: string): string {
  return text
    .replace(/[\s,.;:!?-]*(?:(?:hey|ok|okay)\s+)?(?:om3ga|omega)\s*,?\s*(?:stop|send|done|submit|finish|that'?s\s+it)[\s.!?]*$/i, '')
    .trim()
}

const subs = new Set<() => void>()
function emit(): void {
  subs.forEach((fn) => fn())
}
export function subscribeVoiceWake(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

const ringBuf = new Int16Array(RING_LEN)
let totalWritten = 0
let inSpeech = false
let speechStartSample = 0
let liveWakeActive = false
let processingWakeCmd = false
let processingLabel = ''
let lastVoiceMs = 0
let noiseFloor = 0.015
let pausedByAppMic = false
let ttsEchoGateActive = false
let ttsEchoGateUntil = 0
let transcribing = false
let queuedFinalPcm: Uint8Array | null = null
let armedUntil = 0
let armedExpireTimer: ReturnType<typeof setTimeout> | null = null

let blinkOn = true
let blinkTimer: ReturnType<typeof setTimeout> | null = null
let lastOptionMoveMs = 0

let smsFlow: SmsFlowState | null = null
let smsExpiryTimer: ReturnType<typeof setInterval> | null = null

let resultOverlayText = ''
let resultOverlayUntil = 0

let hudBanner = ''
let hudBannerUntil = 0
let micError = ''
let lastHeard = ''
let lastCommand = ''
let lastAt = 0
let engineBooted = false
let keepAliveTimer: ReturnType<typeof setInterval> | null = null

function resetAudioBufferState(): void {
  inSpeech = false
  queuedFinalPcm = null
}

function stopBlinkLoop(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer)
    blinkTimer = null
  }
  blinkOn = true
}

function shouldBlinkNow(): boolean {
  if (pausedByAppMic || isGlassesMicActive() || !getHubPrefs().voiceWakeEnabled) return false
  if (processingWakeCmd) return false
  if (smsFlow?.stage === 'dictate-message') return true
  if (!smsFlow && (liveWakeActive || Date.now() < armedUntil)) return true
  return false
}

function scheduleNextBlink(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer)
    blinkTimer = null
  }
  if (!shouldBlinkNow()) {
    blinkOn = true
    return
  }
  const delay = blinkOn ? BLINK_ON_MS : BLINK_OFF_MS
  blinkTimer = setTimeout(() => {
    blinkTimer = null
    if (!shouldBlinkNow()) {
      blinkOn = true
      emit()
      return
    }
    blinkOn = !blinkOn
    emit()
    scheduleNextBlink()
  }, delay)
}

function startBlinkLoopImmediate(): void {
  if (blinkTimer) {
    clearTimeout(blinkTimer)
    blinkTimer = null
  }
  blinkOn = true
  emit()
  scheduleNextBlink()
}

function clearArmedTimer(): void {
  if (armedExpireTimer) {
    clearTimeout(armedExpireTimer)
    armedExpireTimer = null
  }
}

function armListeningWindow(ms = ARMED_WINDOW_MS): void {
  armedUntil = Date.now() + ms
  clearArmedTimer()
  armedExpireTimer = setTimeout(() => {
    armedExpireTimer = null
    if (Date.now() >= armedUntil) {
      armedUntil = 0
      stopBlinkLoop()
      emit()
    }
  }, ms + 60)
  startBlinkLoopImmediate()
}

function disarmListeningWindow(): void {
  armedUntil = 0
  clearArmedTimer()
  if (!smsFlow || smsFlow.stage !== 'dictate-message') {
    stopBlinkLoop()
  }
}

function stopSmsExpiryTimer(): void {
  if (smsExpiryTimer) {
    clearInterval(smsExpiryTimer)
    smsExpiryTimer = null
  }
}

function showResultOverlay(msg: string, durationMs = 1900): void {
  stopBlinkLoop()
  resultOverlayText = msg
  resultOverlayUntil = Date.now() + durationMs
  hudBanner = msg
  hudBannerUntil = Date.now() + durationMs + 1000
  emit()
  setTimeout(() => {
    if (Date.now() >= resultOverlayUntil) {
      resultOverlayText = ''
      emit()
    }
  }, durationMs + 60)
}

function setHudFlash(msg: string, durationMs = 2600): void {
  hudBanner = msg
  hudBannerUntil = Date.now() + durationMs
  emit()
  setTimeout(() => emit(), durationMs + 60)
}

function ensureSmsExpiryTimer(): void {
  if (smsExpiryTimer) return
  smsExpiryTimer = setInterval(() => {
    if (!smsFlow) {
      stopSmsExpiryTimer()
      return
    }
    if (!transcribing && !inSpeech && Date.now() >= smsFlow.expiresAt) {
      smsFlow = null
      stopSmsExpiryTimer()
      stopBlinkLoop()
      resetAudioBufferState()
      showResultOverlay('[✕ Timed out · not sent]', 1800)
    }
  }, 500)
}

function clearSmsFlow(flashMsg?: string): void {
  smsFlow = null
  stopSmsExpiryTimer()
  stopBlinkLoop()
  resetAudioBufferState()
  if (flashMsg) {
    showResultOverlay(flashMsg, 1800)
  } else {
    emit()
  }
}

export function getVoiceWakeOverlayState(): VoiceWakeOverlayState {
  if (pausedByAppMic || !getHubPrefs().voiceWakeEnabled) return 'off'
  if (processingWakeCmd) return 'processing'
  if (smsFlow) return smsFlow.stage
  if (Date.now() < resultOverlayUntil && resultOverlayText) return 'result'
  if (liveWakeActive || Date.now() < armedUntil) return 'listening'
  return 'off'
}

export function getVoiceWakeOverlayModel(): VoiceWakeOverlayModel {
  const state = getVoiceWakeOverlayState()
  return {
    state,
    blinkOn: state === 'processing' ? true : blinkOn,
    contactName: smsFlow?.contact.name ?? '',
    contactAddress: smsFlow?.contact.address ?? '',
    draftMessage: smsFlow?.draftMessage ?? '',
    selectedOption: smsFlow?.selectedOption ?? 0,
    statusLine:
      state === 'processing'
        ? processingLabel || "[I'm listening]"
        : state === 'result'
          ? resultOverlayText
          : '',
  }
}

export function isVoiceWakeOverlayVisible(): boolean {
  return getVoiceWakeOverlayState() !== 'off'
}

export function cancelVoiceWakeArm(): void {
  const hadFlow = smsFlow !== null
  disarmListeningWindow()
  liveWakeActive = false
  processingWakeCmd = false
  processingLabel = ''
  resultOverlayText = ''
  resultOverlayUntil = 0
  smsFlow = null
  stopSmsExpiryTimer()
  stopBlinkLoop()
  resetAudioBufferState()
  if (hadFlow) {
    showResultOverlay('[✕ Cancelled]', 1400)
  } else {
    emit()
  }
}

export function moveVoiceWakeOption(delta: -1 | 1): void {
  if (!smsFlow) return
  if (smsFlow.stage !== 'confirm-contact' && smsFlow.stage !== 'confirm-message') return
  const now = Date.now()
  if (now - lastOptionMoveMs < OPTION_MOVE_DEBOUNCE_MS) return
  // Hard stops at 0 (Yes/Send) and 2 (Cancel) — never wrap around
  const next = Math.max(0, Math.min(2, smsFlow.selectedOption + delta)) as 0 | 1 | 2
  if (next === smsFlow.selectedOption) return
  lastOptionMoveMs = now
  smsFlow.selectedOption = next
  smsFlow.expiresAt = now + CONFIRM_TIMEOUT_MS
  emit()
}

export async function selectVoiceWakeOption(): Promise<void> {
  if (!smsFlow) return
  const flow = smsFlow
  if (flow.stage === 'confirm-contact') {
    if (flow.selectedOption === 0) {
      flow.stage = 'dictate-message'
      flow.draftMessage = ''
      flow.selectedOption = 0
      flow.expiresAt = Date.now() + DICTATE_TIMEOUT_MS
      resetAudioBufferState()
      startBlinkLoopImmediate()
    } else if (flow.selectedOption === 1) {
      smsFlow = null
      stopSmsExpiryTimer()
      resetAudioBufferState()
      armListeningWindow(ARMED_WINDOW_MS)
    } else {
      clearSmsFlow('[✕ Cancelled]')
    }
    return
  }

  if (flow.stage === 'confirm-message') {
    if (flow.selectedOption === 0) {
      await executeConfirmedSms(flow.contact, flow.draftMessage)
    } else if (flow.selectedOption === 1) {
      flow.stage = 'dictate-message'
      flow.draftMessage = ''
      flow.selectedOption = 0
      flow.expiresAt = Date.now() + DICTATE_TIMEOUT_MS
      resetAudioBufferState()
      startBlinkLoopImmediate()
    } else {
      clearSmsFlow('[✕ Cancelled]')
    }
  }
}

async function executeConfirmedSms(contact: ContactEntry, body: string): Promise<void> {
  smsFlow = null
  stopSmsExpiryTimer()
  stopBlinkLoop()
  resetAudioBufferState()
  processingWakeCmd = true
  processingLabel = `[Sending to ${contact.name.slice(0, 14)}...]`
  emit()
  try {
    await sendSmsReply(contact.address, body, contact.name)
    if (isNavActive()) glassesBridge?.({ screen: 'nav' })
    processingWakeCmd = false
    processingLabel = ''
    showResultOverlay(`[✓ Sent to ${contact.name.slice(0, 18)}]`, 2000)
  } catch (err) {
    console.error('[voiceWake] sendSmsReply failed:', err)
    processingWakeCmd = false
    processingLabel = ''
    showResultOverlay('[✕ Send failed]', 2200)
  }
}

export function getVoiceWakeHudBanner(): string {
  if (Date.now() < hudBannerUntil && hudBanner) {
    return hudBanner
  }
  return ''
}

export function getVoiceWakeStatus(): VoiceWakeStatus {
  return {
    enabled: getHubPrefs().voiceWakeEnabled,
    listening: isBackgroundMicRunning(),
    packetsReceived: getBackgroundMicPacketCount(),
    pausedByAppMic,
    armed: liveWakeActive || Date.now() < armedUntil || smsFlow !== null,
    transcribing,
    micError,
    lastHeard,
    lastCommand,
    lastAt,
  }
}

export function isTtsEchoGateActive(): boolean {
  return ttsEchoGateActive || Date.now() < ttsEchoGateUntil
}

export function setTtsEchoGate(active: boolean, tailMs = 450): void {
  if (active) {
    ttsEchoGateActive = true
    ttsEchoGateUntil = Date.now() + 25_000
    inSpeech = false
    queuedFinalPcm = null
  } else {
    ttsEchoGateActive = false
    ttsEchoGateUntil = tailMs > 0 ? Date.now() + tailMs : 0
    inSpeech = false
    queuedFinalPcm = null
  }
  emit()
}

export function resetVoiceWakeForConfirm(): void {
  inSpeech = false
  queuedFinalPcm = null
  noiseFloor = 0.015
  ttsEchoGateActive = false
  ttsEchoGateUntil = 0
  liveWakeActive = false
  processingWakeCmd = false
  processingLabel = ''
  emit()
}

export function setVoiceWakePaused(paused: boolean): void {
  if (pausedByAppMic === paused) return
  pausedByAppMic = paused
  if (paused) {
    inSpeech = false
    liveWakeActive = false
    processingWakeCmd = false
    processingLabel = ''
    stopBlinkLoop()
  }
  emit()
}

function extractRingSlice(startAbs: number, endAbs: number): Uint8Array | null {
  const earliestAvailable = Math.max(0, totalWritten - RING_LEN)
  const s = Math.max(earliestAvailable, startAbs)
  const count = endAbs - s
  if (count < MIN_UTTERANCE_SAMPLES) return null
  const out = new Int16Array(count)
  for (let i = 0; i < count; i++) {
    out[i] = ringBuf[(s + i) % RING_LEN]!
  }
  return new Uint8Array(out.buffer, out.byteOffset, out.byteLength)
}

const WAKE_WORD_RE =
  /(?:^|[\s,.:;"'“”‘’!?-])(?:hey|hi|ok|okay|yo|ay)[\s,.:;-]+(?:om3ga|omega|o['’]?\s*mega|oh?\s*mega|a\s*mega|amiga|mega)\b[\s,.:;!?-]*(.*)$/i
const QUICK_OMEGA_WAKE_RE =
  /^[\s,.:;"'“”‘’!?-]*(?:om3ga|omega|o['’]?\s*mega|oh?\s*mega)\b[\s,.:;!?-]*(.*)$/i
const LOOSE_ARMED_STRIP_RE =
  /^[\s,.:;"'“”‘’-]*(?:(?:hey|hi|ok|okay|yo|ay)[\s,.:;]*)?(?:om3ga|omega|o['’]?\s*mega|oh?\s*mega|a\s*mega|amiga)\b[\s,.:;-]*(.*)$/i
const MID_REC_OMEGA_GLOBAL_RE =
  /(?:^|[\s,.:;"'“”‘’!?-])(?:(?:hey|hi|ok|okay|yo|ay)[\s,.:;-]+)?(?:om3ga|omega|o['’]?\s*mega|oh?\s*mega)\b[\s,.:;!?-]+/gi

let commandStartedNewRecording = false

function selectLanguage(target: CopilotLang): void {
  setCopilotLang(target)
}

function resolveContactTarget(rawRest: string): { contact: ContactEntry | null; whoRaw: string } {
  const trimmed = rawRest
    .replace(/^my\s+/i, '')
    .replace(/\s+(?:saying|that)[\s,:-]+.*$/i, '')
    .trim()
  if (!trimmed) return { contact: null, whoRaw: '' }

  const exactWhole = findContactByVoiceQuery(trimmed)
  const words = trimmed.split(/\s+/).filter(Boolean)
  if (exactWhole && words.length <= 3) {
    return { contact: exactWhole, whoRaw: trimmed }
  }

  for (const n of [3, 2, 1]) {
    if (words.length >= n) {
      const cand = words.slice(0, n).join(' ')
      const hit = findContactByVoiceQuery(cand)
      if (hit) return { contact: hit, whoRaw: cand }
    }
  }
  return { contact: null, whoRaw: words.slice(0, Math.min(2, words.length)).join(' ') }
}

function isCancelUtterance(low: string): boolean {
  return (
    low.length <= 42 &&
    /^(?:cancel|never\s*mind|stop|abort|forget\s+it|discard|delete\s+it|don'?t\s+send|exit|close|dismiss)(?:\b.*)?$/i.test(
      low
    )
  )
}

function isRetryUtterance(low: string): boolean {
  return (
    /^(?:no|nope|nah|wrong|retry|redo|again|do\s+it\s+again|record\s+(?:it\s+)?again|re-?record|try\s+again|change\s+it|start\s+over)\b/i.test(low) ||
    /\b(?:do\s+it\s+again|record\s+again|try\s+again|not\s+what\s+i\s+said|wrong\s+person|wrong\s+contact|not\s+him|not\s+her|re-?record|change\s+(?:the\s+)?message)\b/i.test(
      low
    )
  )
}

function isWrongPersonUtterance(low: string): boolean {
  return /\b(?:wrong\s+person|wrong\s+contact|not\s+him|not\s+her|someone\s+else)\b/i.test(low)
}

function isConfirmRecipientUtterance(low: string): boolean {
  if (/\b(?:no|nope|nah|not|don'?t|wrong|cancel|retry|stop|never|redo)\b/i.test(low)) return false
  const words = low.split(/\s+/).filter(Boolean)
  if (words.length === 0 || words.length > 5) return false
  return /^(?:yes|yeah|yep|yup|correct|right|confirm|confirmed|affirmative|ok|okay|sure|go\s+ahead|that'?s\s+(?:right|him|her|it))\b/i.test(
    low
  )
}

function isConfirmSendUtterance(low: string): boolean {
  if (/\b(?:no|nope|nah|not|don'?t|wrong|cancel|retry|stop|never|redo)\b/i.test(low)) return false
  const words = low.split(/\s+/).filter(Boolean)
  if (words.length === 0 || words.length > 4) return false
  return /^(?:accept|accepted|submit|send|send\s+it|yes|yeah|yep|yup|confirm|confirmed|approve|approved|ok|okay|looks\s+good|that'?s\s+right|go\s+ahead)\b/i.test(
    low
  )
}

async function handleSmsFlowUtterance(rawText: string): Promise<void> {
  if (!smsFlow) return
  const clean = rawText.replace(/^[\s,.:;-]+|[\s.!?]+$/g, '').trim()
  if (!clean) return
  const low = clean.toLowerCase()
  const flow = smsFlow

  if (flow.stage === 'confirm-contact') {
    if (isCancelUtterance(low)) {
      clearSmsFlow('[✕ Cancelled]')
      return
    }
    if (isRetryUtterance(low)) {
      smsFlow = null
      stopSmsExpiryTimer()
      resetAudioBufferState()
      armListeningWindow(ARMED_WINDOW_MS)
      return
    }
    if (isConfirmRecipientUtterance(low)) {
      flow.stage = 'dictate-message'
      flow.draftMessage = ''
      flow.selectedOption = 0
      flow.expiresAt = Date.now() + DICTATE_TIMEOUT_MS
      resetAudioBufferState()
      startBlinkLoopImmediate()
      return
    }
    return
  }

  if (flow.stage === 'dictate-message') {
    if (isCancelUtterance(low)) {
      clearSmsFlow('[✕ Cancelled]')
      return
    }
    stopBlinkLoop()
    flow.draftMessage = stripTrailingOmegaStop(clean) || clean
    flow.stage = 'confirm-message'
    flow.selectedOption = 0
    flow.expiresAt = Date.now() + CONFIRM_TIMEOUT_MS
    resetAudioBufferState()
    emit()
    return
  }

  if (flow.stage === 'confirm-message') {
    if (isCancelUtterance(low)) {
      clearSmsFlow('[✕ Cancelled]')
      return
    }
    if (isWrongPersonUtterance(low)) {
      smsFlow = null
      stopSmsExpiryTimer()
      resetAudioBufferState()
      armListeningWindow(ARMED_WINDOW_MS)
      return
    }
    if (isRetryUtterance(low)) {
      flow.stage = 'dictate-message'
      flow.draftMessage = ''
      flow.selectedOption = 0
      flow.expiresAt = Date.now() + DICTATE_TIMEOUT_MS
      resetAudioBufferState()
      startBlinkLoopImmediate()
      return
    }
    if (isConfirmSendUtterance(low)) {
      await executeConfirmedSms(flow.contact, flow.draftMessage)
      return
    }
  }
}

async function routeOm3gaCommand(rawCmd: string): Promise<boolean> {
  const clean = rawCmd.replace(/^[\s,.:;-]+|[\s.!?]+$/g, '').trim()
  if (!clean) return false
  const low = clean.toLowerCase()
  const prevCommand = lastCommand
  const prevAt = lastAt
  lastCommand = clean
  lastAt = Date.now()

  // Hands-free confirmation on active confirming-transcript screen
  if (appActionBridge) {
    if (isConfirmSendUtterance(low) && appActionBridge('confirm-accept')) {
      commandStartedNewRecording = true
      showResultOverlay('[✓ Accepted]', 1200)
      return true
    }
    if (isRetryUtterance(low) && appActionBridge('confirm-retry')) {
      commandStartedNewRecording = true
      return true
    }
    if (isCancelUtterance(low) && appActionBridge('confirm-cancel')) {
      commandStartedNewRecording = true
      showResultOverlay('[✕ Cancelled]', 1200)
      return true
    }
  }

  // Incoming call voice controls (keeps active screen like Navigation uninterrupted)
  if (
    /^(?:answer|accept|pick\s+up|take)(?:\s+(?:the|this))?(?:\s+(?:phone\s+)?call)?$/.test(low) &&
    getLiveCallAlert()
  ) {
    const who = await performLiveCallAction('answer')
    if (isNavActive()) glassesBridge?.({ screen: 'nav' })
    if (who) setHudFlash(`[☎ Answering ${who.slice(0, 16)}]`, 2200)
    return true
  }
  if (
    /^(?:decline|reject|ignore|dismiss|hang\s+up|end)(?:\s+(?:the|this))?(?:\s+(?:phone\s+)?call)?$/.test(low) &&
    getLiveCallAlert()
  ) {
    const who = await performLiveCallAction('decline')
    if (isNavActive()) glassesBridge?.({ screen: 'nav' })
    if (who) setHudFlash(`[✕ Declined ${who.slice(0, 16)}]`, 2000)
    return true
  }

  // Background Private Audio Dictation (owner/beta only — excluded from official public builds)
  if (
    PRIVATE_AUDIO_NOTES_ENABLED &&
    (
    /^(?:start|begin|open|turn\s+on|record)\s+(?:live\s+)?(?:audio\s+)?(?:dictation|audio\s+note|voice\s+recording|recording)$/.test(
      low
    ) ||
    /^(?:dictate|dictation)$/.test(low))
  ) {
    if (isPrivateAudioNoteRecording()) {
      setHudFlash('[● Already recording]', 1800)
    } else {
      const src = getHubPrefs().audioNoteMicSource
      void startPrivateAudioNoteRecording(src)
        .then(() => setHudFlash(`[● REC (${src === 'phone' ? 'Phone' : 'G2'})]`, 2200))
        .catch(() => setHudFlash('[✕ Dictation mic failed]', 2400))
    }
    return true
  }
  if (
    PRIVATE_AUDIO_NOTES_ENABLED &&
    /^(?:stop|end|finish|save|close|turn\s+off)\s+(?:live\s+)?(?:audio\s+)?(?:dictation|audio\s+note|voice\s+recording|recording)$/.test(
      low
    )
  ) {
    if (!isPrivateAudioNoteRecording()) {
      setHudFlash('[Not recording]', 1600)
    } else {
      void stopPrivateAudioNoteRecording()
        .then((saved) => {
          if (saved) setHudFlash(`[■ Saved ${formatAudioDuration(saved.durationMs)}]`, 2400)
          else setHudFlash('[■ Recording too short]', 2000)
        })
        .catch(() => setHudFlash('[✕ Save failed]', 2200))
    }
    return true
  }

  // Go back / Close current screen or Navigator (does not swallow "close omega hub" / "close the app")
  if (
    /^(?:go\s+back|back|previous\s+screen|return|go\s+back\s+to\s+(?:what\s+i\s+was\s+doing|previous|last\s+screen)|close|close\s+(?:this|screen|page|view|window|navigator|navigation|drive\s+nav(?:igation)?|map)|exit\s+(?:navigator|navigation|map))$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'back' })
    return true
  }

  // Start new AI chat or follow-up:
  // - Explicit AI name ("new Grok/Gemini/Claude chat") works anywhere
  // - Bare "start new chat" / "follow up" is scoped strictly to active AI views
  const curView = activeViewGetter?.() ?? ''
  const inAiView = curView === 'grok' || curView === 'o3'
  const newChatMatch = low.match(
    /^(?:start\s+(?:a\s+)?)?new\s+(?:(grok|grock|groq|gemini|chat\s*gpt|gpt|claude|ai)\s+)?(?:chat|conversation|prompt|message|question|thread)$/
  )
  if (newChatMatch) {
    if (!newChatMatch[1] && !inAiView) {
      return false
    }
    if (newChatMatch[1]) selectAiSlotByVoiceAlias(newChatMatch[1])
    setActiveGrokSessionId(null)
    commandStartedNewRecording = true
    glassesBridge?.({ screen: 'grok' })
    appActionBridge?.('grok-new-chat')
    return true
  }
  if (/^(?:follow\s+up|ask\s+follow\s+up|reply|reply\s+(?:to\s+)?(?:chat|grok|ai|message)|continue\s+(?:chat|conversation)|next\s+question)$/.test(low)) {
    if (!inAiView) return false
    commandStartedNewRecording = true
    glassesBridge?.({ screen: 'grok' })
    appActionBridge?.('grok-reply')
    return true
  }

  if (isCancelUtterance(low)) {
    disarmListeningWindow()
    emit()
    return true
  }

  // Display Off / On & 5-Level Brightness Control
  if (
    /^(?:turn\s+(?:the\s+)?(?:display|screen|glasses\s+display)\s+off|turn\s+off\s+(?:the\s+)?(?:display|screen)|display\s+off|screen\s+off|sleep\s+display|blackout)$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'clear-voice-stop' })
    setDisplayOff(true)
    return true
  }
  if (
    /^(?:turn\s+(?:the\s+)?(?:display|screen)\s+on|turn\s+on\s+(?:the\s+)?(?:display|screen)|display\s+on|wake\s+(?:up|display|screen))$/.test(
      low
    )
  ) {
    setDisplayOff(false)
    return true
  }

  const lvlWordMap: Record<string, DisplayBrightnessLevel> = {
    '1': 1, one: 1, '2': 2, two: 2, '3': 3, three: 3, '4': 4, four: 4, '5': 5, five: 5,
  }
  const lvlMatch =
    low.match(
      /^(?:(?:set|turn|put|change|dim|brighten)\s+)(?:(?:the\s+)?(?:display|glasses|screen|brightness)(?:\s+brightness)?\s+)?(?:to\s+|at\s+)?level\s+(1|2|3|4|5|one|two|three|four|five)$/
    ) ||
    low.match(
      /^(?:the\s+)?(?:display|glasses|screen|brightness)(?:\s+brightness)?(?:\s+to|\s+at)?\s+level\s+(1|2|3|4|5|one|two|three|four|five)$/
    ) ||
    low.match(/^(?:brightness|display)\s+(1|2|3|4|5|one|two|three|four|five)$/)
  if (lvlMatch?.[1]) {
    const target = lvlWordMap[lvlMatch[1]]
    if (target) {
      const chk = validateBrightnessForClearVoice(target, isClearVoiceDimFloorActive())
      if (!chk.ok) {
        showResultOverlay(chk.error || 'You cannot dim any lower with current Clear Voice settings.', 3400)
      } else {
        updateHubPrefs({ displayBrightness: target })
        showResultOverlay(`[☀ Brightness: Level ${target}]`, 1800)
      }
      return true
    }
  }
  if (/^(?:dim\s+(?:the\s+)?(?:display|glasses|screen)|brightness\s+down|dimmer)$/.test(low)) {
    const cur = getHubPrefs().displayBrightness
    const target = Math.max(1, cur - 1) as DisplayBrightnessLevel
    const chk = validateBrightnessForClearVoice(target, isClearVoiceDimFloorActive())
    if (!chk.ok) {
      showResultOverlay(chk.error || 'You cannot dim any lower with current Clear Voice settings.', 3400)
    } else {
      updateHubPrefs({ displayBrightness: target })
      showResultOverlay(`[☀ Brightness: Level ${target}]`, 1800)
    }
    return true
  }
  if (/^(?:brighten\s+(?:the\s+)?(?:display|glasses|screen)|brightness\s+up|brighter)$/.test(low)) {
    const cur = getHubPrefs().displayBrightness
    const target = Math.min(5, cur + 1) as DisplayBrightnessLevel
    updateHubPrefs({ displayBrightness: target })
    showResultOverlay(`[☀ Brightness: Level ${target}]`, 1800)
    return true
  }

  // Clear Voice hands-free launch & stop
  if (
    /^(?:run|start|open|launch|enable|begin|turn\s+on|show|go\s+to)\s+(?:the\s+)?(?:clear\s*voice|live\s+captions?|captions?|hearing\s*assist)$/.test(
      low
    ) ||
    /^(?:clear\s*voice|live\s+captions?|hearing\s*assist)$/.test(low)
  ) {
    glassesBridge?.({ screen: 'clear-voice-start' })
    return true
  }
  if (
    /^(?:stop|close|exit|end|quit|disable|turn\s+off)\s+(?:the\s+)?(?:clear\s*voice|live\s+captions?|captions?|hearing\s*assist|movie\s+mode|theater\s+mode|cinema\s+mode|closed\s+captions?)$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'clear-voice-stop' })
    return true
  }

  // Movie Mode (L1 closed captioning)
  if (
    /^(?:run|start|open|launch|enable|begin|turn\s+on|enter|show|go\s+to)\s+(?:the\s+)?(?:movie\s+mode|theater\s+mode|cinema\s+mode|closed\s+captions?)$/.test(
      low
    ) ||
    /^(?:movie\s+mode|theater\s+mode|cinema\s+mode|closed\s+captions?)$/.test(low)
  ) {
    glassesBridge?.({ screen: 'movie-mode-start' })
    return true
  }

  // Language Co-Pilot Conversation Mode hands-free launch & stop (uses currently selected language)
  if (
    /^(?:run|start|open|launch|enable|begin|turn\s+on|enter|go\s+to)\s+(?:the\s+)?(?:(?:language\s+)?co-?\s*pilot\s+)?conversation(?:\s+mode)?$/.test(
      low
    ) ||
    /^(?:(?:language\s+)?co-?\s*pilot\s+)?conversation\s+mode$/.test(low)
  ) {
    glassesBridge?.({ screen: 'copilot-conv-start' })
    return true
  }
  if (
    /^(?:stop|close|exit|end|quit|disable|turn\s+off)\s+(?:the\s+)?(?:(?:language\s+)?co-?\s*pilot(?:\s+conversation(?:\s+mode)?)?|conversation(?:\s+mode)?|translator(?:\s+conversation(?:\s+mode)?)?)$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'copilot-conv-stop' })
    return true
  }

  if (/^(?:open|show|pull\s*down)\s+widgets?$/.test(low) || low === 'widgets') {
    glassesBridge?.({ screen: 'open-widgets' })
    return true
  }
  if (/^(?:close|hide)\s+widgets?$/.test(low)) {
    glassesBridge?.({ screen: 'close-widgets' })
    return true
  }
  if (
    /^(?:go\s+(?:to\s+)?(?:the\s+)?home(?:\s+screen)?|back\s+(?:to\s+)?home|home(?:\s+screen)?|take\s+me\s+home|show\s+(?:the\s+)?home(?:\s+screen)?)$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'home' })
    return true
  }
  if (
    /^(?:(?:go\s+to|open|show|take\s+me\s+to|back\s+to)\s+(?:the\s+)?(?:dashboard|hub)|dashboard|hub|main\s+menu)$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'hub' })
    return true
  }
  if (
    /^(?:(?:exit|close|quit|leave)\s+(?:the\s+)?(?:om3ga|omega)(?:\s+hub)?|(?:exit|close|quit)\s+(?:the\s+)?(?:hub|app)|(?:exit|return|go\s+back|back)\s+to\s+even(?:\s+realities)?|even\s+realities|exit)$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'exit-hub' })
    return true
  }
  if (
    /^(?:(?:list|show|open|display|view)\s+(?:me\s+)?(?:a\s+list\s+of\s+)?(?:all\s+)?(?:of\s+)?(?:the\s+|your\s+|my\s+)?|give\s+me\s+(?:a\s+list\s+of\s+)?(?:all\s+)?(?:of\s+)?(?:the\s+|your\s+|my\s+)?|what\s+are\s+(?:all\s+)?(?:of\s+)?(?:the\s+|your\s+|my\s+)?|(?:all\s+)?(?:of\s+)?(?:the\s+|your\s+|my\s+)?)?voice\s+commands?(?:\s+list)?$/.test(
      low
    )
  ) {
    glassesBridge?.({ screen: 'voice-commands' })
    return true
  }

  // Media controls (in-place)
  if (/^(?:pause|pause\s+music|pause\s+audio|stop\s+music)$/.test(low)) {
    void sendMediaAction('play-pause')
    setHudFlash('[⏸ PAUSE]')
    return true
  }
  if (/^(?:play|play\s+music|resume|resume\s+music)$/.test(low)) {
    void sendMediaAction('play-pause')
    setHudFlash('[▶ PLAY]')
    return true
  }
  if (/^(?:next|next\s+track|skip|skip\s+track|next\s+song)$/.test(low)) {
    void sendMediaAction('next')
    setHudFlash('[⏭ NEXT TRACK]')
    return true
  }
  if (/^(?:previous|previous\s+track|prev\s+track|last\s+song)$/.test(low)) {
    void sendMediaAction('prev')
    setHudFlash('[⏮ PREV TRACK]')
    return true
  }
  if (/^volume\s+up$/.test(low)) {
    void sendMediaAction('vol-up')
    setHudFlash('[🔊 VOL +10%]')
    return true
  }
  if (/^volume\s+down$/.test(low)) {
    void sendMediaAction('vol-down')
    setHudFlash('[🔉 VOL -10%]')
    return true
  }

  // Omega Search ("Omega, search <query>" / "look up <query>" / "open search")
  if (/^(?:open|show|go\s+to)\s+(?:omega\s+|web\s+)?search$/i.test(low)) {
    setSearchCursor(0)
    glassesBridge?.({ screen: 'search' })
    return true
  }
  const omegaSearchMatch = clean.match(
    /^(?:(?:omega|web|internet|online)\s+)?(?:search(?:\s+(?:the\s+web|online|google))?(?:\s+for)?|look\s+up|google(?!\s+(?:gemini|ai)\b))\s+(.+)$/i
  )
  const omegaSearchQuery = omegaSearchMatch?.[1]?.trim().replace(/^for\s+/i, '').trim() || ''
  if (omegaSearchQuery && !/^(?:app|screen|tab|window)$/i.test(omegaSearchQuery)) {
    setSearchCursor(0)
    glassesBridge?.({ screen: 'search' })
    void askOmegaSearch(omegaSearchQuery)
    return true
  }

  // AI Chat (Grok / Gemini / ChatGPT / Claude / Custom wired slots)
  const aiAskMatch = clean.match(
    /^(?:ask\s+)?(ai\s+chat|ai\s+assistant|ai\s+agent|assistant|agent|ai|grok|grock|groq|brock|grog|x\s*ai|gemini|google\s+gemini|google\s+ai|chat\s*gpt|gpt|open\s*ai|claude(?!\s+code\b)|claud(?!\s+code\b)|clawd|anthropic|perplexity|deep\s*seek|meta\s+ai|llama|mistral|qwen|kimi|ollama|local\s+ai|microsoft\s+copilot)[\s,:-]+(.+)$/i
  )
  const aiAskTarget = aiAskMatch?.[1]?.trim() || ''
  const aiAskPrompt = aiAskMatch?.[2]?.trim() || ''
  if (
    aiAskPrompt &&
    !/^(?:app|screen|tab|window)$/i.test(aiAskPrompt) &&
    !(/^(?:ai|agent|assistant)$/i.test(aiAskTarget) && !/^ask\s+/i.test(clean))
  ) {
    selectAiSlotByVoiceAlias(aiAskTarget)
    setActiveGrokSessionId(null)
    glassesBridge?.({ screen: 'grok' })
    void askGrok(aiAskPrompt, null)
    return true
  }

  // iOS calling limitation
  const callMatch = clean.match(/^(?:call|dial|phone|make\s+a\s+call(?:\s+to)?)\s+(?!alerts?\b)(.+)$/i)
  if (callMatch?.[1]) {
    showResultOverlay('[iOS: Use Phone/Siri to call]', 2200)
    return true
  }

  // Strict two-step in-place SMS flow
  const smsRestMatch = clean.match(
    /^(?:text|message|send\s+(?:a\s+)?(?:text|message)\s+to)\s+(.+)$/i
  )
  if (smsRestMatch?.[1] && !/^(?:messages|texts|sms)$/i.test(smsRestMatch[1].trim())) {
    const { contact, whoRaw } = resolveContactTarget(smsRestMatch[1].trim())
    if (contact) {
      stopBlinkLoop()
      smsFlow = {
        stage: 'confirm-contact',
        contact,
        draftMessage: '',
        selectedOption: 0,
        expiresAt: Date.now() + CONFIRM_TIMEOUT_MS,
      }
      resetAudioBufferState()
      ensureSmsExpiryTimer()
      emit()
      return true
    }
    showResultOverlay(`[✕ No contact "${whoRaw.slice(0, 14)}"]`, 2200)
    return true
  }

  // Navigation commands
  if (/^(?:open|check|show|go\s+to|take\s+me\s+to)\s+(?:my\s+)?(?:messages|text\s+messages|texts|sms)$/.test(low)) {
    glassesBridge?.({ screen: 'messages' })
    return true
  }

  if (/^(?:stop|cancel|end|abort|clear)\s+(?:the\s+|my\s+)?(?:navigation|navigator|route|directions|drive\s+nav(?:igation)?)$/.test(low)) {
    stopDriveNavigation()
    glassesBridge?.({ screen: 'nav' })
    return true
  }
  const navMatch = clean.match(/^(?:navigate\s+to|directions\s+to|drive\s+to|take\s+me\s+to)\s+(.+)$/i)
  if (
    navMatch?.[1] &&
    !/^(?:the\s+)?(?:ai|ai\s+assistant|ai\s+agent|agent|assistant|chatbot|grok|grock|groq|brock|grog|x\s*ai|gemini|google\s+gemini|google\s+ai|chat\s*gpt|gpt|open\s*ai|claude|claud|clawd|anthropic|perplexity|deep\s*seek|meta\s+ai|llama|mistral|qwen|kimi|ollama|local\s+ai|microsoft\s+copilot|o3|terminals?|claude\s+code|shell|messages|text\s+messages|calls|call\s+alerts|email|calendar|crypto|notes|voice\s+notes?|navigation|navigator|nav|drive\s+nav(?:igation)?|map|gps|translator|language\s+co-?pilot|spanish|russian|mandarin|hub)$/i.test(
      navMatch[1].trim()
    )
  ) {
    glassesBridge?.({ screen: 'nav' })
    void startDriveNavigation(navMatch[1].trim())
    return true
  }
  if (
    /^(?:open(?:\s+up)?|show|go\s+to|go\s+back\s+to|take\s+me\s+to|back\s+to|return\s+to|switch\s+to)\s+(?:the\s+|my\s+)?(?:navigation|navigator|nav|drive\s+nav(?:igation)?|map|gps)$/.test(
      low
    ) ||
    /^(?:navigator|navigation|drive\s+nav(?:igation)?)$/.test(low)
  ) {
    glassesBridge?.({ screen: 'nav' })
    return true
  }

  // Calendar (navigation only)
  if (/^(?:open|check|show|go\s+to|take\s+me\s+to|my)\s+(?:my\s+)?(?:calendar|schedule|agenda)$/.test(low)) {
    void refreshCalendarAgenda(true)
    glassesBridge?.({ screen: 'calendar' })
    return true
  }

  // Notes (navigation only)
  if (/^(?:open|show|go\s+to|take\s+me\s+to|my)\s+(?:my\s+)?notes?$/.test(low)) {
    glassesBridge?.({ screen: 'notes' })
    return true
  }

  // Crypto
  if (/^(?:open|check|show|go\s+to|take\s+me\s+to)\s+(?:my\s+)?(?:crypto|bitcoin|portfolio)$/.test(low)) {
    void refreshCryptoPrices()
    glassesBridge?.({ screen: 'crypto' })
    return true
  }

  // Email
  if (/^(?:open|check|show|go\s+to|take\s+me\s+to)\s+(?:my\s+)?(?:email|inbox|mail)$/.test(low)) {
    void loadEmailAccounts()
    glassesBridge?.({ screen: 'email' })
    return true
  }

  // Calls (read-only Call Alerts)
  if (/^(?:open|check|show|go\s+to|take\s+me\s+to)\s+(?:my\s+)?(?:calls|call\s+alerts|missed\s+calls|call\s+log)$/.test(low)) {
    glassesBridge?.({ screen: 'calls' })
    return true
  }

  // Language Co-Pilot / Translate
  const transMatch = clean.match(
    /^translate(?:\s+(?:to|into)\s+(spanish|russian|mandarin|chinese))?[\s,:-]+(.+)$/i
  )
  if (transMatch?.[2]) {
    const langWord = (transMatch[1] || '').toLowerCase()
    if (langWord === 'russian') selectLanguage('ru')
    else if (langWord === 'mandarin' || langWord === 'chinese') selectLanguage('zh')
    else if (langWord === 'spanish') selectLanguage('es')
    glassesBridge?.({ screen: 'spanish' })
    void translateSpanish('say', transMatch[2].trim())
    return true
  }
  if (
    /^(?:open|show|go\s+to|take\s+me\s+to)\s+(?:the\s+)?(?:translator|language|language\s+co-?pilot|spanish|russian|mandarin)$/.test(
      low
    )
  ) {
    if (low.includes('russian')) selectLanguage('ru')
    else if (low.includes('mandarin')) selectLanguage('zh')
    else if (low.includes('spanish')) selectLanguage('es')
    glassesBridge?.({ screen: 'spanish' })
    return true
  }

  // O3 ask
  const o3AskMatch = clean.match(/^(?:ask\s+o3|o3)[\s,:-]+(.+)$/i)
  if (o3AskMatch?.[1]) {
    setO3Cursor(0)
    glassesBridge?.({ screen: 'o3' })
    void askO3(o3AskMatch[1].trim(), 'glasses')
    return true
  }

  // Registry-driven universal app launcher (covers Terminals, AI Assistant, O3, and every Hub module)
  const strippedTarget = low
    .replace(
      /^(?:(?:open\s+up|open|launch|start|run|show|check|go\s+to|go\s+back\s+to|switch\s+to|take\s+me\s+to|pull\s+up)\s+)?(?:the\s+|my\s+)?/,
      ''
    )
    .replace(/\s+(?:app|screen|tab|window)$/, '')
    .trim()

  const aiOpenAliases = new Set([
    'ai', 'ai chat', 'ai assistant', 'ai agent', 'agent', 'assistant', 'chatbot', 'chat bot',
    'grok', 'grock', 'groq', 'brock', 'grog', 'opengrok', 'opengrock', 'xai', 'x ai',
    'gemini', 'google gemini', 'google ai',
    'chatgpt', 'chat gpt', 'gpt', 'openai', 'open ai',
    'claude', 'claud', 'clawd', 'anthropic',
    'perplexity', 'deepseek', 'deep seek', 'meta ai', 'llama', 'mistral', 'qwen', 'kimi',
    'ollama', 'local ai', 'microsoft copilot',
  ])
  const matchesConfiguredAi = (() => {
    if (strippedTarget.length < 3) return false
    const cands = new Set<string>()
    for (const slot of getWiredAiSlots()) {
      const disp = getAiSlotDisplayName(slot).toLowerCase().trim()
      if (disp.length >= 3) cands.add(disp)
      if (slot.provider !== 'none') {
        const provLabel = (AI_PROVIDER_DEFAULTS[slot.provider]?.label || '').toLowerCase().trim()
        if (provLabel.length >= 3) cands.add(provLabel)
      }
      const rawModel = (slot.model || '').toLowerCase().trim()
      if (rawModel) {
        cands.add(rawModel)
        const noTag = rawModel.split(':')[0]?.split('/').pop()?.trim() || ''
        if (noTag.length >= 3) {
          cands.add(noTag)
          const spaced = noTag.replace(/[-_]+/g, ' ').trim()
          if (spaced.length >= 3) cands.add(spaced)
          const stem = spaced.split(/[\s\d.]+/)[0]?.trim() || ''
          if (stem.length >= 3) cands.add(stem)
        }
      }
    }
    return cands.has(strippedTarget)
  })()

  if (aiOpenAliases.has(strippedTarget) || matchesConfiguredAi) {
    setActiveGrokSessionId(null)
    void refreshGrokSessions()
    selectAiSlotByVoiceAlias(strippedTarget)
    glassesBridge?.({ screen: 'grok' })
    return true
  }

  for (const mod of ALL_HUB_MODULES) {
    if (mod.id === 'status') continue
    if (mod.voiceAliases.includes(strippedTarget)) {
      switch (mod.id) {
        case 'grok':
          setActiveGrokSessionId(null)
          void refreshGrokSessions()
          glassesBridge?.({ screen: 'grok' })
          return true
        case 'o3':
          setO3Cursor(0)
          glassesBridge?.({ screen: 'o3' })
          return true
        case 'terminals':
          glassesBridge?.({ screen: 'terminals' })
          return true
        case 'calendar':
          void refreshCalendarAgenda(true)
          glassesBridge?.({ screen: 'calendar' })
          return true
        case 'crypto':
          void refreshCryptoPrices()
          glassesBridge?.({ screen: 'crypto' })
          return true
        case 'email':
          void loadEmailAccounts()
          glassesBridge?.({ screen: 'email' })
          return true
        case 'spanish':
          if (strippedTarget.includes('russian')) selectLanguage('ru')
          else if (strippedTarget.includes('mandarin') || strippedTarget.includes('chinese')) selectLanguage('zh')
          else if (strippedTarget.includes('spanish')) selectLanguage('es')
          glassesBridge?.({ screen: 'spanish' })
          return true
        case 'messages':
          glassesBridge?.({ screen: 'messages' })
          return true
        case 'calls':
          glassesBridge?.({ screen: 'calls' })
          return true
        case 'nav':
          glassesBridge?.({ screen: 'nav' })
          return true
        case 'notes':
          glassesBridge?.({ screen: 'notes' })
          return true
      }
    }
  }


  // Natural "what" questions -> Omega Search (runs last so built-in commands win first)
  const whatRemainder = clean
    .replace(/^what(?:['’]s|['’]re|\s+(?:is|are|was|were|will|would|does|do|did|can|could))?\b/i, '')
    .replace(/^(?:\s+(?:the|a|an|this|that|it|my|your|our))+\b/i, '')
    .replace(/[?.!,;:'"“”‘’]+/g, '')
    .trim()
  if (/^what(?:['’]s|['’]re|\b)/i.test(clean) && whatRemainder.length >= 3) {
    setSearchCursor(0)
    glassesBridge?.({ screen: 'search' })
    void askOmegaSearch(clean)
    return true
  }

  lastCommand = prevCommand
  lastAt = prevAt
  return false
}

export async function tryInterceptForegroundOmegaCommand(rawText: string): Promise<boolean> {
  const trimmed = rawText.trim()
  const candidates: Array<{ prefix: string; cmdRaw: string }> = []
  MID_REC_OMEGA_GLOBAL_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = MID_REC_OMEGA_GLOBAL_RE.exec(trimmed)) !== null) {
    const prefix = trimmed.slice(0, match.index).trim()
    const cmdRaw = trimmed.slice(match.index + match[0].length).trim()
    if (cmdRaw.length >= 2) {
      candidates.push({ prefix, cmdRaw })
    }
  }
  if (candidates.length === 0) return false

  // Evaluate right-to-left first so "tell me about omega 3, wait Omega open crypto"
  // catches the trailing command, while falling back left-to-right so
  // "Omega, search omega 3 benefits" still routes the full search query.
  for (let i = candidates.length - 1; i >= 0; i--) {
    const { prefix, cmdRaw } = candidates[i]!
    const cmdLow = cmdRaw.toLowerCase().replace(/[.!?,;:'"“”‘’]+$/g, '').trim()

    // Trailing submit cue after real prompt speech (e.g. "What is 2+2, Omega send/stop")
    if (
      prefix.length >= 6 &&
      /^(?:stop|send|done|submit|finish|that'?s\s+it)$/.test(cmdLow)
    ) {
      return false
    }

    // Standalone submit cue while recording
    if (/^(?:send|submit|done|finish|that'?s\s+it)$/.test(cmdLow)) {
      appActionBridge?.('submit-recording')
      return true
    }

    // Explicit cancel / discard recording ONLY — never cancels active Drive Nav
    if (
      /^(?:cancel|never\s*mind|abort|forget\s+it|discard|delete\s+it|don'?t\s+send|stop|stop\s+recording|cancel\s+recording)$/.test(
        cmdLow
      )
    ) {
      appActionBridge?.('abort-recording')
      setHudFlash('[✕ Canceled]', 1600)
      return true
    }

    commandStartedNewRecording = false
    const handled = await routeOm3gaCommand(cmdRaw)
    if (!handled) continue
    if (!commandStartedNewRecording) {
      appActionBridge?.('abort-recording')
    }
    disarmListeningWindow()
    liveWakeActive = false
    processingWakeCmd = false
    processingLabel = ''
    queuedFinalPcm = null
    inSpeech = false
    emit()
    return true
  }

  return false
}

async function processUtterancePcm(pcm: Uint8Array): Promise<void> {
  if (pausedByAppMic || isTtsEchoGateActive()) return
  const fgRecording = isGlassesMicActive()
  if (transcribing) {
    queuedFinalPcm = pcm
    return
  }
  transcribing = true
  const inSmsFlow = !fgRecording && smsFlow !== null
  const wasArmedAtStart = !fgRecording && !inSmsFlow && Date.now() < armedUntil
  if (wasArmedAtStart) {
    processingWakeCmd = true
    processingLabel = '[Working...]'
    emit()
  }

  try {
    const rawText = await transcribeWakeAudio(pcm)
    if (!rawText || rawText.length < 2) return
    if (/^(\[.*\]|\(.*\)|thank you\.?|thanks for watching\.?|you\.?)$/i.test(rawText)) return
    lastHeard = rawText
    emit()

    if (fgRecording || isGlassesMicActive()) {
      await tryInterceptForegroundOmegaCommand(rawText)
      return
    }

    if (smsFlow) {
      await handleSmsFlowUtterance(rawText)
      return
    }

    const wasArmed = Date.now() < armedUntil
    const quick = Boolean(getHubPrefs().voiceWakeEnabled && getHubPrefs().quickOmegaCommands)
    const strictMatch = rawText.match(WAKE_WORD_RE) || (quick ? rawText.match(QUICK_OMEGA_WAKE_RE) : null)
    if (strictMatch) {
      setDisplayOff(false)
      const remainder = (strictMatch[1] || '').trim()
      if (remainder.length >= 2) {
        disarmListeningWindow()
        liveWakeActive = false
        processingWakeCmd = false
        processingLabel = ''
        commandStartedNewRecording = false
        const handled = await routeOm3gaCommand(remainder)
        if (handled) {
          if (!commandStartedNewRecording) appActionBridge?.('abort-recording')
          queuedFinalPcm = null
          inSpeech = false
          emit()
        } else {
          // Heard wake word + unrecognized remainder: disarm cleanly instead of locking open
          disarmListeningWindow()
          liveWakeActive = false
          queuedFinalPcm = null
          inSpeech = false
          emit()
        }
      } else {
        queuedFinalPcm = null
        liveWakeActive = false
        processingWakeCmd = false
        processingLabel = ''
        armListeningWindow(ARMED_WINDOW_MS)
      }
      return
    }

    if (wasArmed) {
      const stripped = rawText.match(LOOSE_ARMED_STRIP_RE)?.[1]?.trim()
      const cmd = stripped || rawText
      if (cmd.length >= 2) {
        commandStartedNewRecording = false
        const handled = await routeOm3gaCommand(cmd)
        if (handled) {
          if (!commandStartedNewRecording) appActionBridge?.('abort-recording')
          disarmListeningWindow()
          liveWakeActive = false
          processingWakeCmd = false
          processingLabel = ''
          queuedFinalPcm = null
          inSpeech = false
          emit()
        } else {
          // Unrecognized speech during armed window: disarm cleanly so conversation never loops
          disarmListeningWindow()
          liveWakeActive = false
          processingWakeCmd = false
          processingLabel = ''
          queuedFinalPcm = null
          inSpeech = false
          emit()
        }
      }
    }
  } finally {
    transcribing = false
    processingWakeCmd = false
    processingLabel = ''
    liveWakeActive = false
    if (shouldBlinkNow() && !blinkTimer) {
      scheduleNextBlink()
    }
    emit()
    if (queuedFinalPcm) {
      const next = queuedFinalPcm
      queuedFinalPcm = null
      void processUtterancePcm(next)
    }
  }
}

function onG2PcmChunk(u8: Uint8Array): void {
  if (isTtsEchoGateActive()) {
    inSpeech = false
    return
  }
  if (!getHubPrefs().voiceWakeEnabled || pausedByAppMic) {
    inSpeech = false
    return
  }
  const sampleCount = Math.floor(u8.byteLength / 2)
  if (sampleCount <= 0) return
  if (micError) {
    micError = ''
    emit()
  }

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
  const thresh = Math.min(0.28, Math.max(0.006, noiseFloor * 1.85))

  const isDictating = smsFlow?.stage === 'dictate-message'
  const isConfirming =
    smsFlow?.stage === 'confirm-contact' || smsFlow?.stage === 'confirm-message'
  const isArmed = now < armedUntil
  const maxSamples = isDictating ? MAX_DICTATE_SAMPLES : MAX_WAKE_SAMPLES
  const silenceHoldMs = isDictating
    ? SILENCE_DICTATE_MS
    : isConfirming
      ? SILENCE_CONFIRM_MS
      : isArmed
        ? SILENCE_ARMED_MS
        : SILENCE_WAKE_MS

  if (rms > thresh) {
    noiseFloor = noiseFloor * 0.985 + rms * 0.015
    if (!inSpeech) {
      inSpeech = true
      speechStartSample = Math.max(0, totalWritten - PRE_ROLL_SAMPLES)
    }
    lastVoiceMs = now
    if (now < armedUntil) {
      armedUntil = Math.max(armedUntil, now + 4500)
    }
    if (smsFlow) {
      smsFlow.expiresAt = Math.max(smsFlow.expiresAt, now + 4500)
    }
    if (totalWritten - speechStartSample >= maxSamples) {
      const pcm = extractRingSlice(speechStartSample, totalWritten)
      speechStartSample = Math.max(0, totalWritten - OVERLAP_SAMPLES)
      noiseFloor = noiseFloor * 0.65 + rms * 0.35
      if (pcm) void processUtterancePcm(pcm)
    }
  } else {
    noiseFloor = noiseFloor * 0.93 + rms * 0.07
    if (inSpeech && now - lastVoiceMs >= silenceHoldMs) {
      inSpeech = false
      const pcm = extractRingSlice(speechStartSample, totalWritten)
      if (pcm) void processUtterancePcm(pcm)
    }
  }
}

let lastSyncedVoiceWake: boolean | null = null

async function syncWakeTap(): Promise<void> {
  const on = getHubPrefs().voiceWakeEnabled
  if (on && lastSyncedVoiceWake === true && isBackgroundMicRunning()) {
    return
  }
  if (!on && lastSyncedVoiceWake === false) {
    return
  }
  lastSyncedVoiceWake = on
  if (on) {
    micError = ''
    const ok = await setBackgroundAudioTap(onG2PcmChunk)
    if (!ok) {
      micError = 'Waiting for G2 glasses BLE audio bridge...'
    }
    emit()
  } else {
    inSpeech = false
    liveWakeActive = false
    processingWakeCmd = false
    processingLabel = ''
    disarmListeningWindow()
    smsFlow = null
    stopSmsExpiryTimer()
    stopBlinkLoop()
    resultOverlayText = ''
    resultOverlayUntil = 0
    micError = ''
    if (getHubPrefs().quickOmegaCommands) {
      updateHubPrefs({ quickOmegaCommands: false })
    }
    await setBackgroundAudioTap(null)
    emit()
  }
}

let lastStaleRestartAt = 0

export async function toggleVoiceWakeFromUi(): Promise<void> {
  const next = !getHubPrefs().voiceWakeEnabled
  if (next) {
    const allowed = await requestMicConsent('"Hey Omega" voice wake')
    if (!allowed) return
  }
  updateHubPrefs(
    next
      ? { voiceWakeEnabled: true }
      : { voiceWakeEnabled: false, quickOmegaCommands: false }
  )
  await syncWakeTap()
}

export function startVoiceWakeEngine(): () => void {
  if (!engineBooted) {
    engineBooted = true
    setTimeout(() => {
      if (getHubPrefs().voiceWakeEnabled) void syncWakeTap()
    }, 1200)
    keepAliveTimer = setInterval(() => {
      if (
        !getHubPrefs().voiceWakeEnabled ||
        pausedByAppMic ||
        isGlassesMicActive() ||
        isClearVoiceMicRunning()
      ) {
        return
      }
      if (!isBackgroundMicRunning()) {
        void syncWakeTap()
        return
      }
      if (typeof document !== 'undefined' && document.hidden) return
      const now = Date.now()
      const lastPkt = getLastBackgroundPacketAt()
      const openedAt = getBackgroundOpenedAt()
      const refTs = lastPkt > 0 ? lastPkt : openedAt
      if (refTs > 0 && now - refTs > 10_000 && now - lastStaleRestartAt > 12_000) {
        lastStaleRestartAt = now
        void restartBackgroundAudioTap().then(() => emit())
      }
    }, 4000)
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden || !getHubPrefs().voiceWakeEnabled) return
        if (pausedByAppMic || isGlassesMicActive() || isClearVoiceMicRunning()) return
        if (!isBackgroundMicRunning()) {
          void syncWakeTap()
          return
        }
        const now = Date.now()
        const lastPkt = getLastBackgroundPacketAt()
        const openedAt = getBackgroundOpenedAt()
        const refTs = lastPkt > 0 ? lastPkt : openedAt
        if (refTs > 0 && now - refTs > 3_000 && now - lastStaleRestartAt > 5_000) {
          lastStaleRestartAt = now
          void restartBackgroundAudioTap().then(() => emit())
        }
      })
    }
    subscribeHubConfig(() => {
      if (getHubPrefs().voiceWakeEnabled !== lastSyncedVoiceWake) {
        void syncWakeTap()
      }
    })
  }
  return () => {
    if (keepAliveTimer) {
      clearInterval(keepAliveTimer)
      keepAliveTimer = null
    }
    clearArmedTimer()
    stopSmsExpiryTimer()
    stopBlinkLoop()
  }
}
