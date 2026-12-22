import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { Request, Response } from 'express'

const O3_WRAPPER_DIR = (process.env.O3_WRAPPER_DIR ?? '/home/om3ga/o3-wrapper').trim()
const O3_WRAPPER_PYTHON = existsSync(`${O3_WRAPPER_DIR}/wrapper-venv/bin/python`)
  ? `${O3_WRAPPER_DIR}/wrapper-venv/bin/python`
  : 'python3'

function extractDomain(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

function stripUrlsAndMarkdown(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^[ \t]*[-*]\s+/gm, '• ')
    .replace(/\*\*([^\n*]+)\*\*/g, '$1')
    .replace(/\*([^\n*]+)\*/g, '$1')
    .replace(/`([^\n`]+)`/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function unlimitedQuotaSnapshot() {
  const now = new Date()
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0)
  return {
    month: now.toISOString().slice(0, 7),
    used: 0,
    limit: null,
    remaining: null,
    unlimited: true,
    searchPlus: true,
    paywallHidden: true,
    canUpgrade: false,
    resetAt: new Date(next).toISOString(),
  }
}

const PY_RUNNER = `
import contextlib, json, os, sys
from pathlib import Path

wrapper_dir = Path(os.environ.get("O3_WRAPPER_DIR", "/home/om3ga/o3-wrapper"))
sys.path.insert(0, str(wrapper_dir))

env_file = wrapper_dir / ".env"
if env_file.is_file():
    for raw in env_file.read_text(encoding="utf-8", errors="ignore").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v

query = sys.argv[1] if len(sys.argv) > 1 else ""
with contextlib.redirect_stdout(sys.stderr):
    from gemini_search import run_search
    res = run_search(query)

print(json.dumps(res, ensure_ascii=False))
`.trim()

function runLocalQueryExternal(query: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const child = spawn(O3_WRAPPER_PYTHON, ['-c', PY_RUNNER, query], {
      cwd: O3_WRAPPER_DIR,
      env: { ...process.env, O3_WRAPPER_DIR },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try { child.kill('SIGKILL') } catch {}
      reject(new Error('local_search_timeout'))
    }, 55_000)

    child.stdout.on('data', (chunk) => { stdout += String(chunk) })
    child.stderr.on('data', (chunk) => { stderr += String(chunk) })
    child.on('error', (err) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      reject(err)
    })
    child.on('close', (code) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      const lines = stdout.trim().split('\n').filter(Boolean)
      const lastLine = lines[lines.length - 1] ?? ''
      try {
        resolve(JSON.parse(lastLine))
      } catch {
        reject(new Error(`local_search_exit_${code}: ${stderr.slice(-240) || stdout.slice(-240)}`))
      }
    })
  })
}

export function localBillingStatusHandler(_req: Request, res: Response): void {
  res.json({
    ok: true,
    hostedMode: false,
    showPaidServices: false,
    tier: 'local',
    search: unlimitedQuotaSnapshot(),
  })
}

export async function localSearchHandler(req: Request, res: Response): Promise<void> {
  const query = String(req.body?.query ?? '').trim()
  if (!query) {
    res.status(400).json({ ok: false, error: 'query_required' })
    return
  }
  if (query.length > 400) {
    res.status(400).json({ ok: false, error: 'query_too_long' })
    return
  }

  const startedAt = Date.now()
  try {
    const result = await runLocalQueryExternal(query)
    if (result?.error) {
      console.error('[search] local upstream error:', String(result.error))
      res.status(502).json({
        ok: false,
        error: 'search_upstream_failed',
        message: 'Search could not complete that query. Please try again.',
      })
      return
    }
    const answer = stripUrlsAndMarkdown(String(result?.answer ?? '')) || 'No clear search results found.'
    const rawResults = Array.isArray(result?.results) ? result.results : []
    const sources = rawResults
      .slice(0, 3)
      .map((r: any) => ({
        title: String(r?.title ?? '').trim().slice(0, 80),
        domain: extractDomain(typeof r?.url === 'string' ? r.url : ''),
      }))
      .filter((s: { title: string; domain: string }) => Boolean(s.title || s.domain))

    res.json({
      ok: true,
      query,
      answer,
      sources,
      engine: 'bizon+query_external',
      latencyMs: Date.now() - startedAt,
      quota: unlimitedQuotaSnapshot(),
    })
  } catch (err) {
    console.error('[search] local query_external failed:', (err as Error).message)
    res.status(502).json({
      ok: false,
      error: 'search_upstream_failed',
      message: 'Search failed. Please try again in a moment.',
    })
  }
}
