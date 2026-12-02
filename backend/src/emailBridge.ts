import type { Request, Response } from 'express'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { ImapFlow } from 'imapflow'
import nodemailer from 'nodemailer'
import { simpleParser } from 'mailparser'
import { paginateText } from './o3Bridge.ts'

const ACCOUNTS_FILE = join(homedir(), '.cc-g2', 'email-accounts.json')

export interface EmailAccountConfig {
  id: string
  label: string
  email: string
  fromName?: string
  imapUser?: string
  appPassword: string
  imapHost?: string
  imapPort?: number
  smtpHost?: string
  smtpPort?: number
}

export interface EmailSummary {
  uid: number
  messageId: string
  from: string
  fromAddress: string
  replyToAddress: string
  subject: string
  date: number
  references: string[]
}

export interface EmailDetail extends EmailSummary {
  body: string
  pages: string[][]
  pageCount: number
}

function loadAccounts(): EmailAccountConfig[] {
  try {
    if (!existsSync(ACCOUNTS_FILE)) return []
    const raw = JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8'))
    if (!Array.isArray(raw)) return []
    return raw.filter((x) => x && x.id && x.email && x.appPassword)
  } catch (err) {
    console.error('[email] failed reading email-accounts.json:', err)
    return []
  }
}

function findAccount(id: string): EmailAccountConfig | null {
  return loadAccounts().find((a) => a.id === id) ?? null
}

function cleanPassword(pw: string): string {
  return pw.replace(/\s+/g, '').trim()
}

