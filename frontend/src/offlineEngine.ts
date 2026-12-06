import type { SpanishResult } from './hubExtrasClient'

export type ConnMode = 'auto' | 'phone' | 'pc'
export type ModelState = 'uncached' | 'downloading' | 'ready' | 'error'

const IDB_NAME = 'om3ga_phone_ai_idb_v1'
const IDB_STORE = 'blobs'
const WASM_BASE =
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/'

let connMode: ConnMode = 'auto'
let pcReachable = true
let modelState: ModelState = 'uncached'
let progressPct = 0
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeOffline(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

export function getConnMode(): ConnMode {
  return connMode
}

export function isPcOnline(): boolean {
  return pcReachable
}

export function shouldUsePhoneAi(): boolean {
  if (connMode === 'phone') return true
  if (connMode === 'pc') return false
  return !pcReachable
}

export function markPcReachable(ok: boolean): void {
  if (pcReachable !== ok) {
    pcReachable = ok
    emit()
  }
}

export function setConnMode(mode: ConnMode): ConnMode {
  if (connMode !== mode) {
    connMode = mode
    emit()
  }
  return connMode
}

export function cycleConnMode(): ConnMode {
  connMode =
    connMode === 'auto'
      ? 'phone'
      : connMode === 'phone'
        ? 'pc'
        : 'auto'
  emit()
  return connMode
}

export function getConnModeLabel(): string {
  const dl =
    modelState === 'downloading'
      ? ' · AI ' + String(progressPct) + '%'
      : ''
  if (connMode === 'phone') return 'Phone Only' + dl
  if (connMode === 'pc') return 'Server Only' + dl
  return (pcReachable ? 'Online' : 'Offline') + dl
}

export function getDetailedOverrideLabel(): string {
  if (connMode === 'phone') return 'Phone Only (Local AI)'
  if (connMode === 'pc') return 'Server Only (No Local AI)'
  return pcReachable ? 'Auto (Online)' : 'Auto (Offline / Phone AI)'
}

export function getOfflineModelState(): ModelState {
  return modelState
}

export function getOfflineModelLabel(): string {
  if (modelState === 'downloading') {
    return 'AUTO-CACHING AI (' + String(progressPct) + '%)'
  }
  return modelState === 'ready' ? 'PHONE AI READY' : 'AUTO-CACHE PENDING'
}

interface StoredEntry {
  body: ArrayBuffer
  status: number
  contentType: string
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function cleanCacheKey(raw: string): string {
  return raw.split('#')[0]!
}

async function idbGet(key: string): Promise<StoredEntry | undefined> {
  try {
    const db = await openDb()
    const k = cleanCacheKey(key)
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).get(k)
      req.onsuccess = () => resolve(req.result as StoredEntry | undefined)
      req.onerror = () => resolve(undefined)
    })
  } catch {
    return undefined
  }
}

async function idbSet(key: string, val: StoredEntry): Promise<void> {
  try {
    const db = await openDb()
    const k = cleanCacheKey(key)
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readwrite')
      tx.objectStore(IDB_STORE).put(val, k)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
  } catch {}
}

async function idbCount(): Promise<number> {
  try {
    const db = await openDb()
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, 'readonly')
      const req = tx.objectStore(IDB_STORE).count()
      req.onsuccess = () => resolve(Number(req.result || 0))
      req.onerror = () => resolve(0)
    })
  } catch {
    return 0
  }
}

function keyOf(input: RequestInfo | URL | string): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function isAiAssetUrl(url: string): boolean {
  return (
    url.includes('huggingface.co/') ||
    url.includes('hf.co/') ||
    url.includes('cdn.jsdelivr.net/npm/@huggingface/transformers')
  )
}

const nativeFetch = globalThis.fetch.bind(globalThis)
let fetchPatched = false

// transformers.js (and its 21.6MB ort wasm) is loaded ONLY on demand so app boot
// never parses or fetches it; env config is applied inside the loader before any
// pipeline is constructed.
let transformersReady: Promise<typeof import('@huggingface/transformers')> | null = null

function loadTransformers(): Promise<typeof import('@huggingface/transformers')> {
  if (!transformersReady) {
    ensureFetchPatched()
    transformersReady = import('@huggingface/transformers').then((mod) => {
      configureOfflineEnv(mod.env)
      return mod
    })
  }
  return transformersReady
}

