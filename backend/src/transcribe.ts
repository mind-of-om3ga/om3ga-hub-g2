import type { Request, Response } from 'express'
import { writeFile, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { isHostedMode } from './tenants.ts'

const SAMPLE_RATE = 16_000
const CHANNELS = 1
const BITS_PER_SAMPLE = 16
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite'

type ForeignLang = 'es' | 'ru' | 'zh'

const LANG_STT_PROMPTS: Record<ForeignLang, string> = {
  es: 'Transcribe this Spanish speech verbatim in Spanish. Return ONLY the spoken Spanish text with no quotes, labels, or commentary. If silent, return empty text.',
  ru: 'Transcribe this Russian speech verbatim in Russian. Return ONLY the spoken Russian text with no quotes, labels, or commentary. If silent, return empty text.',
  zh: 'Transcribe this Mandarin Chinese speech verbatim in Simplified Chinese. Return ONLY the spoken Chinese text with no quotes, labels, or commentary. If silent, return empty text.',
}

export function pcmToWav(
  pcm: Buffer,
  sampleRate = SAMPLE_RATE,
  channels = CHANNELS,
  bitsPerSample = BITS_PER_SAMPLE,
): Buffer {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8
  const blockAlign = (channels * bitsPerSample) / 8
  const dataSize = pcm.length
  const chunkSize = 36 + dataSize

  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(chunkSize, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(channels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(dataSize, 40)

  return Buffer.concat([header, pcm])
}

async function transcribeForeignWithGemini(wavBuffer: Buffer, lang: ForeignLang): Promise<string> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY not set in backend/.env')

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: LANG_STT_PROMPTS[lang] },
              {
                inlineData: {
                  mimeType: 'audio/wav',
                  data: wavBuffer.toString('base64'),
                },
              },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: 200,
          thinkingConfig: { thinkingLevel: 'minimal' },
        },
      }),
    },
  )

  if (!resp.ok) {
    const errTxt = await resp.text().catch(() => '')
    throw new Error(`Gemini STT HTTP ${resp.status}: ${errTxt.slice(0, 180)}`)
  }

  const data = (await resp.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
  }
  const parts = data.candidates?.[0]?.content?.parts ?? []
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
}

