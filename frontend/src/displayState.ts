export type DisplayBrightnessLevel = 1 | 2 | 3 | 4 | 5

export const DIM_FLOOR_ERROR =
  'Level 1 is locked while Clear Voice Dim Own Voice is active. Turn off Dim Own Voice or use Movie Mode.'

const subs = new Set<() => void>()
let displayOff = false
let brightnessLevel: DisplayBrightnessLevel = 5
let brightnessError = ''
let brightnessErrorUntil = 0

function syncWindowFlags(): void {
  if (typeof window === 'undefined') return
  const w = window as unknown as Record<string, unknown>
  w.__om3gaDisplayOff = displayOff
  w.__om3gaTextColor = displayOff ? 0 : brightnessLevel - 1
}

function emit(): void {
  syncWindowFlags()
  subs.forEach((fn) => fn())
}

export function subscribeDisplayState(fn: () => void): () => void {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}

export function isDisplayOff(): boolean {
  return displayOff
}

export function setDisplayOff(off: boolean): void {
  if (displayOff === off) {
    syncWindowFlags()
    return
  }
  displayOff = off
  emit()
}

export function hydrateDisplayBrightness(level: number): void {
  const clamped = Math.max(1, Math.min(5, Math.round(level))) as DisplayBrightnessLevel
  if (brightnessLevel !== clamped) {
    brightnessLevel = clamped
    emit()
  } else {
    syncWindowFlags()
  }
}

export function getDisplayBrightnessLevel(): DisplayBrightnessLevel {
  return brightnessLevel
}

export function getDisplayTextColor(): number {
  return brightnessLevel - 1
}

export function getOwnVoiceDimTextColor(_activeLevel: DisplayBrightnessLevel = brightnessLevel): number {
  // Always use Level 1 (textColor 0 = 20%) so own-voice dimming is clearly distinct at Levels 2-5
  return 0
}

export function getBrightnessError(): string {
  return Date.now() < brightnessErrorUntil ? brightnessError : ''
}

export function flashBrightnessError(msg: string = DIM_FLOOR_ERROR, durationMs = 3500): void {
  brightnessError = msg
  brightnessErrorUntil = Date.now() + durationMs
  emit()
  setTimeout(() => {
    if (Date.now() >= brightnessErrorUntil) {
      brightnessError = ''
      emit()
    }
  }, durationMs + 60)
}

export function validateBrightnessForClearVoice(
  targetLevel: DisplayBrightnessLevel,
  dimOwnVoiceEnabled: boolean
): { ok: boolean; error?: string } {
  if (targetLevel <= 1 && dimOwnVoiceEnabled) {
    flashBrightnessError(DIM_FLOOR_ERROR)
    return { ok: false, error: DIM_FLOOR_ERROR }
  }
  brightnessError = ''
  brightnessErrorUntil = 0
  return { ok: true }
}

syncWindowFlags()
