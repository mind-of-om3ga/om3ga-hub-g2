import { appendFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Request, Response } from 'express'

export type CopilotLang = 'es' | 'ru' | 'zh'

export interface SpanishResult {
  lang: CopilotLang
  mode: 'them' | 'say'
  heard: string
  english: string
  replies: string[]
  spanishPhrase: string
  pronunciation: string
  ts: number
}

let latestResult: SpanishResult | null = null
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite'

export function getLatestSpanish(): SpanishResult | null {
  return latestResult
}

function parseLang(raw: unknown): CopilotLang {
  const v = String(raw ?? 'es').trim().toLowerCase()
  if (v === 'ru' || v === 'zh') return v
  return 'es'
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const stripped = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim()
  const first = stripped.indexOf('{')
  const last = stripped.lastIndexOf('}')
  if (first >= 0 && last > first) {
    return JSON.parse(stripped.slice(first, last + 1)) as Record<string, unknown>
  }
  return JSON.parse(stripped) as Record<string, unknown>
}

async function callGeminiJson(systemPrompt: string, userText: string, model?: string): Promise<Record<string, unknown>> {
  const useModel = model ?? GEMINI_MODEL
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY missing in backend/.env')

  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${useModel}:generateContent`,
    {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userText }],
          },
        ],
        generationConfig: {
          maxOutputTokens: 450,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: 'minimal' },
        },
      }),
    },
  )

  if (!resp.ok) {
    const errTxt = await resp.text().catch(() => '')
    throw new Error(`Gemini HTTP ${resp.status}: ${errTxt.slice(0, 180)}`)
  }

  const data = (await resp.json()) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[]
  }
  const parts = data.candidates?.[0]?.content?.parts ?? []
  const raw = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
  return extractJsonObject(raw || '{}')
}

function buildThemPrompt(lang: CopilotLang): string {
  if (lang === 'ru') {
    return 'You are a concise real-time Russian HUD co-pilot on smart glasses. Given Russian speech heard from someone else, return JSON with exact keys: "english" (natural concise English translation), "reply1" (short natural Russian response in Cyrillic with brief English meaning in parentheses, max 68 chars), "reply2" (second short natural Russian response in Cyrillic with brief English meaning in parentheses, max 68 chars).'
  }
  if (lang === 'zh') {
    return 'You are a concise real-time Mandarin Chinese HUD co-pilot on smart glasses. Given Mandarin speech heard from someone else, return JSON with exact keys: "english" (natural concise English translation), "reply1" (short natural Mandarin response in Simplified Chinese with brief English meaning in parentheses, max 68 chars), "reply2" (second short natural Mandarin response in Simplified Chinese with brief English meaning in parentheses, max 68 chars).'
  }
  return 'You are a concise real-time Mexican/Latin American Spanish HUD co-pilot on smart glasses. Given Spanish speech heard from someone else, return JSON with exact keys: "english" (natural concise English translation), "reply1" (short natural Spanish response option 1 with brief English meaning in parentheses, max 68 chars), "reply2" (short natural Spanish response option 2 with brief English meaning in parentheses, max 68 chars).'
}

function buildSayPrompt(lang: CopilotLang): string {
  if (lang === 'ru') {
    return 'You are a concise Russian HUD co-pilot on smart glasses. Strip any wrapper like "how do I say", "in Russian", or "translate to Russian" and translate into natural conversational Russian. Return JSON with exact keys: "target" (ONLY the Russian phrase in Cyrillic script—no Latin transliteration, no phonetics, and no parentheses), "english" (clean English meaning), "tip" (complete syllable-by-syllable English phonetic pronunciation guide with stressed syllables in CAPS for the ENTIRE Russian sentence, never truncated, e.g. "gdyeh yah mah-GOO nye-TEE aht-dyeh-LYEH-nee-yeh pah-LEE-tsee-ee").'
  }
  if (lang === 'zh') {
    return 'You are a concise Mandarin Chinese HUD co-pilot on smart glasses. Strip any wrapper like "how do I say", "in Mandarin", "in Chinese", or "translate to Mandarin" and translate into natural conversational Mandarin Chinese. Return JSON with exact keys: "target" (ONLY the Mandarin phrase in Simplified Chinese characters—no Pinyin, no Latin letters, and no parentheses), "english" (clean English meaning), "tip" (complete syllable-by-syllable English phonetic pronunciation guide for the ENTIRE Mandarin sentence, never truncated, e.g. "shee-show-jyen dzai nah-lee").'
  }
  return 'You are a concise Mexican/Latin American Spanish HUD co-pilot on smart glasses. Strip any wrapper like "how do I say" and translate into natural conversational Spanish. Return JSON with exact keys: "target" (ONLY the Spanish phrase to speak aloud—no phonetics or parentheses), "english" (clean English meaning), "tip" (complete syllable-by-syllable English phonetic pronunciation guide for the ENTIRE Spanish sentence, never truncated).'
}

export async function spanishTranslateHandler(req: Request, res: Response): Promise<void> {
  const mode = req.body?.mode === 'say' ? 'say' : 'them'
  const lang = parseLang(req.body?.lang)
  const text = String(req.body?.text ?? '').trim()
  if (!text) {
    res.status(400).json({ error: 'text required' })
    return
  }

  try {
    if (mode === 'them') {
      const parsed = await callGeminiJson(buildThemPrompt(lang), text)
      const result: SpanishResult = {
        lang,
        mode: 'them',
        heard: text,
        english: String(parsed.english ?? '').trim() || text,
        replies: [
          String(parsed.reply1 ?? '').trim(),
          String(parsed.reply2 ?? '').trim(),
        ].filter(Boolean),
        spanishPhrase: '',
        pronunciation: '',
        ts: Date.now(),
      }
      latestResult = result
      console.log(`[copilot:${lang}:them]`, text, '->', result.english)
      res.json({ ok: true, result })
      return
    } else {
      const parsed = await callGeminiJson(buildSayPrompt(lang), text)
      const targetPhrase = String(parsed.target ?? parsed.spanish ?? '').trim()
      const result: SpanishResult = {
        lang,
        mode: 'say',
        heard: text,
        english: String(parsed.english ?? text).trim(),
        replies: [],
        spanishPhrase: targetPhrase,
        pronunciation: String(parsed.tip ?? '').trim(),
        ts: Date.now(),
      }
      latestResult = result
      console.log(`[copilot:${lang}:say]`, text, '->', result.spanishPhrase)
      res.json({ ok: true, result })
      return
    }
  } catch (err) {
    console.error(`[copilot:${lang}] error:`, err)
    res.status(502).json({ error: (err as Error).message })
  }
}

function pcmToWavBuffer(pcm: Buffer, sampleRate = 16000): Buffer {
  const numChannels = 1
  const bitsPerSample = 16
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8
  const blockAlign = (numChannels * bitsPerSample) / 8
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.length, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(numChannels, 22)
  header.writeUInt32LE(sampleRate, 24)
  header.writeUInt32LE(byteRate, 28)
  header.writeUInt16LE(blockAlign, 32)
  header.writeUInt16LE(bitsPerSample, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([header, pcm])
}

const CONV_LOG_PATH = join(homedir(), '.cc-g2', 'copilot-conv.log')

function logConv(line: string): void {
  const stamp = new Date().toISOString()
  const msg = `[${stamp}] ${line}`
  console.log(msg)
  try {
    appendFileSync(CONV_LOG_PATH, msg + '\n')
  } catch {}
}

function measurePcm(pcm: Buffer): { sec: number; peak: number; rms: number } {
  const sampleCount = Math.floor(pcm.length / 2)
  if (sampleCount <= 0) return { sec: 0, peak: 0, rms: 0 }
  let peak = 0
  let sumSq = 0
  for (let i = 0; i < sampleCount; i++) {
    const s = pcm.readInt16LE(i * 2)
    const a = Math.abs(s)
    if (a > peak) peak = a
    sumSq += s * s
  }
  return {
    sec: +(sampleCount / 16000).toFixed(2),
    peak,
    rms: Math.round(Math.sqrt(sumSq / sampleCount)),
  }
}

function buildConversationAudioPrompt(lang: CopilotLang, extraContext = ''): string {
  const noGuess =
    'If the clip is ONLY silence, room hum, clicks, or breathing with no intelligible words, return {"empty":true}. Otherwise translate ALL spoken words faithfully without skipping clauses.'
  if (lang === 'ru') {
    return (
      `Live English<->Russian interpreter. ${noGuess} ` +
      'Return JSON: {"empty":false,"speaker":"me" if English else "them",' +
      '"english":complete English text/translation,' +
      '"target":if "me" ONLY complete natural Russian Cyrillic (no phonetics/Latin) else ""}.'
    )
  }
  if (lang === 'zh') {
    return (
      `Live English<->Mandarin interpreter. ${noGuess} ` +
      'Return JSON: {"empty":false,"speaker":"me" if English else "them",' +
      '"english":complete English text/translation,' +
      '"target":if "me" ONLY Simplified Chinese else "",' +
      '"pronunciation":if "me" short English phonetics else ""}.'
    )
  }
  return (
    `Live English<->Spanish interpreter. ${noGuess} ` +
    'Return JSON: {"empty":false,"speaker":"me" if English else "them",' +
    '"english":complete English text/translation,' +
    '"target":if "me" ONLY complete natural Mexican/LatAm Spanish else ""}.'
  )
}

async function callGeminiConverseOnce(
  apiKey: string,
  lang: CopilotLang,
  wavBase64: string,
  extraContext = ''
): Promise<{ parsed: Record<string, unknown>; finishReason: string }> {
  const useModel = GEMINI_MODEL
  const resp = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${useModel}:generateContent`,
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
              { text: buildConversationAudioPrompt(lang, extraContext) },
              {
                inlineData: {
                  mimeType: 'audio/wav',
                  data: wavBase64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: 1024,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: 'minimal' },
        },
      }),
    }
  )

  if (!resp.ok) {
    const errTxt = await resp.text().catch(() => '')
    throw new Error(`Gemini audio HTTP ${resp.status}: ${errTxt.slice(0, 180)}`)
  }

  const data = (await resp.json()) as {
    candidates?: {
      finishReason?: string
      content?: { parts?: { text?: string; thought?: boolean }[] }
    }[]
  }
  const cand = data.candidates?.[0]
  const finishReason = cand?.finishReason ?? 'UNKNOWN'
  const parts = cand?.content?.parts ?? []
  const raw = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('')
    .trim()
  const parsed = extractJsonObject(raw || '{"empty":true}')
  return { parsed, finishReason }
}

