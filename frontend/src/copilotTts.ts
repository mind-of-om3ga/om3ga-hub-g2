import { store } from './store'
import { shouldUsePhoneAi, getConnMode } from './offlineEngine'
import { setTtsEchoGate } from './voiceWakeClient'
import type { CopilotLang } from './hubExtrasClient'

export interface CopilotTtsState {
  speaking: boolean
  engine: 'server' | 'phone' | 'idle'
  unlocked: boolean
  autoplayBlocked: boolean
  lastError: string
}

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

export type CopilotTtsLang = CopilotLang | 'en'

const LANG_BCP47: Record<CopilotTtsLang, string> = {
  es: 'es-MX',
  ru: 'ru-RU',
  zh: 'zh-CN',
  en: 'en-US',
}

const ECHO_TAIL_MS = 450

let sharedAudio: HTMLAudioElement | null = null
let activeObjectUrl: string | null = null
let safetyTimer: ReturnType<typeof setTimeout> | null = null
let speakToken = 0

let state: CopilotTtsState = {
  speaking: false,
  engine: 'idle',
  unlocked: false,
  autoplayBlocked: false,
  lastError: '',
}

const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeCopilotTts(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function getCopilotTtsState(): CopilotTtsState {
  return { ...state }
}

function getAudioEl(): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null
  if (!sharedAudio) {
    sharedAudio = new Audio()
    sharedAudio.preload = 'auto'
    ;(sharedAudio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true
  }
  return sharedAudio
}

function clearSafetyTimer(): void {
  if (safetyTimer) {
    clearTimeout(safetyTimer)
    safetyTimer = null
  }
}

function revokeActiveUrl(): void {
  if (activeObjectUrl) {
    try { URL.revokeObjectURL(activeObjectUrl) } catch {}
    activeObjectUrl = null
  }
}

function finishPlayback(tailMs = ECHO_TAIL_MS): void {
  clearSafetyTimer()
  revokeActiveUrl()
  state = { ...state, speaking: false, engine: 'idle' }
  setTtsEchoGate(false, tailMs)
  emit()
}

export function stopCopilotSpeech(): void {
  speakToken += 1
  clearSafetyTimer()
  if (sharedAudio) {
    try {
      sharedAudio.onended = null
      sharedAudio.onerror = null
      sharedAudio.pause()
      sharedAudio.currentTime = 0
    } catch {}
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.cancel() } catch {}
  }
  revokeActiveUrl()
  if (state.speaking) {
    state = { ...state, speaking: false, engine: 'idle' }
    setTtsEchoGate(false, 250)
    emit()
  } else {
    setTtsEchoGate(false, 0)
  }
}

/** Call inside any user tap gesture to unlock speaker playback on iOS WebView */
export function unlockCopilotAudio(): void {
  const el = getAudioEl()
  if (el) {
    try {
      el.src = SILENT_WAV_DATA_URI
      const p = el.play()
      if (p && typeof p.then === 'function') {
        p.then(() => {
          try { el.pause() } catch {}
          state = { ...state, unlocked: true, autoplayBlocked: false, lastError: '' }
          emit()
        }).catch(() => {})
      } else {
        state = { ...state, unlocked: true, autoplayBlocked: false, lastError: '' }
        emit()
      }
    } catch {}
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try { window.speechSynthesis.getVoices() } catch {}
  }
}

function speakWithPhoneSynth(text: string, lang: CopilotTtsLang, myToken: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve(false)
      return
    }
    try {
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      const targetBcp = LANG_BCP47[lang]
      utter.lang = targetBcp
      utter.rate = 0.96
      const voices = window.speechSynthesis.getVoices()
      const prefix = targetBcp.slice(0, 2).toLowerCase()
      const exact = voices.find((v) => v.lang.toLowerCase() === targetBcp.toLowerCase())
      const match = exact || voices.find((v) => v.lang.toLowerCase().startsWith(prefix))
      if (match) utter.voice = match

      let done = false
      const conclude = (ok: boolean) => {
        if (done) return
        done = true
        if (myToken === speakToken) {
          finishPlayback(ECHO_TAIL_MS)
        }
        resolve(ok)
      }

      utter.onend = () => conclude(true)
      utter.onerror = () => conclude(false)

      state = { ...state, speaking: true, engine: 'phone', autoplayBlocked: false, lastError: '' }
      setTtsEchoGate(true)
      emit()
      clearSafetyTimer()
      safetyTimer = setTimeout(() => conclude(true), 20_000)
      window.speechSynthesis.speak(utter)
    } catch {
      resolve(false)
    }
  })
}

export async function speakCopilotText(text: string, lang: CopilotTtsLang): Promise<boolean> {
  const clean = (text || '').trim()
  if (!clean) return false

  stopCopilotSpeech()
  const myToken = ++speakToken

  // Gate the glasses mic BEFORE audio begins so no echo leaks into the ring buffer
  setTtsEchoGate(true)
  state = { ...state, speaking: true, engine: 'server', autoplayBlocked: false, lastError: '' }
  emit()

  clearSafetyTimer()
  safetyTimer = setTimeout(() => {
    if (myToken === speakToken) finishPlayback(ECHO_TAIL_MS)
  }, 20_000)

  const { backendUrl, token } = store.getState()
  const baseUrl = (backendUrl || '').replace(/\/+$/, '')
  const usePhoneOnly = shouldUsePhoneAi() || !baseUrl

  if (!usePhoneOnly) {
    try {
      const ctl = new AbortController()
      const t = setTimeout(() => ctl.abort(), 8000)
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (token) headers['Authorization'] = `Bearer ${token}`
      const res = await fetch(`${baseUrl}/api/tts`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text: clean, lang }),
        signal: ctl.signal,
      })
      clearTimeout(t)

      if (myToken !== speakToken) return false

      if (res.ok) {
        const blob = await res.blob()
        if (myToken !== speakToken) return false
        const el = getAudioEl()
        if (el && blob.size > 44) {
          revokeActiveUrl()
          activeObjectUrl = URL.createObjectURL(blob)
          el.src = activeObjectUrl
          return await new Promise<boolean>((resolve) => {
            let done = false
            const conclude = (ok: boolean, blocked = false) => {
              if (done) return
              done = true
              if (myToken === speakToken) {
                if (blocked) {
                  clearSafetyTimer()
                  revokeActiveUrl()
                  state = {
                    ...state,
                    speaking: false,
                    engine: 'idle',
                    autoplayBlocked: true,
                    lastError: 'Tap Replay once to allow iPhone speaker audio.',
                  }
                  setTtsEchoGate(false, 0)
                  emit()
                } else {
                  finishPlayback(ECHO_TAIL_MS)
                }
              }
              resolve(ok)
            }

            el.onended = () => conclude(true)
            el.onerror = () => conclude(false)

            el.play()
              .then(() => {
                if (myToken === speakToken) {
                  state = { ...state, unlocked: true, autoplayBlocked: false, lastError: '' }
                  emit()
                }
              })
              .catch(() => {
                conclude(false, true)
              })
          })
        }
      }
    } catch {
      // Fall through to offline phone voice if not locked to server-only
    }
  }

  if (myToken !== speakToken) return false

  if (getConnMode() === 'pc') {
    state = { ...state, lastError: 'Server TTS unavailable.' }
    finishPlayback(0)
    return false
  }

  const ok = await speakWithPhoneSynth(clean, lang, myToken)
  if (!ok && myToken === speakToken) {
    state = { ...state, lastError: 'Phone speech unavailable.' }
    finishPlayback(0)
  }
  return ok
}
