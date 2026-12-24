import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { BottomNav } from './components/layout/BottomNav'
import Home from './pages/Home'
import Dictionary from './pages/Dictionary'
import WordDetails from './pages/WordDetails'
import Test from './pages/Test'
import Profile from './pages/Profile'
import { InstallAndOffline } from './components/common/InstallAndOffline'
import AIVocabulary from './pages/AIVocabulary'

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-shell">
        <InstallAndOffline />
        <main className="app-content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/dictionary" element={<Dictionary />} />
            <Route path="/word/:id" element={<WordDetails />} />
            <Route path="/test" element={<Test />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/ai-vocabulary" element={<AIVocabulary />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <BottomNav />
      </div>
    </BrowserRouter>
  )
}
