import { emergencyReleaseAudio } from './audio'

// The Even app can dismiss this WebView without unmounting React, so release
// the G2 BLE mic on pagehide (actual WebView dismissal) while allowing
// background voice wake and ClearVoice to stay active when the phone locks.
export function installLifecycleTeardown(): void {
  const w = window as Window & { __om3gaTeardownInstalled?: boolean }
  if (w.__om3gaTeardownInstalled) return
  w.__om3gaTeardownInstalled = true

  window.addEventListener('pagehide', () => {
    void emergencyReleaseAudio()
  })
}
