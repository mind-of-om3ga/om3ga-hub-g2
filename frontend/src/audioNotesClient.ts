import { startCapture, stopCapture, setDictationAudioTap, type MicCaptureSource } from './audio'
import { setVoiceWakePaused } from './voiceWakeClient'

export const PRIVATE_AUDIO_NOTES_ENABLED = false

export interface PrivateAudioNote {
  id: string
  title: string
  source: MicCaptureSource
  engine: 'sdk' | 'webview'
  createdAt: number
  durationMs: number
  sampleRate: number
  sizeBytes: number
  wavBlob: Blob
}

const DB_NAME = 'om3ga_private_audio_notes_db'
const STORE_NAME = 'clips'
const DB_VERSION = 1
const TARGET_SR = 16000

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Failed to open audio notes DB'))
  })
}

export async function listPrivateAudioNotes(): Promise<PrivateAudioNote[]> {
  if (typeof indexedDB === 'undefined') return []
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()
    req.onsuccess = () => {
      const items = (req.result as PrivateAudioNote[] | undefined) ?? []
      items.sort((a, b) => b.createdAt - a.createdAt)
      resolve(items)
    }
    req.onerror = () => reject(req.error ?? new Error('Failed to read audio notes'))
  })
}

export async function savePrivateAudioNote(note: PrivateAudioNote): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(note)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save audio note'))
  })
}

export async function deletePrivateAudioNote(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete audio note'))
  })
}

export function encodePcm16ToWav(pcm: Uint8Array, sampleRate = TARGET_SR): Blob {
  const byteLen = pcm.byteLength - (pcm.byteLength % 2)
  const buf = new ArrayBuffer(44 + byteLen)
  const view = new DataView(buf)
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + byteLen, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true)  // PCM linear
  view.setUint16(22, 1, true)  // Mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, byteLen, true)
  new Uint8Array(buf, 44).set(pcm.subarray(0, byteLen))
  return new Blob([buf], { type: 'audio/wav' })
}

function downsampleToInt16(input: Float32Array, inRate: number, outRate: number): Uint8Array {
  if (inRate === outRate) {
    const out = new Int16Array(input.length)
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]!))
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
    }
    return new Uint8Array(out.buffer)
  }
  const ratio = inRate / outRate
  const newLen = Math.max(1, Math.floor(input.length / ratio))
  const out = new Int16Array(newLen)
  for (let i = 0; i < newLen; i++) {
    const start = Math.floor(i * ratio)
    const end = Math.min(input.length, Math.floor((i + 1) * ratio))
    let sum = 0
    let count = 0
    for (let j = start; j < end; j++) {
      sum += input[j]!
      count++
    }
    const s = Math.max(-1, Math.min(1, count > 0 ? sum / count : 0))
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  return new Uint8Array(out.buffer)
}

interface ActiveRecorder {
  source: MicCaptureSource
  engine: 'sdk' | 'webview' | 'tee'
  startedAt: number
  pausedWake: boolean
  teeChunks?: Uint8Array[]
  stopWeb?: () => Promise<Uint8Array | null>
}

let activeRec: ActiveRecorder | null = null
let recBlinkOn = true
let recBlinkTimer: ReturnType<typeof setInterval> | null = null
let clipsVersion = 0
let activeLevelCb: ((rms: number) => void) | null = null
const recListeners = new Set<() => void>()

function emitAudioNotes(): void {
  for (const fn of recListeners) {
    try { fn() } catch {}
  }
}

export function subscribeAudioNotes(fn: () => void): () => void {
  recListeners.add(fn)
  return () => { recListeners.delete(fn) }
}

export function getAudioNotesClipsVersion(): number {
  return clipsVersion
}

export function setAudioNoteLevelListener(cb: ((rms: number) => void) | null): void {
  activeLevelCb = cb
}

function startRecBlinkLoop(): void {
  stopRecBlinkLoop()
  recBlinkOn = true
  recBlinkTimer = setInterval(() => {
    if (!activeRec) {
      stopRecBlinkLoop()
      return
    }
    recBlinkOn = !recBlinkOn
    emitAudioNotes()
  }, 650)
}

function stopRecBlinkLoop(): void {
  if (recBlinkTimer) {
    clearInterval(recBlinkTimer)
    recBlinkTimer = null
  }
  recBlinkOn = true
}

export function getPrivateAudioRecState(): {
  recording: boolean
  source: MicCaptureSource | null
  startedAt: number
  elapsedMs: number
  blinkOn: boolean
} {
  if (!activeRec) {
    return { recording: false, source: null, startedAt: 0, elapsedMs: 0, blinkOn: false }
  }
  return {
    recording: true,
    source: activeRec.source,
    startedAt: activeRec.startedAt,
    elapsedMs: Math.max(0, Date.now() - activeRec.startedAt),
    blinkOn: recBlinkOn,
  }
}

export function getDictationHudBadge(): string {
  if (!activeRec) return ''
  const dur = formatAudioDuration(Date.now() - activeRec.startedAt)
  return recBlinkOn ? `● REC ${dur}` : `○ REC ${dur}`
}