function ensureFetchPatched(): void {
  if (fetchPatched) return
  fetchPatched = true

  try {
    void navigator.storage?.persist?.()
  } catch {}

  globalThis.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const url = keyOf(input)
    if (!isAiAssetUrl(url)) return nativeFetch(input, init)

    const hit =
      (await idbGet(url)) ?? (await idbGet(url.split('?')[0]!))
    if (hit) {
      return new Response(hit.body.slice(0), {
        status: hit.status || 200,
        headers: { 'Content-Type': hit.contentType },
      })
    }

    const res = await nativeFetch(input, init)
    if (res.ok && (init?.method ?? 'GET').toUpperCase() === 'GET') {
      const clone = res.clone()
      const buf = await clone.arrayBuffer()
      const ct =
        res.headers.get('Content-Type') || 'application/octet-stream'
      await idbSet(url, { body: buf, status: res.status, contentType: ct })
      const baseNoQuery = url.split('?')[0]!
      if (baseNoQuery !== url) {
        await idbSet(baseNoQuery, {
          body: buf,
          status: res.status,
          contentType: ct,
        })
      }
    }
    return res
  }

  installCustomCache()
}

const customCache = {
    async match(request: Request | string): Promise<Response | undefined> {
      const url = keyOf(request)
      const hit =
        (await idbGet(url)) ?? (await idbGet(url.split('?')[0]!))
      if (!hit) return undefined
      return new Response(hit.body.slice(0), {
        status: hit.status || 200,
        headers: { 'Content-Type': hit.contentType },
      })
    },
    async put(request: Request | string, response: Response): Promise<void> {
      if (!response.ok) return
      const url = keyOf(request)
      const buf = await response.clone().arrayBuffer()
      const ct =
        response.headers.get('Content-Type') || 'application/octet-stream'
      await idbSet(url, { body: buf, status: response.status, contentType: ct })
    },
}

function installCustomCache(): void {
  // cache object is module-level above; nothing to do beyond fetch patching
}

type TransformersEnv = (typeof import('@huggingface/transformers'))['env']

function configureOfflineEnv(env: TransformersEnv): void {
  env.allowLocalModels = false
  env.useBrowserCache = false
  env.useCustomCache = true
  ;(env as unknown as { customCache: unknown }).customCache = customCache
  if (env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.numThreads = 1
    env.backends.onnx.wasm.wasmPaths = WASM_BASE
  }
}

let asrPipe: unknown = null
let enToEsPipe: unknown = null
let esToEnPipe: unknown = null
let preloadRunning: Promise<boolean> | null = null

async function getAsr(onProg?: (p: number) => void): Promise<any> {
  const { pipeline } = await loadTransformers()
  if (!asrPipe) {
    asrPipe = await pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-tiny',
      {
        dtype: 'q8',
        progress_callback: (info: Record<string, unknown>) => {
          if (typeof info.progress === 'number' && onProg) {
            onProg(info.progress)
          }
        },
      }
    )
  }
  return asrPipe
}

async function getEnEs(onProg?: (p: number) => void): Promise<any> {
  const { pipeline } = await loadTransformers()
  if (!enToEsPipe) {
    enToEsPipe = await pipeline('translation', 'Xenova/opus-mt-en-es', {
      dtype: 'q8',
      progress_callback: (info: Record<string, unknown>) => {
        if (typeof info.progress === 'number' && onProg) {
          onProg(info.progress)
        }
      },
    })
  }
  return enToEsPipe
}

async function getEsEn(onProg?: (p: number) => void): Promise<any> {
  const { pipeline } = await loadTransformers()
  if (!esToEnPipe) {
    esToEnPipe = await pipeline('translation', 'Xenova/opus-mt-es-en', {
      dtype: 'q8',
      progress_callback: (info: Record<string, unknown>) => {
        if (typeof info.progress === 'number' && onProg) {
          onProg(info.progress)
        }
      },
    })
  }
  return esToEnPipe
}

