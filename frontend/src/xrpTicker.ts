import { startCryptoPolling } from './cryptoClient'

export function startTickerPolling(onUpdate?: () => void): () => void {
  return startCryptoPolling(onUpdate)
}

export function formatTicker(): string {
  return ''
}