async function startWebFallbackCapture(onLevel?: (rms: number) => void): Promise<() => Promise<Uint8Array | null>> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Phone microphone unavailable in this WebView')
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  const ctx = new AudioCtx()
  const src = ctx.createMediaStreamSource(stream)
  const proc = ctx.createScriptProcessor(4096, 1, 1)
  const pcmChunks: Uint8Array[] = []

  proc.onaudioprocess = (ev) => {
    const ch = ev.inputBuffer.getChannelData(0)
    if (onLevel) {
      let sq = 0
      for (let i = 0; i < ch.length; i++) sq += ch[i]! * ch[i]!
      onLevel(Math.sqrt(sq / ch.length))
    }
    pcmChunks.push(downsampleToInt16(ch, ctx.sampleRate, TARGET_SR))
  }
  src.connect(proc)
  proc.connect(ctx.destination)

  return async () => {
    try { proc.disconnect() } catch {}
    try { src.disconnect() } catch {}
    stream.getTracks().forEach((t) => t.stop())
    try { await ctx.close() } catch {}
    if (pcmChunks.length === 0) return null
    const total = pcmChunks.reduce((s, c) => s + c.byteLength, 0)
    const out = new Uint8Array(total)
    let off = 0
    for (const c of pcmChunks) {
      out.set(c, off)
      off += c.byteLength
    }
    return out
  }
}

export function isPrivateAudioNoteRecording(): boolean {
  return activeRec !== null
}

function calcPcmRms(u8: Uint8Array): number {
  const n = Math.floor(u8.byteLength / 2)
  if (n <= 0) return 0
  const dv = new DataView(u8.buffer, u8.byteOffset, n * 2)
  let sq = 0
  for (let i = 0; i < n; i++) {
    const v = dv.getInt16(i * 2, true) / 32768
    sq += v * v
  }
  return Math.sqrt(sq / n)
}

export async function startPrivateAudioNoteRecording(
  source: MicCaptureSource,
  onLevel?: (rms: number) => void
): Promise<{ engine: 'sdk' | 'webview' }> {
  if (!PRIVATE_AUDIO_NOTES_ENABLED) throw new Error('Private audio notes are disabled in public builds')
  if (activeRec) throw new Error('Already recording')
  const emitLevel = (rms: number) => {
    try { onLevel?.(rms) } catch {}
    try { activeLevelCb?.(rms) } catch {}
  }

  // G2 Glasses Mic: use parallel PCM tee so "Hey Omega" voice wake & other apps stay 100% usable
  if (source === 'glasses') {
    const teeChunks: Uint8Array[] = []
    const ok = await setDictationAudioTap((u8) => {
      teeChunks.push(new Uint8Array(u8))
      emitLevel(calcPcmRms(u8))
    })
    if (!ok) {
      await setDictationAudioTap(null)
      throw new Error('Failed to open glasses microphone for dictation')
    }
    activeRec = { source: 'glasses', engine: 'tee', startedAt: Date.now(), pausedWake: false, teeChunks }
    startRecBlinkLoop()
    emitAudioNotes()
    return { engine: 'sdk' }
  }

  try {
    const stopWeb = await startWebFallbackCapture(emitLevel)
    activeRec = { source: 'phone', engine: 'webview', startedAt: Date.now(), pausedWake: false, stopWeb }
    startRecBlinkLoop()
    emitAudioNotes()
    return { engine: 'webview' }
  } catch (webErr) {
    // Fallback to SDK phone capture if WebView mic is unavailable
    setVoiceWakePaused(true)
    try {
      await startCapture({ source: 'phone', onLevel: emitLevel })
      activeRec = { source: 'phone', engine: 'sdk', startedAt: Date.now(), pausedWake: true }
      startRecBlinkLoop()
      emitAudioNotes()
      return { engine: 'sdk' }
    } catch {
      setVoiceWakePaused(false)
      throw webErr
    }
  }
}

export async function stopPrivateAudioNoteRecording(customTitle?: string): Promise<PrivateAudioNote | null> {
  const rec = activeRec
  if (!rec) return null
  activeRec = null
  stopRecBlinkLoop()
  let pcm: Uint8Array | null = null
  try {
    if (rec.engine === 'tee') {
      await setDictationAudioTap(null)
      const list = rec.teeChunks ?? []
      if (list.length > 0) {
        const total = list.reduce((sum, c) => sum + c.byteLength, 0)
        const out = new Uint8Array(total)
        let off = 0
        for (const c of list) {
          out.set(c, off)
          off += c.byteLength
        }
        pcm = out
      }
    } else if (rec.engine === 'webview' && rec.stopWeb) {
      pcm = await rec.stopWeb()
    } else {
      pcm = await stopCapture()
    }
  } finally {
    if (rec.pausedWake) setVoiceWakePaused(false)
    emitAudioNotes()
  }
  if (!pcm || pcm.byteLength < 640) return null
  const wavBlob = encodePcm16ToWav(pcm, TARGET_SR)
  const durationMs = Math.max(
    Math.round((pcm.byteLength / 2 / TARGET_SR) * 1000),
    Math.min(Date.now() - rec.startedAt, 600_000)
  )
  const now = Date.now()
  const timeTag = new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const note: PrivateAudioNote = {
    id: `aud_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title: (customTitle || '').trim() || `Audio Note · ${timeTag}`,
    source: rec.source,
    engine: rec.engine === 'tee' ? 'sdk' : rec.engine,
    createdAt: now,
    durationMs,
    sampleRate: TARGET_SR,
    sizeBytes: wavBlob.size,
    wavBlob,
  }
  await savePrivateAudioNote(note)
  clipsVersion++
  emitAudioNotes()
  return note
}

export function formatAudioDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000))
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export async function sharePrivateAudioNote(note: PrivateAudioNote): Promise<void> {
  const safeName = note.title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'audio_note'
  const filename = `${safeName}_${note.source}.wav`
  try {
    const file = new File([note.wavBlob], filename, { type: 'audio/wav' })
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: note.title })
      return
    }
  } catch {}
  const url = URL.createObjectURL(note.wavBlob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