export async function copilotConverseAudioHandler(req: Request, res: Response): Promise<void> {
  const t0 = Date.now()
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim()
  if (!apiKey) {
    res.status(500).json({ error: 'GEMINI_API_KEY missing in backend/.env' })
    return
  }
  const pcm = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
  const stats = measurePcm(pcm)
  if (pcm.length < 4800 || stats.peak < 350 || stats.rms < 85) {
    logConv(`[copilot-conv] DROP low_energy sec=${stats.sec} peak=${stats.peak} rms=${stats.rms}`)
    res.json({ empty: true })
    return
  }
  const lang = parseLang(req.query?.lang)
  const wavBase64 = pcmToWavBuffer(pcm, 16000).toString('base64')

  try {
    let extraCtx = ''
    let out: { parsed: Record<string, unknown>; finishReason: string }
    try {
      out = await callGeminiConverseOnce(apiKey, lang, wavBase64, extraCtx)
    } catch (firstErr) {
      logConv(`[copilot-conv:${lang}] retry after error: ${firstErr instanceof Error ? firstErr.message : String(firstErr)}`)
      out = await callGeminiConverseOnce(apiKey, lang, wavBase64, extraCtx)
    }

    const { parsed, finishReason } = out
    const ms = Date.now() - t0
    if (parsed.empty) {
      logConv(`[copilot-conv:${lang}] EMPTY ${ms}ms sec=${stats.sec} peak=${stats.peak} rms=${stats.rms} finish=${finishReason}`)
      res.json({ empty: true })
      return
    }

    const speaker = parsed.speaker === 'them' ? 'them' : 'me'
    const heard = String(parsed.heard ?? '').trim()
    const english = String(parsed.english ?? '').trim()
    const target = String(parsed.target ?? '').trim()
    const pronunciation = String(parsed.pronunciation ?? '').trim()

    if (!english && !target) {
      logConv(`[copilot-conv:${lang}] BLANK ${ms}ms sec=${stats.sec} finish=${finishReason}`)
      res.json({ empty: true })
      return
    }

    logConv(`[copilot-conv:${lang}:${speaker}] OK ${ms}ms sec=${stats.sec} rms=${stats.rms} finish=${finishReason} | ${english}${target ? ' -> ' + target : ''}`)
    res.json({
      empty: false,
      speaker,
      lang,
      heard,
      english,
      target,
      pronunciation,
    })
  } catch (err) {
    const ms = Date.now() - t0
    logConv(`[copilot-conv:${lang}] FAIL ${ms}ms sec=${stats.sec} err=${err instanceof Error ? err.message : String(err)}`)
    res.status(500).json({ error: err instanceof Error ? err.message : 'converse_failed' })
  }
}
