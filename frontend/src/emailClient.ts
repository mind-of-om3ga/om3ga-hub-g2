import { store } from './store'
import { shouldUsePhoneAi, markPcReachable } from './offlineEngine'

export interface EmailAccountItem {
  id: string
  label: string
  email: string
}

export interface EmailSummaryItem {
  uid: number
  messageId: string
  from: string
  fromAddress: string
  replyToAddress: string
  subject: string
  date: number
  references: string[]
}

export interface EmailDetailItem extends EmailSummaryItem {
  body: string
  pages: string[][]
  pageCount: number
}

let accounts: EmailAccountItem[] = []
let activeAccountId: string | null = null
let inboxItems: EmailSummaryItem[] = []
let activeMessage: EmailDetailItem | null = null
let emailBusy = false
let emailBusyLabel = 'Loading…'
let statusBanner: string | null = null
let emailCursor = 0
const subs = new Set<() => void>()

function emit(): void {
  subs.forEach((fn) => fn())
}

export function subscribeEmail(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}

export function getEmailAccounts(): EmailAccountItem[] {
  return accounts
}

export function getActiveEmailAccountId(): string | null {
  return activeAccountId
}

export function getActiveEmailAccount(): EmailAccountItem | null {
  if (!activeAccountId) return null
  return accounts.find((a) => a.id === activeAccountId) ?? null
}

export function getEmailInbox(): EmailSummaryItem[] {
  return inboxItems
}

export function getActiveEmailMessage(): EmailDetailItem | null {
  return activeMessage
}

export function isEmailBusy(): boolean {
  return emailBusy
}

export function getEmailBusyLabel(): string {
  return emailBusyLabel
}

export function getEmailBanner(): string | null {
  return statusBanner
}

export function clearEmailBanner(): void {
  statusBanner = null
}

export function getEmailCursor(): number {
  return emailCursor
}

export function setEmailCursor(idx: number): void {
  emailCursor = Math.max(0, idx)
}

export function closeActiveEmailMessage(): void {
  activeMessage = null
  emailCursor = 0
  statusBanner = null
  emit()
}

export function closeActiveEmailAccount(): void {
  activeAccountId = null
  inboxItems = []
  activeMessage = null
  emailCursor = 0
  statusBanner = null
  emit()
}

function creds(): { baseUrl: string; token: string } {
  const { backendUrl, token } = store.getState()
  return {
    baseUrl: (backendUrl || '').replace(/\/+$/, ''),
    token: token || '',
  }
}

export async function loadEmailAccounts(): Promise<void> {
  statusBanner = null
  if (shouldUsePhoneAi()) {
    statusBanner = 'Email runs over Tailscale on Bizon (:8787).'
    emit()
    return
  }
  const { baseUrl, token } = creds()
  if (!baseUrl) return
  emailBusy = true
  emailBusyLabel = 'Loading accounts…'
  emit()
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(baseUrl + '/api/email/accounts', { headers })
    if (res.ok) {
      markPcReachable(true)
      const data = (await res.json()) as { accounts?: EmailAccountItem[] }
      accounts = Array.isArray(data.accounts) ? data.accounts : []
    } else {
      statusBanner = 'Failed loading email accounts'
    }
  } catch {
    statusBanner = 'Cannot reach Bizon (:8787)'
  } finally {
    emailBusy = false
    emit()
  }
}

export async function openEmailAccountInbox(accountId: string): Promise<void> {
  activeAccountId = accountId
  activeMessage = null
  inboxItems = []
  statusBanner = null
  emailCursor = 0

  if (shouldUsePhoneAi()) {
    statusBanner = 'Switch MODE to AUTO and check Tailscale.'
    emit()
    return
  }
  const { baseUrl, token } = creds()
  if (!baseUrl) return

  emailBusy = true
  emailBusyLabel = 'Opening inbox…'
  emit()
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(
      `${baseUrl}/api/email/${encodeURIComponent(accountId)}/inbox`,
      { headers }
    )
    const data = (await res.json()) as {
      ok?: boolean
      messages?: EmailSummaryItem[]
      error?: string
    }
    if (res.ok && data.ok) {
      markPcReachable(true)
      inboxItems = Array.isArray(data.messages) ? data.messages : []
    } else {
      statusBanner = 'IMAP: ' + String(data.error ?? 'auth/connect error').slice(0, 32)
    }
  } catch (err) {
    statusBanner = 'Error: ' + ((err as Error).message || 'network').slice(0, 32)
  } finally {
    emailBusy = false
    emit()
  }
}

export async function openEmailMessageDetail(
  accountId: string,
  uid: number
): Promise<void> {
  statusBanner = null
  emailCursor = 0
  const { baseUrl, token } = creds()
  if (!baseUrl || shouldUsePhoneAi()) return

  emailBusy = true
  emailBusyLabel = 'Reading message…'
  emit()
  try {
    const headers: Record<string, string> = {}
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(
      `${baseUrl}/api/email/${encodeURIComponent(accountId)}/message/${uid}?cols=44&rows=8`,
      { headers }
    )
    const data = (await res.json()) as {
      ok?: boolean
      message?: EmailDetailItem
      error?: string
    }
    if (res.ok && data.ok && data.message) {
      activeMessage = data.message
      emailCursor = 0
    } else {
      statusBanner = 'Read failed: ' + String(data.error ?? 'error').slice(0, 26)
    }
  } catch (err) {
    statusBanner = 'Error: ' + ((err as Error).message || 'network').slice(0, 30)
  } finally {
    emailBusy = false
    emit()
  }
}

export async function sendVoiceEmailReply(
  accountId: string,
  to: string,
  subject: string,
  spokenText: string,
  messageId: string,
  references: string[]
): Promise<void> {
  const clean = spokenText.trim()
  if (!clean) return
  const { baseUrl, token } = creds()
  if (!baseUrl) return

  emailBusy = true
  emailBusyLabel = 'Sending reply…'
  statusBanner = null
  emit()
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    }
    if (token) headers['Authorization'] = 'Bearer ' + token
    const res = await fetch(
      `${baseUrl}/api/email/${encodeURIComponent(accountId)}/reply`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          to,
          subject,
          body: clean,
          messageId,
          references,
        }),
      }
    )
    const data = (await res.json()) as { ok?: boolean; error?: string }
    if (res.ok && data.ok) {
      activeMessage = null
      emailCursor = 0
      statusBanner = '✓ Reply sent (with disclaimer + sign-off)'
    } else {
      statusBanner = 'Send failed: ' + String(data.error ?? 'SMTP error').slice(0, 25)
    }
  } catch (err) {
    statusBanner = 'SMTP err: ' + ((err as Error).message || 'network').slice(0, 28)
  } finally {
    emailBusy = false
    emit()
  }
}
