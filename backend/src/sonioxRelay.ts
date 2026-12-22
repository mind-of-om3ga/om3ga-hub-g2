import { appendFileSync } from 'node:fs'
import type { IncomingMessage, Server } from 'node:http'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Duplex } from 'node:stream'
import { WebSocketServer, WebSocket, type RawData } from 'ws'

type CopilotLang = 'es' | 'ru' | 'zh'

interface SonioxToken {
  text?: string
  is_final?: boolean
  language?: string
  source_language?: string
  translation_status?: 'none' | 'original' | 'translation'
}

interface SonioxResponse {
  tokens?: SonioxToken[]
  finished?: boolean
  error_code?: number
  error_message?: string
}

const SONIOX_WS_URL = 'wss://stt-rt.soniox.com/transcribe-websocket'
const SONIOX_MODEL = (process.env.SONIOX_MODEL ?? 'stt-rt-v6').trim() || 'stt-rt-v6'
const CONV_LOG_PATH = join(homedir(), '.cc-g2', 'copilot-conv.log')

function logConv(line: string): void {
  const msg = `[${new Date().toISOString()}] ${line}`
  console.log(msg)
  try {
    appendFileSync(CONV_LOG_PATH, msg + '\n')
  } catch {}
}

function parseLang(raw: string | null): CopilotLang {
  const v = (raw ?? 'es').trim().toLowerCase()
  if (v === 'ru' || v === 'zh') return v
  return 'es'
}

function isEnglishCode(code: string | undefined): boolean {
  return typeof code === 'string' && code.toLowerCase().startsWith('en')
}

function endsWithTerminalPunct(s: string): boolean {
  return /[.?!。？！]["'”’)\]]*$/.test(s.trim())
}

function joinAfterEndpoint(prev: string, next: string, useSpaces: boolean): string {
  if (!useSpaces || !prev || !next) return prev + next
  if (/\s$/.test(prev) || /^\s/.test(next) || /^[.,?!;:)\]'”’。？！，]/.test(next)) {
    return prev + next
  }
  return prev + ' ' + next
}

function splitAtSentenceBoundary(text: string): { head: string; tail: string } | null {
  if (text.length < 110) return null
  const re = /[.?!。？！](?:\s+|$)/g
  let lastEnd = -1
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    lastEnd = m.index + m[0].length
  }
  if (lastEnd >= 45) {
    return {
      head: text.slice(0, lastEnd).trim(),
      tail: text.slice(lastEnd),
    }
  }
  if (text.length >= 180) {
    const cut = text.lastIndexOf(' ', 150)
    if (cut >= 60) {
      return {
        head: text.slice(0, cut).trim(),
        tail: text.slice(cut + 1),
      }
    }
  }
  return null
}