async function transcribeEnglishCloud(wavBuffer: Buffer): Promise<string> {
  const openaiKey = (process.env.OPENAI_API_KEY ?? '').trim()
  if (openaiKey) {
    const fd = new FormData()
    fd.append('file', new Blob([new Uint8Array(wavBuffer)], { type: 'audio/wav' }), 'audio.wav')
    fd.append('model', (process.env.OPENAI_STT_MODEL ?? 'whisper-1').trim() || 'whisper-1')
    fd.append('language', 'en')
    const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${openaiKey}` },
      body: fd,
    })
    if (!resp.ok) throw new Error(`OpenAI STT HTTP ${resp.status}`)
    const j = (await resp.json()) as { text?: string }
    return (j.text ?? '').trim()
  }
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim()
  if (!apiKey) throw new Error('Set OPENAI_API_KEY or GEMINI_API_KEY for hosted STT')
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
    {
      method: 'POST',
      headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [
          { text: 'Transcribe this English speech verbatim. Return ONLY spoken text with no quotes or labels. If silent, return empty text.' },
          { inlineData: { mimeType: 'audio/wav', data: wavBuffer.toString('base64') } },
        ] }],
        generationConfig: { maxOutputTokens: 200, thinkingConfig: { thinkingLevel: 'minimal' } },
      }),
    },
  )
  if (!resp.ok) throw new Error(`Gemini EN STT HTTP ${resp.status}`)
  const data = (await resp.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }
  return (data.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought && typeof p.text === 'string').map((p) => p.text).join('').trim()
}

interface DaemonReply {
  id?: string
  ready?: boolean
  error?: string
  text?: string
  speakerSim?: number | null
  voiceprintSamples?: number
  ok?: boolean
  samples?: number
  durationSec?: number
  transcript?: string
  modelLoaded?: boolean
}

interface PendingJob {
  resolve: (reply: DaemonReply) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

let daemonProc: ChildProcessWithoutNullStreams | null = null
const pendingJobs = new Map<string, PendingJob>()

function ensureWhisperDaemon(): ChildProcessWithoutNullStreams {
  if (daemonProc && !daemonProc.killed) return daemonProc

  if (isHostedMode()) throw new Error('whisper_daemon_disabled_in_hosted_mode')
  const pyBin = join(process.cwd(), '..', '.whisper-venv', 'bin', 'python')
  const daemonScript = join(process.cwd(), 'whisper_daemon.py')
  const child = spawn(pyBin, ['-u', daemonScript], {
    env: { ...process.env, CUDA_VISIBLE_DEVICES: '' },
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const rl = createInterface({ input: child.stdout })
  rl.on('line', (raw) => {
    try {
      const msg = JSON.parse(raw) as DaemonReply
      if (msg.ready) {
        console.log('[whisper-daemon] warm small.en + voiceprint ready in RAM')
        return
      }
      if (!msg.id) return
      const job = pendingJobs.get(msg.id)
      if (!job) return
      pendingJobs.delete(msg.id)
      clearTimeout(job.timer)
      if (msg.error) job.reject(new Error(msg.error))
      else job.resolve(msg)
    } catch {}
  })

  child.stderr.on('data', (chunk) => {
    const s = String(chunk).trim()
    if (s) console.warn('[whisper-daemon stderr]', s.slice(0, 200))
  })

  child.on('exit', (code) => {
    console.warn('[whisper-daemon] exited with code', code)
    if (daemonProc === child) daemonProc = null
    for (const [id, job] of pendingJobs.entries()) {
      clearTimeout(job.timer)
      job.reject(new Error('whisper daemon restarted'))
      pendingJobs.delete(id)
    }
  })

  child.on('error', (err) => {
    console.warn('[whisper-daemon] spawn error:', err.message)
    if (daemonProc === child) daemonProc = null
  })
  daemonProc = child
  return child
}

// Pre-warm immediately when server boots
if (!isHostedMode()) ensureWhisperDaemon()

function callWarmDaemon(payload: Record<string, unknown>, timeoutMs = 10_000): Promise<DaemonReply> {
  const proc = ensureWhisperDaemon()
  const id = randomUUID()
  return new Promise<DaemonReply>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingJobs.delete(id)
      reject(new Error('whisper daemon timeout'))
    }, timeoutMs)
    pendingJobs.set(id, { resolve, reject, timer })
    proc.stdin.write(JSON.stringify({ id, ...payload }) + '\n')
  })
}

export async function transcribeHandler(req: Request, res: Response): Promise<void> {
  const body = req.body
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ error: 'empty audio body' })
    return
  }

  const qLang = String(req.query.lang ?? 'en').trim().toLowerCase()
  const isFast = String(req.query.fast ?? '') === '1'
  const sttMode = String(req.query.mode ?? (isFast ? 'wake' : 'default')).trim().toLowerCase()
  const lang: 'en' | ForeignLang =
    qLang === 'es' || qLang === 'ru' || qLang === 'zh' ? qLang : 'en'
  const contentType = (req.header('content-type') ?? '').toLowerCase().split(';').shift()!.trim()
  let wavBuffer: Buffer
  if (contentType === 'audio/wav' || contentType === 'audio/wave' || contentType === 'audio/x-wav') {
    wavBuffer = body
  } else if (contentType === 'audio/pcm' || contentType === 'application/octet-stream' || contentType === '') {
    wavBuffer = pcmToWav(body)
  } else {
    res.status(400).json({ error: `unsupported content-type: ${contentType}` })
    return
  }

  if (lang !== 'en') {
    try {
      const text = await transcribeForeignWithGemini(wavBuffer, lang)
      if (!isHostedMode()) console.log(`[transcribe:${lang}] ok:`, text)
      res.json({ text })
      return
    } catch (err) {
      console.error(`[transcribe:${lang}] gemini error:`, err)
      res.status(502).json({ error: 'transcription_failed' })
      return
    }
  }

  if (isHostedMode()) {
    try {
      const text = await transcribeEnglishCloud(wavBuffer)
      res.json({ text, speakerSim: null, voiceprintSamples: 0 })
    } catch (err) {
      console.error('[transcribe:en:hosted] error:', err)
      res.status(502).json({ error: 'transcription_failed' })
    }
    return
  }

  const tmpWav = join(tmpdir(), `g2-${randomUUID()}.wav`)
  try {
    await writeFile(tmpWav, wavBuffer)
    const reply = await callWarmDaemon({ action: 'transcribe', wav: tmpWav, beam: isFast ? 1 : 2, mode: sttMode })
    const text = (reply.text ?? '').trim()
    const speakerSim = typeof reply.speakerSim === 'number' ? reply.speakerSim : null
    const voiceprintSamples = typeof reply.voiceprintSamples === 'number' ? reply.voiceprintSamples : 0
    if (text || !isFast) {
      const simTag = speakerSim !== null ? ` [sim=${speakerSim.toFixed(3)}]` : ''
      console.log(`[transcribe:en${isFast ? ':wake' : ''}]${simTag} ok:`, text)
    }
    res.json({ text, speakerSim, voiceprintSamples })
  } catch (err) {
    console.error('[transcribe:en] error:', err)
    res.status(502).json({ error: 'transcription_failed' })
  } finally {
    void unlink(tmpWav).catch(() => {})
  }
}

export async function voiceprintEnrollHandler(req: Request, res: Response): Promise<void> {
  if (isHostedMode()) { res.status(501).json({ error: 'voiceprint_disabled_in_hosted_mode' }); return }
  const body = req.body
  if (!Buffer.isBuffer(body) || body.length === 0) {
    res.status(400).json({ error: 'empty audio body' })
    return
  }
  const reset = String(req.query.reset ?? '') === '1'
  const contentType = (req.header('content-type') ?? '').toLowerCase().split(';').shift()!.trim()
  const wavBuffer =
    contentType === 'audio/wav' || contentType === 'audio/wave' || contentType === 'audio/x-wav'
      ? body
      : pcmToWav(body)

  const tmpWav = join(tmpdir(), `g2-vp-${randomUUID()}.wav`)
  try {
    await writeFile(tmpWav, wavBuffer)
    const reply = await callWarmDaemon({ action: 'enroll', wav: tmpWav, reset }, 15_000)
    console.log(`[voiceprint] enrolled sample #${reply.samples ?? 0} (${reply.durationSec ?? 0}s):`, reply.transcript ?? '')
    res.json({
      ok: true,
      samples: reply.samples ?? 0,
      durationSec: reply.durationSec ?? 0,
      transcript: reply.transcript ?? '',
    })
  } catch (err) {
    console.error('[voiceprint] enroll error:', err)
    res.status(422).json({ error: (err as Error).message || 'enroll_failed' })
  } finally {
    void unlink(tmpWav).catch(() => {})
  }
}

export async function voiceprintStatusHandler(_req: Request, res: Response): Promise<void> {
  if (isHostedMode()) { res.json({ enrolled: false, samples: 0, hosted: true }); return }
  try {
    const reply = await callWarmDaemon({ action: 'voiceprint_status' }, 5_000)
    res.json({
      ok: true,
      modelLoaded: Boolean(reply.modelLoaded),
      samples: reply.samples ?? 0,
    })
  } catch (err) {
    res.status(502).json({ error: (err as Error).message || 'status_failed' })
  }
}

export async function voiceprintClearHandler(_req: Request, res: Response): Promise<void> {
  if (isHostedMode()) { res.status(501).json({ error: 'voiceprint_disabled_in_hosted_mode' }); return }
  try {
    const reply = await callWarmDaemon({ action: 'voiceprint_clear' }, 5_000)
    res.json({ ok: true, samples: reply.samples ?? 0 })
  } catch (err) {
    res.status(502).json({ error: (err as Error).message || 'clear_failed' })
  }
}
