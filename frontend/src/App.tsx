import { Routes, Route } from 'react-router'
import { AppShell, NavHeader } from 'even-toolkit/web'
import { HubCustomizerCard } from './screens/HubCustomizer'
import { AppGlasses } from './glass/AppGlasses'
import { MicConsentModal } from './screens/MicConsentModal'

function Shell() {
  return (
    <AppShell header={<NavHeader title="OM3GA Hub" />}>
      <div className="om3ga-large-ui px-3 pt-2 pb-10 space-y-4">
        <HubCustomizerCard />
      </div>
      <AppGlasses />
      <MicConsentModal />
    </AppShell>
  )
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Shell />} />
      <Route path="/g/*" element={<Shell />} />
    </Routes>
  )
}
