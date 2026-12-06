import { emergencyReleaseAudio } from './audio'

// The Even app can dismiss this WebView without ever unmounting React, so release
// scarce hardware (the G2 BLE mic) from page lifecycle events instead. pagehide
// covers real exits; visibilitychange covers suspend paths that skip pagehide,
// with a 15s grace so a quick app switch does not kill a live caption session.
let hiddenTimer: ReturnType<typeof setTimeout> | null = null

export function installLifecycleTeardown(): void {
  const w = window as Window & { __om3gaTeardownInstalled?: boolean }
  if (w.__om3gaTeardownInstalled) return
  w.__om3gaTeardownInstalled = true

  window.addEventListener('pagehide', () => {
    void emergencyReleaseAudio()
  })

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!hiddenTimer) {
        hiddenTimer = setTimeout(() => {
          hiddenTimer = null
          if (document.hidden) void emergencyReleaseAudio()
        }, 15_000)
      }
    } else if (hiddenTimer) {
      clearTimeout(hiddenTimer)
      hiddenTimer = null
    }
  })
}
