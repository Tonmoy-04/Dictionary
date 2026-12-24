import { useLiveQuery } from 'dexie-react-hooks'
import { BarChart3, Download, RotateCcw, Sparkles, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { backupData, db, resetProgress, restoreData, validateBackupData } from '../database/db'

export default function Profile() {
  const words = useLiveQuery(() => db.vocabulary.toArray(), []) ?? []
  const learning = useLiveQuery(() => db.learning.toArray(), []) ?? []
  const tests = useLiveQuery(() => db.tests.orderBy('completedAt').reverse().toArray(), []) ?? []
  const searchHistorySetting = useLiveQuery(() => db.settings.get('aiLookupHistory'))
  const searchHistory = Array.isArray(searchHistorySetting?.value) ? searchHistorySetting.value as string[] : []
  const learned = learning.filter((item) => item.status === 'Learned').length
  const learningCount = learning.filter((item) => item.status === 'Learning').length
  const newCount = words.length - learned - learningCount
  const favorites = learning.filter((item) => item.favorite).length
  const bcsScores = tests.filter((item) => item.mode === 'BCS')
  const ieltsScores = tests.filter((item) => item.mode === 'IELTS')
  const average = tests.length ? tests.reduce((sum, item) => sum + item.score, 0) / tests.length : 0
  const bestBCS = bcsScores.length ? Math.max(...bcsScores.map((item) => item.score)) : 0
  const chartData = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => ({ day, words: learning.filter((item) => item.updatedAt && new Date(item.updatedAt).getDay() === (index + 1) % 7).length }))

  async function exportData() {
    const data = await backupData()
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'bcs-vocabulary-progress.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importData(file?: File) {
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      if (!validateBackupData(data)) throw new Error('Invalid backup')
      await restoreData(data)
      window.alert('Backup restored successfully.')
    } catch {
      window.alert('The backup file is invalid.')
    }
  }

  return <div className="page"><header className="profile-header"><div className="avatar">ব</div><div><p className="eyebrow">Learning profile</p><h1>My progress</h1></div></header><section className="stat-grid profile-stats"><div className="stat-card"><span>Vocabulary</span><strong>{words.length}</strong></div><div className="stat-card teal"><span>Learned</span><strong>{learned}</strong></div><div className="stat-card gold"><span>Learning</span><strong>{learningCount}</strong></div><div className="stat-card navy"><span>New</span><strong>{newCount}</strong></div></section><section className="detail-card"><div className="section-heading"><h2>Weekly activity</h2><BarChart3 size={18} /></div><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3" vertical={false} /><XAxis dataKey="day" tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} /><Tooltip /><Bar dataKey="words" fill="#1f8a91" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div></section><section className="detail-card"><h2>Test analytics</h2><div className="analytics-list"><div><span>Tests completed</span><strong>{tests.length}</strong></div><div><span>Average score</span><strong>{average.toFixed(1)}</strong></div><div><span>Best BCS score</span><strong>{bestBCS}</strong></div><div><span>IELTS tests</span><strong>{ieltsScores.length}</strong></div><div><span>Favorite words</span><strong>{favorites}</strong></div></div></section><section className="detail-card"><h2>Recent dictionary searches</h2>{searchHistory.length ? <div className="chip-section">{searchHistory.slice(0, 12).map((word) => <Link className="chip teal" key={word} to="/dictionary">{word}</Link>)}</div> : <p>No recent searches.</p>}</section><section className="profile-actions"><button onClick={exportData}><Download size={18} /> Export backup</button><label><Upload size={18} /> Restore backup<input type="file" accept="application/json" onChange={(event) => importData(event.target.files?.[0])} /></label><button className="danger" onClick={async () => { if (window.confirm('Reset learning status and test history? Vocabulary will remain.')) await resetProgress() }}><RotateCcw size={18} /> Reset progress</button></section><Link className="primary-button" to="/ai-vocabulary"><Sparkles size={18} /> AI Vocabulary</Link></div>
}
