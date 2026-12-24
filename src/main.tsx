import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { mergeSeedVocabulary } from './database/db'
import { syncAppSettings, syncGeneratedVocabulary, syncLearningQueue, syncTestHistory } from './features/vocabulary/syncGeneratedVocabulary'

fetch('/data/vocabulary-1000.json').then((response) => response.ok ? response.json() : []).then((entries) => {
  if (Array.isArray(entries)) mergeSeedVocabulary(entries as never[]).catch(console.error)
}).catch(console.error)
syncGeneratedVocabulary().catch(console.error)
syncLearningQueue().catch(console.error)
syncTestHistory().catch(console.error)
syncAppSettings().catch(console.error)
window.addEventListener('online', () => {
  syncGeneratedVocabulary().catch(console.error)
  syncLearningQueue().catch(console.error)
  syncTestHistory().catch(console.error)
  syncAppSettings().catch(console.error)
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
