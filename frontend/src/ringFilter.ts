import { EvenAppBridge, EventSourceType, type EvenHubEvent } from '@evenrealities/even_hub_sdk'
import { getHubPrefs } from './hubConfig'

let installed = false

function isRingSource(raw: unknown): boolean {
  if (raw === EventSourceType.TOUCH_EVENT_FROM_RING || raw === 2) return true
  if (typeof raw === 'string') {
    const up = raw.toUpperCase()
    return up === 'TOUCH_EVENT_FROM_RING' || up === 'RING'
  }
  return false
}

function isRingEvent(event: EvenHubEvent | null | undefined): boolean {
  if (!event || event.audioEvent) return false
  const sysSrc = event.sysEvent?.eventSource
  const textSrc = (event.textEvent as unknown as Record<string, unknown> | undefined)?.eventSource
  const listSrc = (event.listEvent as unknown as Record<string, unknown> | undefined)?.eventSource
  const jsonSrc = (event.jsonData as Record<string, unknown> | undefined)?.eventSource
  return isRingSource(sysSrc) || isRingSource(textSrc) || isRingSource(listSrc) || isRingSource(jsonSrc)
}

export function installRingEventFilter(): void {
  if (installed) return
  installed = true
  const proto = EvenAppBridge?.prototype
  if (!proto || typeof proto.onEvenHubEvent !== 'function') return
  const orig = proto.onEvenHubEvent
  proto.onEvenHubEvent = function patchedOnEvenHubEvent(
    callback: (event: EvenHubEvent) => void
  ): () => void {
    return orig.call(this, (event: EvenHubEvent) => {
      if (!getHubPrefs().ringTapsEnabled && isRingEvent(event)) {
        return
      }
      callback(event)
    })
  }
}
