import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { seedIfEmpty } from './database/db'
import { seedVocabulary } from './database/seed'
import { syncAppSettings, syncGeneratedVocabulary, syncLearningQueue, syncTestHistory } from './features/vocabulary/syncGeneratedVocabulary'

seedIfEmpty(seedVocabulary).catch(console.error)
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