export async function preloadOfflineModels(): Promise<boolean> {
  if (modelState === 'ready' && asrPipe && enToEsPipe && esToEnPipe) {
    return true
  }
  if (preloadRunning) return preloadRunning
  preloadRunning = (async () => {
    try {
      ensureFetchPatched()
      const existingCount = await idbCount()
      const silentWarm = existingCount >= 12
      if (!silentWarm) {
        modelState = 'downloading'
        progressPct = 4
        emit()
      }

      const wasmFiles = [
        'ort-wasm-simd-threaded.jsep.mjs',
        'ort-wasm-simd-threaded.jsep.wasm',
        'ort-wasm-simd-threaded.mjs',
        'ort-wasm-simd-threaded.wasm',
      ]
      for (const f of wasmFiles) {
        try { await globalThis.fetch(WASM_BASE + f) } catch {}
      }
      if (!silentWarm) {
        progressPct = 15
        emit()
      }

      await getAsr((p) => {
        if (!silentWarm) {
          progressPct = Math.max(progressPct, 15 + Math.round(p * 0.35))
          emit()
        }
      })
      if (!silentWarm) {
        progressPct = 52
        emit()
      }

      await getEnEs((p) => {
        if (!silentWarm) {
          progressPct = Math.max(progressPct, 52 + Math.round(p * 0.24))
          emit()
        }
      })
      if (!silentWarm) {
        progressPct = 76
        emit()
      }

      await getEsEn((p) => {
        if (!silentWarm) {
          progressPct = Math.max(progressPct, 76 + Math.round(p * 0.23))
          emit()
        }
      })

      progressPct = 100
      modelState = 'ready'
      emit()
      return true
    } catch (err) {
      console.warn('[offline] auto-cache deferred:', err)
      modelState = 'error'
      emit()
      return false
    } finally {
      preloadRunning = null
    }
  })()
  return preloadRunning
}

export function startOfflineAutoEngine(
  getBackendUrl: () => string | null
): () => void {
  ensureFetchPatched()
  const startedAt = Date.now()
  let stopped = false

  let failStreak = 0
  let probeInFlight = false

  async function probePc(): Promise<void> {
    if (stopped || probeInFlight) return
    const raw = getBackendUrl()
    if (!raw) {
      failStreak += 1
      if (failStreak >= 3) markPcReachable(false)
      return
    }
    probeInFlight = true
    const base = raw.replace(/\/+$/, '')
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), 4500)
    try {
      const res = await nativeFetch(base + '/api/health', {
        method: 'GET',
        cache: 'no-store',
        signal: ctl.signal,
      })
      if (res.ok) {
        failStreak = 0
        markPcReachable(true)
      } else {
        failStreak += 1
        if (failStreak >= 3) markPcReachable(false)
      }
    } catch {
      failStreak += 1
      if (failStreak >= 3) markPcReachable(false)
    } finally {
      clearTimeout(t)
      probeInFlight = false
    }
  }

  async function maybeAutoCache(): Promise<void> {
    if (stopped) return
    // Keep boot light on iOS WKWebView: never warm models in the first 20s.
    if (Date.now() - startedAt < 20_000) return
    if (modelState === 'ready' && asrPipe && enToEsPipe && esToEnPipe) return
    const cachedBlobs = await idbCount()
    if (cachedBlobs >= 12 || pcReachable || navigator.onLine) {
      await preloadOfflineModels()
    }
  }

  void probePc()

  const probeIv = setInterval(() => {
    void probePc()
  }, 4000)

  const cacheIv = setInterval(() => {
    void maybeAutoCache()
  }, 15000)

  const onNetChange = () => {
    void probePc().then(() => maybeAutoCache())
  }
  window.addEventListener('online', onNetChange)
  window.addEventListener('offline', onNetChange)

  return () => {
    stopped = true
    clearInterval(probeIv)
    clearInterval(cacheIv)
    window.removeEventListener('online', onNetChange)
    window.removeEventListener('offline', onNetChange)
  }
}

function pcm16ToFloat32(pcm: Uint8Array): Float32Array {
  const sampleCount = Math.floor(pcm.byteLength / 2)
  const out = new Float32Array(sampleCount)
  const view = new DataView(pcm.buffer, pcm.byteOffset, sampleCount * 2)
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768
  }
  return out
}

