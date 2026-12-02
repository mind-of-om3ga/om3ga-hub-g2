import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Request, Response } from 'express'

export type TtsLang = 'es' | 'ru' | 'zh' | 'en'

const PIPER_BIN = process.env.PIPER_BIN || join(homedir(), '.local/bin/piper')
const VOICE_DIR = process.env.PIPER_VOICE_DIR || join(homedir(), '.local/share/piper-voices')

const VOICE_FILES: Record<TtsLang, string> = {
  es: 'es_MX-ald-medium.onnx',
  ru: 'ru_RU-irina-medium.onnx',
  zh: 'zh_CN-huayan-medium.onnx',
  en: 'en_US-lessac-medium.onnx',
}

function parseTtsLang(raw: unknown): TtsLang {
  const v = String(raw ?? 'es').trim().toLowerCase()
  if (v === 'ru' || v === 'zh' || v === 'en') return v
  return 'es'
}

function resolveModelPath(lang: TtsLang): string | null {
  const candidate = join(VOICE_DIR, VOICE_FILES[lang])
  return existsSync(candidate) ? candidate : null
}

function synthesizePiperCpu(text: string, modelPath: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const outPath = join(tmpdir(), `om3ga-tts-${Date.now()}-${randomBytes(4).toString('hex')}.wav`)
    const env = { ...process.env, CUDA_VISIBLE_DEVICES: '' }
    const child = spawn(PIPER_BIN, ['--model', modelPath, '--output_file', outPath], {
      env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true
        try { child.kill('SIGKILL') } catch {}
        try { if (existsSync(outPath)) unlinkSync(outPath) } catch {}
        reject(new Error('piper timeout'))
      }
    }, 12_000)

    child.stderr.on('data', (chunk) => {
      stderr += String(chunk)
    })

    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { if (existsSync(outPath)) unlinkSync(outPath) } catch {}
      reject(err)
    })

    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        if (code !== 0 || !existsSync(outPath)) {
          reject(new Error(`piper exited ${code}: ${stderr.slice(0, 200)}`))
          return
        }
        const wav = readFileSync(outPath)
        resolve(wav)
      } catch (err) {
        reject(err)
      } finally {
        try { if (existsSync(outPath)) unlinkSync(outPath) } catch {}
      }
    })

    child.stdin.write(text.replace(/\s+/g, ' ').trim() + '\n')
    child.stdin.end()
  })
}

export function ttsStatusHandler(_req: Request, res: Response): void {
  const piperInstalled = existsSync(PIPER_BIN)
  const voices = {
    es: Boolean(resolveModelPath('es')),
    ru: Boolean(resolveModelPath('ru')),
    zh: Boolean(resolveModelPath('zh')),
    en: Boolean(resolveModelPath('en')),
  }
  res.json({ ok: piperInstalled, engine: 'piper-cpu', voices })
}

export async function ttsHandler(req: Request, res: Response): Promise<void> {
  const lang = parseTtsLang(req.body?.lang)
  const text = String(req.body?.text ?? '').trim().slice(0, 500)
  if (!text) {
    res.status(400).json({ error: 'text required' })
    return
  }
  if (!existsSync(PIPER_BIN)) {
    res.status(503).json({ error: 'piper_not_installed' })
    return
  }
  const modelPath = resolveModelPath(lang)
  if (!modelPath) {
    res.status(503).json({ error: `voice_model_missing_${lang}` })
    return
  }
  try {
    const wav = await synthesizePiperCpu(text, modelPath)
    res.setHeader('Content-Type', 'audio/wav')
    res.setHeader('Cache-Control', 'no-store')
    res.send(wav)
  } catch (err) {
    console.error('[tts] synthesis failed:', err)
    res.status(500).json({ error: 'tts_failed' })
  }
}
