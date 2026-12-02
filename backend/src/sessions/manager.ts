import { existsSync, openSync, readSync, closeSync, statSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import type { RuntimeConfig } from '../config.ts'
import type { SseHub } from '../events.ts'
import type { Session, SessionSummary, TranscriptEvent } from './store.ts'

const HOME_DIR = homedir()
const CLAUDE_SESSIONS_DIR = join(HOME_DIR, '.claude', 'sessions')
const CLAUDE_PROJECTS_DIR = join(HOME_DIR, '.claude', 'projects', '-home-om3ga')
const IGNORED_TMUX = new Set(['even'])

interface DiscoveredTerminal {
  id: string
  title: string
  tmuxTarget: string | null
  jsonlPath: string | null
  busy: boolean
  createdAt: number
  lastActiveAt: number
}

function extractText(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  if (Array.isArray(content)) {
    return content
      .map((b: any) => (typeof b === 'string' ? b : b?.type === 'text' && typeof b.text === 'string' ? b.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim()
  }
  return ''
}

function cleanNoise(t: string): string {
  return t
    .replace(/<(system-reminder|task-notification|command-message|cross-session-message|pasted_content)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(cross-session-message|pasted_content)[^>]*>/gi, '')
    .split('\n')
    .filter((l) => !/system[-\s]?reminder|reminder\s*id|Another Claude session sent a message:|max\s+level\s+reasoning\s+and\s+deep\s+thinking/i.test(l))
    .join('\n')
    .trim()
}

function firstHeadline(raw: string): string {
  const first = raw.split('\n').map((l) => l.replace(/^#+\s*/, '').replace(/\*\*/g, '').trim()).find(Boolean) ?? ''
  if (!first) return ''
  const m = first.match(/^(.+?[.!?])(?:\s|$)/)
  const h = m ? m[1]! : first
  return h.length > 42 ? h.slice(0, 39).trimEnd() + '…' : h
}

function isDup(events: TranscriptEvent[], kind: string, full: string): boolean {
  const norm = full.replace(/\s+/g, ' ').trim()
  return events.slice(-10).some((ev) => ev.kind === kind && (ev.text.split('\n<<<FULL>>>\n')[1] ?? ev.text).replace(/\s+/g, ' ').trim() === norm)
}

function readJsonl(jsonlPath: string): TranscriptEvent[] {
  try {
    const size = statSync(jsonlPath).size
    const len = Math.min(size, 6 * 1024 * 1024)
    const fd = openSync(jsonlPath, 'r')
    const buf = Buffer.allocUnsafe(len)
    readSync(fd, buf, 0, len, size - len)
    closeSync(fd)
    const rawLines = buf.toString('utf8').split('\n')
    const lines = (size > len ? rawLines.slice(1) : rawLines).filter((l) => l.trim().length > 0)
    const events: TranscriptEvent[] = []
    for (const ln of lines) {
      try {
        const obj = JSON.parse(ln)
        if (obj?.type !== 'user' && obj?.type !== 'assistant') continue
        const role = obj?.message?.role ?? obj?.type
        const full = cleanNoise(extractText(obj?.message?.content ?? obj?.content))
        if (!full) continue
        const ts = obj?.timestamp ? Date.parse(obj.timestamp) || Date.now() : Date.now()
        if (role === 'user') {
          const cu = full.replace(/\s+/g, ' ').trim()
          if (!cu || /^(The user sent a message while|\[SYSTEM NOTIFICATION|<task-notification)/i.test(cu)) continue
          if (isDup(events, 'user', cu)) continue
          const hl = cu.length > 40 ? cu.slice(0, 37).trimEnd() + '…' : cu
          events.push({ kind: 'user', text: `${hl}\n<<<FULL>>>\n${cu}`, ts })
        } else {
          if (isDup(events, 'assistant_text', full)) continue
          const hl = firstHeadline(full)
          if (hl) events.push({ kind: 'assistant_text', text: `${hl}\n<<<FULL>>>\n${full}`, ts })
        }
      } catch {}
    }
    return events.slice(-50)
  } catch {
    return []
  }
}

function capturePane(target: string): TranscriptEvent[] {
  const res = spawnSync('tmux', ['capture-pane', '-t', target, '-p', '-S', '-60'], { encoding: 'utf8' })
  if (res.status !== 0) return []
  const lines = (res.stdout || '').split('\n').map((l) => l.trimEnd()).filter((l) => l.trim().length > 0)
  if (lines.length === 0) return [{ kind: 'assistant_text', text: `[${target}] idle\n<<<FULL>>>\n(Shell idle)`, ts: Date.now() }]
  const last = lines[lines.length - 1]!.trim()
  const hl = last.length > 40 ? last.slice(0, 37) + '…' : last
  return [{ kind: 'assistant_text', text: `${hl}\n<<<FULL>>>\n${lines.slice(-30).join('\n')}`, ts: Date.now() }]
}

function discoverTerminals(): DiscoveredTerminal[] {
  const allTmux = new Map<string, string>()
  const jobToTmux = new Map<string, string>()
  const pidToTmux = new Map<number, string>()

  const pRes = spawnSync('tmux', ['list-panes', '-a', '-F', '#{session_name}\t#{pane_pid}\t#{pane_current_command}'], { encoding: 'utf8' })
  if (pRes.status === 0) {
    for (const row of (pRes.stdout || '').split('\n')) {
      const [sess, pidStr, cmd] = row.trim().split('\t')
      if (!sess || IGNORED_TMUX.has(sess)) continue
      allTmux.set(sess, cmd || 'bash')
      const pPid = Number(pidStr)
      if (!pPid) continue
      pidToTmux.set(pPid, sess)
      const cRes = spawnSync('ps', ['--ppid', String(pPid), '-o', 'pid=,args='], { encoding: 'utf8' })
      if (cRes.status === 0) {
        for (const cl of (cRes.stdout || '').split('\n')) {
          const m = cl.trim().match(/^(\d+)\s+(.*)$/)
          if (m) {
            pidToTmux.set(Number(m[1]), sess)
            const ma = (m[2] || '').match(/claude\s+attach\s+([a-f0-9-]{6,})/i)
            if (ma?.[1]) jobToTmux.set(ma[1], sess)
          }
        }
      }
    }
  }

  const claimed = new Set<string>()
  const out: DiscoveredTerminal[] = []

  if (existsSync(CLAUDE_SESSIONS_DIR)) {
    for (const f of readdirSync(CLAUDE_SESSIONS_DIR)) {
      if (!f.endsWith('.json')) continue
      try {
        const raw = JSON.parse(readFileSync(join(CLAUDE_SESSIONS_DIR, f), 'utf8'))
        const pid = Number(raw?.pid ?? 0)
        if (!pid || !existsSync(`/proc/${pid}`)) continue
        const sid = String(raw?.sessionId ?? '').trim()
        if (!sid) continue
        const rawTmux = typeof raw?.tmux === 'string' ? raw.tmux.split(':')[0] || null : null
        const jobId = raw?.jobId ? String(raw.jobId) : null
        const tmuxTarget = (jobId && jobToTmux.get(jobId)) || pidToTmux.get(pid) || (rawTmux && allTmux.has(rawTmux) ? rawTmux : null)
        if (tmuxTarget) claimed.add(tmuxTarget)

        const candidate = join(CLAUDE_PROJECTS_DIR, `${sid}.jsonl`)
        const jsonlPath = existsSync(candidate) ? candidate : null
        let lastActive = Number(raw?.updatedAt ?? Date.now())
        if (jsonlPath) { try { lastActive = Math.max(lastActive, statSync(jsonlPath).mtimeMs) } catch {} }

        const cleanName = String(raw?.name ?? '').replace(/^["']+|["']+$/g, '').trim() || tmuxTarget || sid.slice(0, 8)
        const title = tmuxTarget && !cleanName.toLowerCase().includes(tmuxTarget.toLowerCase()) ? `${cleanName} [${tmuxTarget}]` : cleanName

        out.push({
          id: `cc-${sid}`,
          title,
          tmuxTarget,
          jsonlPath,
          busy: raw?.status === 'busy',
          createdAt: Number(raw?.startedAt ?? Date.now()),
          lastActiveAt: lastActive,
        })
      } catch {}
    }
  }

  for (const [sess, cmd] of allTmux.entries()) {
    if (claimed.has(sess)) continue
    out.push({
      id: `tmux-${sess}`,
      title: `${sess} (${cmd})`,
      tmuxTarget: sess,
      jsonlPath: null,
      busy: false,
      createdAt: Date.now() - 60_000,
      lastActiveAt: Date.now() - 60_000,
    })
  }

  return out.sort((a, b) => {
    const af = /\bfbo\b/i.test(a.title) || a.tmuxTarget === 'fbo' ? 1 : 0
    const bf = /\bfbo\b/i.test(b.title) || b.tmuxTarget === 'fbo' ? 1 : 0
    return af !== bf ? bf - af : b.lastActiveAt - a.lastActiveAt
  })
}

export class SessionManager {
  private cfg: RuntimeConfig
  private terminals: DiscoveredTerminal[] = []
  private cache = new Map<string, { mtime: number; events: TranscriptEvent[] }>()
  private sent = new Map<string, TranscriptEvent[]>()
  private timer: ReturnType<typeof setInterval>

  constructor(cfg: RuntimeConfig, private sse: SseHub) {
    this.cfg = cfg
    this.terminals = discoverTerminals()
    this.timer = setInterval(() => {
      this.terminals = discoverTerminals()
      for (const t of this.terminals) {
        if (!t.jsonlPath) continue
        let mtime = 0
        try { mtime = statSync(t.jsonlPath).mtimeMs } catch {}
        const prev = this.cache.get(t.id)?.mtime ?? 0
        if (mtime > prev) {
          this.sse.publishGlobal({ kind: 'session_updated', sessionId: t.id, title: t.title, lastActiveAt: mtime, busy: t.busy, ts: Date.now() })
        }
      }
    }, 2000)
  }

  list(): SessionSummary[] {
    this.terminals = discoverTerminals()
    return this.terminals.map((t) => ({
      id: t.id,
      title: t.title,
      projectName: this.cfg.defaultProjectName,
      createdAt: t.createdAt,
      lastActiveAt: t.lastActiveAt,
      busy: t.busy,
    }))
  }

  get(id: string): Session | null {
    let term = this.terminals.find((t) => t.id === id)
    if (!term) {
      this.terminals = discoverTerminals()
      term = this.terminals.find((t) => t.id === id) ?? this.terminals[0]
    }
    if (!term) return null

    let base: TranscriptEvent[] = []
    if (term.jsonlPath) {
      let mtime = 0
      try { mtime = statSync(term.jsonlPath).mtimeMs } catch {}
      const hit = this.cache.get(term.id)
      if (hit && hit.mtime === mtime && hit.events.length > 0) base = hit.events
      else {
        base = readJsonl(term.jsonlPath)
        this.cache.set(term.id, { mtime, events: base })
      }
    } else if (term.tmuxTarget) {
      base = capturePane(term.tmuxTarget)
    }

    const now = Date.now()
    const pending = (this.sent.get(term.id) ?? []).filter((e) => now - e.ts < 120_000)
    this.sent.set(term.id, pending)
    const seen = new Set(base.filter((e) => e.kind === 'user').map((e) => (e.text.split('\n<<<FULL>>>\n')[1] ?? e.text).replace(/\s+/g, ' ').trim()))
    const extra = pending.filter((e) => !seen.has((e.text.split('\n<<<FULL>>>\n')[1] ?? e.text).replace(/\s+/g, ' ').trim()))
    const transcript = [...base, ...extra].slice(-50)

    return {
      id: term.id,
      title: term.title,
      projectName: this.cfg.defaultProjectName,
      cwd: HOME_DIR,
      createdAt: term.createdAt,
      lastActiveAt: term.lastActiveAt,
      transcript: transcript.length > 0 ? transcript : [{ kind: 'assistant_text', text: `${term.title} ready\n<<<FULL>>>\nConnected to ${term.title}`, ts: now }],
    }
  }

  delete(_id: string): boolean { return false }

  create(opts: { projectName: string; firstPrompt: string }): Session {
    const first = this.terminals[0] ?? discoverTerminals()[0]
    if (!first) throw new Error('No active terminals found')
    this.send(first.id, opts.firstPrompt)
    return this.get(first.id)!
  }

  send(id: string, text: string): void {
    const term = this.terminals.find((t) => t.id === id) ?? this.terminals[0]
    if (!term || !term.tmuxTarget) throw new Error('Terminal has no attached tmux pane to receive input')
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean) return
    const hl = clean.length > 40 ? clean.slice(0, 37).trimEnd() + '…' : clean
    const ev: TranscriptEvent = { kind: 'user', text: `${hl}\n<<<FULL>>>\n${clean}`, ts: Date.now() }
    this.sent.set(term.id, [...(this.sent.get(term.id) ?? []).slice(-15), ev])
    spawnSync('tmux', ['send-keys', '-t', term.tmuxTarget, '-l', clean])
    setTimeout(() => { spawnSync('tmux', ['send-keys', '-t', term.tmuxTarget, 'Enter']) }, 150)
  }

  applyConfig(cfg: RuntimeConfig): void { this.cfg = cfg }
  shutdown(): void { clearInterval(this.timer) }
}