function collapseRepetitions(text: string): string {
  return text
    .replace(/\b(\w+(?:\s+\w+){1,6})(?:[,\s]+\1){2,}/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export async function transcribeOffline(
  pcm: Uint8Array,
  lang: 'en' | 'es' | 'ru' | 'zh'
): Promise<string> {
  const transcriber = await getAsr()
  const audio = pcm16ToFloat32(pcm)
  const res = await transcriber(audio, {
    language: lang === 'es' ? 'spanish' : lang === 'ru' ? 'russian' : lang === 'zh' ? 'chinese' : 'english',
    task: 'transcribe',
    no_repeat_ngram_size: 3,
    repetition_penalty: 1.2,
    temperature: 0,
    chunk_length_s: 20,
    stride_length_s: 4,
  })
  const raw = typeof res?.text === 'string' ? res.text.trim() : ''
  const txt = collapseRepetitions(raw)
  if (modelState !== 'ready') {
    modelState = 'ready'
    emit()
  }
  return txt
}

export function buildSpanishPhonetics(phrase: string): string {
  const clean = phrase
    .toLowerCase()
    .replace(/[¿¡.,!?;:"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean) return ''

  const outWords: string[] = []
  for (const rawWord of clean.split(' ')) {
    if (!rawWord) continue
    let w = rawWord
      .replace(/ch/g, 'CH')
      .replace(/ll/g, 'y')
      .replace(/ñ/g, 'ny')
      .replace(/qu([eiéí])/g, 'k$1')
      .replace(/gue/g, 'geh')
      .replace(/gui/g, 'gee')
      .replace(/güe/g, 'gweh')
      .replace(/güi/g, 'gwee')
      .replace(/c([eiéí])/g, 's$1')
      .replace(/c/g, 'k')
      .replace(/g([eiéí])/g, 'h$1')
      .replace(/j/g, 'h')
      .replace(/z/g, 's')
      .replace(/v/g, 'b')
      .replace(/^h/g, '')
      .replace(/([^C])h/g, '$1')
      .replace(/CH/g, 'ch')

    const hasAccent = /[áéíóú]/.test(w)
    w = w
      .replace(/á/g, 'AH')
      .replace(/é/g, 'EH')
      .replace(/í/g, 'EE')
      .replace(/ó/g, 'OH')
      .replace(/ú/g, 'OO')
      .replace(/a/g, 'ah')
      .replace(/e/g, 'eh')
      .replace(/i/g, 'ee')
      .replace(/o/g, 'oh')
      .replace(/u/g, 'oo')

    if (!hasAccent && rawWord.length > 3) {
      w = w.toUpperCase()
    }
    outWords.push(w)
  }
  return outWords.join(' · ')
}

function stripSayPrefix(text: string): string {
  return text
    .trim()
    .replace(
      /^(how do i say|how to say|translate to spanish|in spanish)\s+/i,
      ''
    )
    .trim()
}

export async function translateSpanishOffline(
  mode: 'them' | 'say',
  text: string,
  lang: 'es' | 'ru' | 'zh' = 'es',
): Promise<SpanishResult> {
  if (lang !== 'es') {
    const label = lang === 'ru' ? 'Russian' : 'Mandarin'
    return {
      lang,
      mode,
      heard: text,
      english: `${label} requires Online bridge (:8787) — local Phone AI currently caches Spanish only.`,
      replies: [],
      spanishPhrase: `Connect :8787 bridge for live ${label}`,
      pronunciation: '',
      ts: Date.now(),
    }
  }
  if (mode === 'say') {
    const cleanEn = stripSayPrefix(text) || text.trim()
    const tr = await getEnEs()
    const out = await tr(cleanEn)
    const first = Array.isArray(out) ? out[0] : out
    const es = String(first?.translation_text ?? '').trim() || cleanEn
    return {
      mode: 'say',
      heard: text,
      english: cleanEn,
      replies: [],
      spanishPhrase: es,
      pronunciation: buildSpanishPhonetics(es),
      ts: Date.now(),
    }
  } else {
    const tr = await getEsEn()
    const out = await tr(text.trim())
    const first = Array.isArray(out) ? out[0] : out
    const en = String(first?.translation_text ?? '').trim() || text
    const isQ =
      text.includes('?') || /^(qué|cómo|dónde|cuándo|quieres)/i.test(text)
    const replies = isQ
      ? [
          '¡Sí, claro! (Yes, of course!)',
          'Ahorita no, gracias (Not right now, thanks)',
        ]
      : [
          '¡Perfecto, gracias! (Perfect, thanks!)',
          '¿Me puedes repetir? (Can you repeat that?)',
        ]
    return {
      mode: 'them',
      heard: text,
      english: en,
      replies,
      spanishPhrase: '',
      pronunciation: '',
      ts: Date.now(),
    }
  }
}