function stripQuotedReply(raw: string): string {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  for (const ln of lines) {
    const t = ln.trim()
    if (/^On .+ wrote:$/i.test(t)) break
    if (/^-{2,}\s*Original Message\s*-{2,}/i.test(t)) break
    if (/^From:\s+.+/i.test(t) && out.length > 2) break
    if (t.startsWith('>')) continue
    out.push(ln)
  }
  return out
    .join('\n')
    .replace(/https?:\/\/\S+/g, '[link]')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function htmlToPlain(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

async function withImap<T>(
  acct: EmailAccountConfig,
  fn: (client: ImapFlow) => Promise<T>
): Promise<T> {
  const client = new ImapFlow({
    host: acct.imapHost ?? 'imap.gmail.com',
    port: acct.imapPort ?? 993,
    secure: true,
    auth: {
      user: (acct.imapUser ?? acct.email).trim(),
      pass: cleanPassword(acct.appPassword),
    },
    logger: false,
  })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.logout().catch(() => { client.close() })
  }
}

export function emailAccountsHandler(_req: Request, res: Response): void {
  const accts = loadAccounts().map((a) => ({
    id: a.id,
    label: a.label || a.email,
    email: a.email,
  }))
  res.json({ ok: true, accounts: accts })
}

export async function emailInboxHandler(
  req: Request,
  res: Response
): Promise<void> {
  const acct = findAccount(String(req.params.accountId ?? ''))
  if (!acct) {
    res.status(404).json({ ok: false, error: 'account_not_found' })
    return
  }

  const isAlias =
    Boolean(acct.imapUser) &&
    acct.imapUser!.toLowerCase() !== acct.email.toLowerCase()

  try {
    const messages = await withImap(acct, async (client) => {
      const lock = await client.getMailboxLock('INBOX')
      try {
        const mb = client.mailbox
        if (!mb || !mb.exists) return [] as EmailSummary[]

        let uids: number[] = []
        if (isAlias) {
          const searched = await client.search(
            { to: acct.email },
            { uid: true }
          )
          uids = Array.isArray(searched) ? searched.slice(-15) : []
        } else {
          const total = mb.exists
          const startSeq = Math.max(1, total - 14)
          for await (const msg of client.fetch(
            `${startSeq}:*`,
            { uid: true, envelope: true, internalDate: true }
          )) {
            const env = msg.envelope
            const fromEntry = env?.from?.[0]
            const replyEntry = env?.replyTo?.[0] ?? fromEntry
            const fromAddr = fromEntry?.address ?? ''
            const fromDisplay =
              fromEntry?.name?.trim() || fromAddr || 'Unknown'
            const dt = msg.internalDate
              ? new Date(msg.internalDate).getTime()
              : env?.date
                ? new Date(env.date).getTime()
                : Date.now()
            uids.push(msg.uid)
            ;(msg as any)._summary = {
              uid: msg.uid,
              messageId: env?.messageId ?? '',
              from: fromDisplay,
              fromAddress: fromAddr,
              replyToAddress: replyEntry?.address || fromAddr,
              subject: env?.subject?.trim() || '(No Subject)',
              date: dt,
              references: env?.inReplyTo ? [env.inReplyTo] : [],
            } as EmailSummary
          }
        }

        if (!isAlias) {
          // Re-fetch cleanly using UID list in newest-first order
          const items: EmailSummary[] = []
          if (uids.length === 0) return items
          for await (const msg of client.fetch(
            uids,
            { uid: true, envelope: true, internalDate: true },
            { uid: true }
          )) {
            const env = msg.envelope
            const fromEntry = env?.from?.[0]
            const replyEntry = env?.replyTo?.[0] ?? fromEntry
            const fromAddr = fromEntry?.address ?? ''
            const fromDisplay =
              fromEntry?.name?.trim() || fromAddr || 'Unknown'
            const dt = msg.internalDate
              ? new Date(msg.internalDate).getTime()
              : env?.date
                ? new Date(env.date).getTime()
                : Date.now()
            items.push({
              uid: msg.uid,
              messageId: env?.messageId ?? '',
              from: fromDisplay,
              fromAddress: fromAddr,
              replyToAddress: replyEntry?.address || fromAddr,
              subject: env?.subject?.trim() || '(No Subject)',
              date: dt,
              references: env?.inReplyTo ? [env.inReplyTo] : [],
            })
          }
          items.sort((a, b) => b.date - a.date)
          return items
        }

        if (uids.length === 0) return [] as EmailSummary[]
        const aliasItems: EmailSummary[] = []
        for await (const msg of client.fetch(
          uids,
          { uid: true, envelope: true, internalDate: true },
          { uid: true }
        )) {
          const env = msg.envelope
          const fromEntry = env?.from?.[0]
          const replyEntry = env?.replyTo?.[0] ?? fromEntry
          const fromAddr = fromEntry?.address ?? ''
          const fromDisplay =
            fromEntry?.name?.trim() || fromAddr || 'Unknown'
          const dt = msg.internalDate
            ? new Date(msg.internalDate).getTime()
            : env?.date
              ? new Date(env.date).getTime()
              : Date.now()
          aliasItems.push({
            uid: msg.uid,
            messageId: env?.messageId ?? '',
            from: fromDisplay,
            fromAddress: fromAddr,
            replyToAddress: replyEntry?.address || fromAddr,
            subject: env?.subject?.trim() || '(No Subject)',
            date: dt,
            references: env?.inReplyTo ? [env.inReplyTo] : [],
          })
        }
        aliasItems.sort((a, b) => b.date - a.date)
        return aliasItems
      } finally {
        lock.release()
      }
    })

    res.json({ ok: true, accountId: acct.id, messages })
  } catch (err) {
    const msg = (err as Error).message || 'IMAP inbox read failed'
    console.error(`[email:${acct.id}] inbox error:`, msg)
    res.status(502).json({ ok: false, error: msg })
  }
}

export async function emailMessageHandler(
  req: Request,
  res: Response
): Promise<void> {
  const acct = findAccount(String(req.params.accountId ?? ''))
  const uid = Number(req.params.uid)
  const cols = Math.max(24, Math.min(60, Number(req.query.cols) || 44))
  const rows = Math.max(3, Math.min(10, Number(req.query.rows) || 8))

  if (!acct || !uid) {
    res.status(400).json({ ok: false, error: 'account and uid required' })
    return
  }

  try {
    const detail = await withImap(acct, async (client) => {
      const lock = await client.getMailboxLock('INBOX')
      try {
        const msg = await client.fetchOne(
          String(uid),
          { uid: true, envelope: true, internalDate: true, source: true },
          { uid: true }
        )
        if (!msg || !msg.source) {
          throw new Error('Message not found in INBOX')
        }
        const parsed = await simpleParser(msg.source)
        const env = msg.envelope
        const fromEntry = env?.from?.[0]
        const replyEntry = env?.replyTo?.[0] ?? fromEntry
        const fromAddr = fromEntry?.address ?? ''
        const fromDisplay =
          fromEntry?.name?.trim() || fromAddr || 'Unknown'
        const rawText =
          (parsed.text && parsed.text.trim()) ||
          (typeof parsed.html === 'string' ? htmlToPlain(parsed.html) : '') ||
          '(Empty message body)'
        const cleaned = stripQuotedReply(rawText) || rawText.trim()
        const headerBlock = `From: ${fromDisplay}\nSubj: ${
          parsed.subject?.trim() || env?.subject?.trim() || '(No Subject)'
        }\n\n${cleaned}`
        const pages = paginateText(headerBlock, cols, rows)
        const refs: string[] = []
        if (Array.isArray(parsed.references)) refs.push(...parsed.references)
        else if (typeof parsed.references === 'string') {
          refs.push(parsed.references)
        }
        if (parsed.messageId && !refs.includes(parsed.messageId)) {
          refs.push(parsed.messageId)
        }

        return {
          uid,
          messageId: parsed.messageId || env?.messageId || '',
          from: fromDisplay,
          fromAddress: fromAddr,
          replyToAddress: replyEntry?.address || fromAddr,
          subject:
            parsed.subject?.trim() || env?.subject?.trim() || '(No Subject)',
          date: msg.internalDate
            ? new Date(msg.internalDate).getTime()
            : Date.now(),
          references: refs,
          body: cleaned,
          pages,
          pageCount: pages.length,
        } satisfies EmailDetail
      } finally {
        lock.release()
      }
    })

    res.json({ ok: true, message: detail })
  } catch (err) {
    const msg = (err as Error).message || 'Failed reading email body'
    console.error(`[email:${acct.id}] uid=${uid} error:`, msg)
    res.status(502).json({
      ok: false,
      error: msg,
      pages: paginateText('Email error: ' + msg, cols, rows),
    })
  }
}

export async function emailReplyHandler(
  req: Request,
  res: Response
): Promise<void> {
  const acct = findAccount(String(req.params.accountId ?? ''))
  if (!acct) {
    res.status(404).json({ ok: false, error: 'account_not_found' })
    return
  }

  const to = String(req.body?.to ?? '').trim()
  const rawSubject = String(req.body?.subject ?? '').trim()
  const spokenBody = String(req.body?.body ?? '').trim()
  const inReplyTo = String(req.body?.messageId ?? '').trim()
  const refs = Array.isArray(req.body?.references)
    ? (req.body.references as string[]).filter(Boolean)
    : inReplyTo
      ? [inReplyTo]
      : []

  if (!to || !spokenBody) {
    res.status(400).json({ ok: false, error: 'to and body required' })
    return
  }

  const replySubject = /^re:/i.test(rawSubject)
    ? rawSubject
    : `Re: ${rawSubject || '(No Subject)'}`

  const signName = (acct.fromName || 'Chad').trim()
  const formattedText =
    'This message is sent via voice-to-text, please excuse any typos.\n\n' +
    spokenBody +
    `\n\nThanks,\n${signName}`

  try {
    const transporter = nodemailer.createTransport({
      host: acct.smtpHost ?? 'smtp.gmail.com',
      port: acct.smtpPort ?? 587,
      secure: false,
      requireTLS: true,
      auth: {
        user: (acct.imapUser ?? acct.email).trim(),
        pass: cleanPassword(acct.appPassword),
      },
    })

    const fromHeader = signName
      ? `"${signName}" <${acct.email}>`
      : acct.email

    const info = await transporter.sendMail({
      from: fromHeader,
      to,
      subject: replySubject,
      text: formattedText,
      ...(inReplyTo ? { inReplyTo } : {}),
      ...(refs.length > 0 ? { references: refs } : {}),
    })

    console.log(
      `[email:${acct.id}] reply sent to ${to} (${info.messageId})`
    )
    res.json({ ok: true, sentId: info.messageId })
  } catch (err) {
    const msg = (err as Error).message || 'SMTP send failed'
    console.error(`[email:${acct.id}] reply error:`, msg)
    res.status(502).json({ ok: false, error: msg })
  }
}