function handleClientSession(clientWs: WebSocket, lang: CopilotLang, apiKey: string): void {
  const tStart = Date.now()
  logConv(`[soniox:${lang}] OPEN model=${SONIOX_MODEL}`)

  const upstream = new WebSocket(SONIOX_WS_URL, {
    headers: { Authorization: `Bearer ${apiKey}` },
  })

  let upstreamReady = false
  let closed = false
  let lastAudioSentAt = Date.now()
  const earlyFrames: Buffer[] = []

  // Separate live turn accumulators for 'me' (en -> lang) and 'them' (lang -> en)
  let nextTurnId = 1
  let meTurnId = 0
  let meFinalEn = ''
  let meFinalTarget = ''
  let meProvEn = ''
  let meProvTarget = ''

  let themTurnId = 0
  let themFinalOrig = ''
  let themFinalEn = ''
  let themProvOrig = ''
  let themProvEn = ''

  let lastOrigLang = 'en'
  let lastTransLang: string = lang
  let endpointTimer: ReturnType<typeof setTimeout> | null = null
  let meEnAfterEnd = false
  let meTargetAfterEnd = false
  let themEnAfterEnd = false
  let themOrigAfterEnd = false

  const sendClient = (payload: Record<string, unknown>): void => {
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify(payload))
    }
  }

  const emitMe = (isFinal: boolean): void => {
    const english = (isFinal ? meFinalEn : (meEnAfterEnd ? joinAfterEndpoint(meFinalEn, meProvEn, true) : meFinalEn + meProvEn)).trim()
    const target = (isFinal ? meFinalTarget : (meTargetAfterEnd ? joinAfterEndpoint(meFinalTarget, meProvTarget, lang !== 'zh') : meFinalTarget + meProvTarget)).trim()
    if (!english && !target) return
    if (!meTurnId) meTurnId = nextTurnId++
    sendClient({
      type: 'turn',
      id: meTurnId,
      speaker: 'me',
      lang,
      english,
      target,
      final: isFinal,
    })
    if (isFinal) {
      logConv(`[soniox:${lang}:me] COMMIT | ${english}${target ? ' -> ' + target : ''}`)
      meTurnId = 0
      meFinalEn = ''
      meFinalTarget = ''
      meProvEn = ''
      meProvTarget = ''
      meEnAfterEnd = false
      meTargetAfterEnd = false
    }
  }

  const emitThem = (isFinal: boolean): void => {
    const english = (isFinal ? themFinalEn : (themEnAfterEnd ? joinAfterEndpoint(themFinalEn, themProvEn, true) : themFinalEn + themProvEn)).trim()
    const target = (isFinal ? themFinalOrig : (themOrigAfterEnd ? joinAfterEndpoint(themFinalOrig, themProvOrig, lang !== 'zh') : themFinalOrig + themProvOrig)).trim()
    // Wait until translated English text exists so the glasses never render a blank THEM: line
    if (!english) return
    if (!themTurnId) themTurnId = nextTurnId++
    sendClient({
      type: 'turn',
      id: themTurnId,
      speaker: 'them',
      lang,
      english,
      target,
      final: isFinal,
    })
    if (isFinal) {
      logConv(`[soniox:${lang}:them] COMMIT | ${english}`)
      themTurnId = 0
      themFinalOrig = ''
      themFinalEn = ''
      themProvOrig = ''
      themProvEn = ''
      themEnAfterEnd = false
      themOrigAfterEnd = false
    }
  }

  const commitAllOpenTurns = (): void => {
    if (endpointTimer) {
      clearTimeout(endpointTimer)
      endpointTimer = null
    }
    if (meFinalEn.trim() || meFinalTarget.trim()) emitMe(true)
    if (themFinalEn.trim()) emitThem(true)
  }

  const scheduleEndpointCommit = (): void => {
    if (endpointTimer) clearTimeout(endpointTimer)
    if (meFinalEn) meEnAfterEnd = true
    if (meFinalTarget) meTargetAfterEnd = true
    if (themFinalEn) themEnAfterEnd = true
    if (themFinalOrig) themOrigAfterEnd = true
    const openText = (meFinalEn || meFinalTarget || themFinalEn).trim()
    // Complete sentences commit quickly (380ms); unfinished clauses hold 1150ms so continued speech stays on one turn
    const delayMs = endsWithTerminalPunct(openText) ? 380 : 1150
    endpointTimer = setTimeout(() => {
      endpointTimer = null
      commitAllOpenTurns()
    }, delayMs)
  }

  // Keepalive every 15s during silence / TTS pause (well inside Soniox's 40s idle timeout)
  const keepaliveTimer = setInterval(() => {
    if (closed || !upstreamReady || upstream.readyState !== WebSocket.OPEN) return
    if (Date.now() - lastAudioSentAt >= 10_000) {
      upstream.send(JSON.stringify({ type: 'keepalive' }))
    }
  }, 15_000)

  const cleanup = (reason: string): void => {
    if (closed) return
    closed = true
    clearInterval(keepaliveTimer)
    if (endpointTimer) {
      clearTimeout(endpointTimer)
      endpointTimer = null
    }
    logConv(`[soniox:${lang}] CLOSE reason=${reason} dur=${Math.round((Date.now() - tStart) / 1000)}s`)
    try {
      if (upstream.readyState === WebSocket.OPEN) {
        upstream.send('')
        setTimeout(() => {
          try {
            if (upstream.readyState !== WebSocket.CLOSED) upstream.close()
          } catch {}
        }, 400).unref()
      } else if (upstream.readyState === WebSocket.CONNECTING) {
        upstream.terminate()
      }
    } catch {}
    try {
      if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
        clientWs.close()
      }
    } catch {}
  }

  upstream.on('open', () => {
    if (closed) return
    const config = {
      model: SONIOX_MODEL,
      audio_format: 'pcm_s16le',
      sample_rate: 16000,
      num_channels: 1,
      language_hints: ['en', lang],
      enable_language_identification: true,
      enable_endpoint_detection: true,
      endpoint_sensitivity: -0.4,
      max_endpoint_delay_ms: 2200,
      translation: {
        type: 'two_way',
        language_a: 'en',
        language_b: lang,
      },
    }
    upstream.send(JSON.stringify(config))
    upstreamReady = true
    lastAudioSentAt = Date.now()
    for (const buf of earlyFrames) {
      if (upstream.readyState === WebSocket.OPEN) upstream.send(buf)
    }
    earlyFrames.length = 0
    sendClient({ type: 'ready', provider: 'soniox', model: SONIOX_MODEL, lang })
  })

  upstream.on('message', (raw: RawData) => {
    if (closed) return
    let msg: SonioxResponse
    try {
      msg = JSON.parse(raw.toString('utf8')) as SonioxResponse
    } catch {
      return
    }

    if (msg.error_code || msg.error_message) {
      const errText = `Soniox ${msg.error_code ?? ''}: ${msg.error_message ?? 'upstream error'}`.trim()
      logConv(`[soniox:${lang}] ERROR ${errText}`)
      sendClient({ type: 'error', message: errText })
      cleanup('upstream_error')
      return
    }

    const tokens = msg.tokens ?? []
    let sawEndpoint = false
    let sawNewSpeech = false
    let touchedMe = false
    let touchedThem = false

    // Non-final tokens are resent on every packet, so reset provisional buffers each frame
    meProvEn = ''
    meProvTarget = ''
    themProvOrig = ''
    themProvEn = ''

    for (const tok of tokens) {
      const txt = tok.text ?? ''
      if (!txt) continue
      if (txt === '<end>' || txt === '<fin>') {
        sawEndpoint = true
        continue
      }

      const isFinal = Boolean(tok.is_final)
      const isTrans = tok.translation_status === 'translation'

      if (isTrans) {
        const tLang = tok.language || lastTransLang
        lastTransLang = tLang
        if (isEnglishCode(tLang)) {
          // Translated into English -> speaker is 'them'
          if (isFinal) {
            themFinalEn = themEnAfterEnd ? joinAfterEndpoint(themFinalEn, txt, true) : themFinalEn + txt
            themEnAfterEnd = false
          } else {
            themProvEn += txt
          }
          touchedThem = true
        } else {
          // Translated into target lang -> speaker is 'me'
          if (isFinal) {
            meFinalTarget = meTargetAfterEnd ? joinAfterEndpoint(meFinalTarget, txt, lang !== 'zh') : meFinalTarget + txt
            meTargetAfterEnd = false
          } else {
            meProvTarget += txt
          }
          touchedMe = true
        }
      } else {
        if (txt.trim()) sawNewSpeech = true
        const oLang = tok.language || lastOrigLang
        lastOrigLang = oLang
        if (isEnglishCode(oLang)) {
          // Original English speech -> speaker is 'me'
          if (isFinal) {
            meFinalEn = meEnAfterEnd ? joinAfterEndpoint(meFinalEn, txt, true) : meFinalEn + txt
            meEnAfterEnd = false
          } else {
            meProvEn += txt
          }
          touchedMe = true
        } else {
          // Original foreign speech -> speaker is 'them'
          if (isFinal) {
            themFinalOrig = themOrigAfterEnd ? joinAfterEndpoint(themFinalOrig, txt, lang !== 'zh') : themFinalOrig + txt
            themOrigAfterEnd = false
          } else {
            themProvOrig += txt
          }
          touchedThem = true
        }
      }
    }

    if (sawNewSpeech && endpointTimer) {
      clearTimeout(endpointTimer)
      endpointTimer = null
    }

    // Auto-split long continuous monologues (e.g. YouTube) at clean sentence boundaries
    const themSplit = splitAtSentenceBoundary(themFinalEn)
    if (themSplit) {
      if (!themTurnId) themTurnId = nextTurnId++
      sendClient({
        type: 'turn',
        id: themTurnId,
        speaker: 'them',
        lang,
        english: themSplit.head,
        target: themFinalOrig.trim(),
        final: true,
      })
      logConv(`[soniox:${lang}:them] SPLIT | ${themSplit.head}`)
      themTurnId = 0
      themFinalEn = themSplit.tail
      themFinalOrig = ''
      touchedThem = Boolean((themFinalEn + themProvEn).trim())
    }

    if (touchedMe) emitMe(false)
    if (touchedThem) emitThem(false)

    if (sawEndpoint) {
      scheduleEndpointCommit()
    }
    if (msg.finished) {
      commitAllOpenTurns()
      cleanup('upstream_finished')
    }
  })

  upstream.on('error', (err) => {
    logConv(`[soniox:${lang}] UPSTREAM_ERR ${err.message}`)
    sendClient({ type: 'error', message: `Soniox connection error: ${err.message}` })
    cleanup('upstream_ws_error')
  })

  upstream.on('close', (code) => {
    if (!closed) {
      commitAllOpenTurns()
      cleanup(`upstream_closed_${code}`)
    }
  })

  clientWs.on('message', (data: RawData, isBinary: boolean) => {
    if (closed) return
    if (isBinary) {
      const buf = Buffer.isBuffer(data)
        ? data
        : Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.from(data)
      if (buf.length === 0) return
      lastAudioSentAt = Date.now()
      if (upstreamReady && upstream.readyState === WebSocket.OPEN) {
        upstream.send(buf)
      } else if (earlyFrames.length < 40) {
        earlyFrames.push(buf)
      }
      return
    }
    try {
      const ctrl = JSON.parse(data.toString('utf8')) as { type?: string }
      if (ctrl.type === 'finalize' && upstreamReady && upstream.readyState === WebSocket.OPEN) {
        upstream.send(JSON.stringify({ type: 'finalize' }))
      } else if (ctrl.type === 'stop') {
        cleanup('client_stop')
      }
    } catch {}
  })

  clientWs.on('close', () => cleanup('client_closed'))
  clientWs.on('error', () => cleanup('client_error'))
}

export function attachSonioxRelay(
  server: Server,
  verifyToken: (token: string | undefined) => boolean
): { close: () => void } {
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    let url: URL
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1')
    } catch {
      socket.destroy()
      return
    }
    if (url.pathname !== '/api/copilot/converse-ws') {
      return
    }

    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : ''
    const headerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : undefined
    const queryToken = url.searchParams.get('token') ?? undefined
    const token = headerToken || queryToken

    if (!verifyToken(token)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n')
      socket.destroy()
      return
    }

    const lang = parseLang(url.searchParams.get('lang'))
    wss.handleUpgrade(req, socket, head, (ws) => {
      const apiKey = (process.env.SONIOX_API_KEY ?? '').trim()
      if (!apiKey || apiKey === 'YOUR_SONIOX_KEY') {
        ws.close(4401, 'soniox_not_configured')
        return
      }
      handleClientSession(ws, lang, apiKey)
    })
  })

  return {
    close: () => {
      for (const client of wss.clients) {
        try {
          client.close()
        } catch {}
      }
      wss.close()
    },
  }
}
