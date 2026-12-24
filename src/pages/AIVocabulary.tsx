import { useEffect, useState } from 'react'
import { RefreshCw, Sparkles, Zap } from 'lucide-react'
import { syncGeneratedVocabulary, syncLearningQueue } from '../features/vocabulary/syncGeneratedVocabulary'

interface Status {
  weekId: string
  target: number
  status: string
  generated: number
  validated: number
  published: number
  rejected: number
  duplicate: number
  failed: number
  costUsd: number
  lastGenerationDate: string | null
  nextScheduledRun: string | null
  promptTokens: number
  outputTokens: number
  totalTokens: number
  quotaState: string
  provider: string
  alphabeticalCoverage: Record<string, number>
  categoryCoverage: Record<string, number>
  fourWeekAlphabeticalCoverage: Record<string, number>
  lookupUsage: { requests: number; cache_hits: number; successes: number; saved: number; prompt_tokens: number; output_tokens: number; total_tokens: number; estimated_cost_usd: number }
}

interface HistoryItem {
  id: string
  week_id: string
  status: string
  published: number
  target: number
  started_at: string
  completed_at: string | null
  shortfall?: number
}

export default function AIVocabulary() {
  const [status, setStatus] = useState<Status>()
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [settings, setSettings] = useState<{ model: string; batchSize: number; targets: Record<string, number> }>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [syncResult, setSyncResult] = useState('')
  const [selectedLetter, setSelectedLetter] = useState('A')
  const [letterEntries, setLetterEntries] = useState<Array<{ id: string; word: string }>>([])

  async function load() {
    setError('')
    try {
      const [statusResponse, historyResponse, settingsResponse] = await Promise.all([
        fetch('/api/ai/status'), fetch('/api/ai/history'), fetch('/api/ai/settings'),
      ])
      if (!statusResponse.ok || !historyResponse.ok || !settingsResponse.ok) throw new Error('Backend data is unavailable')
      setStatus(await statusResponse.json())
      setHistory((await historyResponse.json()).history ?? [])
      setSettings(await settingsResponse.json())
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load AI status')
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => load())
    void syncGeneratedVocabulary().then((result) => setSyncResult(`${result.synced} new entries synchronized`)).catch((syncError) => setSyncResult(syncError.message))
    const synchronize = () => {
      void syncGeneratedVocabulary()
      void syncLearningQueue()
    }
    window.addEventListener('online', synchronize)
    return () => window.removeEventListener('online', synchronize)
  }, [])

  async function runNow() {
    const secret = window.prompt('Enter the administrator secret')
    if (!secret) return
    sessionStorage.setItem('aiAdminSecret', secret)
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/admin/generate', { method: 'POST', headers: { 'X-Admin-Secret': secret } })
      if (!response.ok) throw new Error((await response.json()).error || 'Generation request failed')
      await load()
      await syncGeneratedVocabulary()
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : 'Generation request failed')
    } finally {
      setBusy(false)
    }
  }

  const remaining = status ? Math.max(0, status.target - status.published) : 300
  async function inspectLetter(letter: string) {
    setSelectedLetter(letter)
    try {
      const response = await fetch(`/api/vocabulary/by-letter/${letter}?limit=100`)
      if (!response.ok) throw new Error('Letter inspection unavailable')
      setLetterEntries((await response.json()).entries ?? [])
    } catch {
      setLetterEntries([])
    }
  }

  return (
    <div className="page">
      <header className="page-header"><div><p className="eyebrow">Backend generator</p><h1>AI Vocabulary</h1></div><button className="icon-button" onClick={() => void load()} title="Refresh"><RefreshCw size={18} /></button></header>
      {error && <div className="warning-box">{error}</div>}
      {syncResult && <p className="result-count">{syncResult}</p>}
      <section className="stat-grid">
        <div className="stat-card"><span>Weekly target</span><strong>{status?.target ?? 300}</strong></div>
        <div className="stat-card teal"><span>Published</span><strong>{status?.published ?? 0}</strong></div>
        <div className="stat-card gold"><span>Remaining</span><strong>{remaining}</strong></div>
        <div className="stat-card navy"><span>Status</span><strong>{status?.status ?? 'Loading'}</strong></div>
      </section>
      <section className="detail-card"><div className="section-heading"><h2>Weekly generation</h2><Sparkles size={18} /></div><div className="analytics-list"><div><span>Generated</span><strong>{status?.generated ?? 0}</strong></div><div><span>Validated</span><strong>{status?.validated ?? 0}</strong></div><div><span>Rejected</span><strong>{status?.rejected ?? 0}</strong></div><div><span>Duplicate</span><strong>{status?.duplicate ?? 0}</strong></div><div><span>Failed batches</span><strong>{status?.failed ?? 0}</strong></div><div><span>Recorded cost</span><strong>${(status?.costUsd ?? 0).toFixed(4)}</strong></div></div></section>
      <section className="detail-card"><h2>Gemini usage</h2><div className="analytics-list"><div><span>Provider</span><strong>{status?.provider ?? 'Gemini'}</strong></div><div><span>Prompt tokens</span><strong>{status?.promptTokens ?? 0}</strong></div><div><span>Output tokens</span><strong>{status?.outputTokens ?? 0}</strong></div><div><span>Total tokens</span><strong>{status?.totalTokens ?? 0}</strong></div><div><span>Estimated expenditure</span><strong>${(status?.costUsd ?? 0).toFixed(4)}</strong></div><div><span>Quota state</span><strong>{status?.quotaState ?? 'ok'}</strong></div></div></section>
      <section className="detail-card"><h2>A-Z coverage</h2><div className="alphabet-grid">{'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) => <button key={letter} className={selectedLetter === letter ? 'active' : ''} onClick={() => void inspectLetter(letter)}>{letter}<small>{status?.alphabeticalCoverage?.[letter] ?? 0}</small></button>)}</div><p className="result-count">Selected: {selectedLetter}</p><div className="chip-section">{letterEntries.slice(0, 20).map((entry) => <span className="chip teal" key={entry.id}>{entry.word}</span>)}</div></section>
      <section className="detail-card"><h2>Four-week alphabetical coverage</h2><div className="alphabet-grid">{'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((letter) => <span key={letter}><strong>{letter}</strong><small>{status?.fourWeekAlphabeticalCoverage?.[letter] ?? 0}</small></span>)}</div></section>
      <section className="detail-card"><h2>Dictionary lookup usage</h2><div className="analytics-list"><div><span>Requests</span><strong>{status?.lookupUsage?.requests ?? 0}</strong></div><div><span>Cache hits</span><strong>{status?.lookupUsage?.cache_hits ?? 0}</strong></div><div><span>Saved lookups</span><strong>{status?.lookupUsage?.saved ?? 0}</strong></div><div><span>Lookup tokens</span><strong>{status?.lookupUsage?.total_tokens ?? 0}</strong></div><div><span>Lookup estimated cost</span><strong>${Number(status?.lookupUsage?.estimated_cost_usd ?? 0).toFixed(4)}</strong></div></div></section>
      <section className="detail-card"><h2>Category coverage</h2>{status?.categoryCoverage ? Object.entries(status.categoryCoverage).map(([category, count]) => <div className="analytics-list" key={category}><div><span>{category}</span><strong>{count}</strong></div></div>) : <p>No coverage recorded.</p>}</section>
      <section className="detail-card"><h2>Schedule</h2><div className="analytics-list"><div><span>Last generation</span><strong>{status?.lastGenerationDate ? new Date(status.lastGenerationDate).toLocaleString() : 'Never'}</strong></div><div><span>Next scheduled run</span><strong>{status?.nextScheduledRun ? new Date(status.nextScheduledRun).toLocaleString() : 'Cloudflare Cron · Sunday 03:00 UTC'}</strong></div><div><span>Model</span><strong>{settings?.model ?? 'Server configured'}</strong></div></div></section>
      <section className="detail-card"><h2>Category targets</h2>{settings?.targets ? Object.entries(settings.targets).map(([category, target]) => <div className="analytics-list" key={category}><div><span>{category}</span><strong>{target}</strong></div></div>) : <p>Configured on the backend.</p>}</section>
      <section className="detail-card"><h2>Generation history</h2>{history.length ? history.map((item) => <div className="review-row" key={item.id}><span className={item.status === 'completed' ? 'correct' : 'wrong'}>{item.status}</span><div><strong>{item.week_id || item.id}</strong><p>{item.published} published · target {item.target}</p></div></div>) : <p>No generation jobs yet.</p>}</section>
      <button className="primary-button" disabled={busy} onClick={() => void runNow()}><Zap size={18} /> {busy ? 'Running generation...' : 'Run Generation Now'}</button>
    </div>
  )
}
