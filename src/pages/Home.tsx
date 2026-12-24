import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowRight, BookOpenCheck, Bookmark, GraduationCap, Play } from 'lucide-react'
import { Link } from 'react-router-dom'
import { db } from '../database/db'
import { meaningfulBanglaMeanings } from '../utils/vocabularyQuality'

export default function Home() {
  const words = useLiveQuery(() => db.vocabulary.toArray(), []) ?? []
  const learning = useLiveQuery(() => db.learning.toArray(), []) ?? []
  const tests = useLiveQuery(() => db.tests.toArray(), []) ?? []
  const learned = learning.filter((item) => item.status === 'Learned').length
  const learningCount = learning.filter((item) => item.status === 'Learning').length
  const completion = words.length ? Math.round((learned / words.length) * 100) : 0
  const [weekly, setWeekly] = useState({ target: 300, published: 0, remaining: 300 })
  useEffect(() => {
    fetch('/api/ai/status').then((response) => response.ok ? response.json() : null).then((status) => {
      if (status) {
        const target = Number(status.target || 300)
        const published = Number(status.published || 0)
        setWeekly({ target, published, remaining: Math.max(0, target - published) })
      }
    }).catch(() => undefined)
  }, [])
  const dayIndex = words.length ? 0 : 0
  const featured = words[dayIndex]

  return (
    <div className="page home-page">
      <header className="welcome">
        <div>
          <p className="eyebrow">Your vocabulary journey</p>
          <h1>Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'}!</h1>
        </div>
        <div className="streak"><span>{learningCount ? '🔥' : '○'}</span><strong>{tests.length ? 'Active' : 'Start'}</strong></div>
      </header>

      <section className="stat-grid">
        <div className="stat-card"><span>Total vocabulary</span><strong>{words.length}</strong></div>
        <div className="stat-card teal"><span>Learned</span><strong>{learned}</strong></div>
        <div className="stat-card gold"><span>Remaining</span><strong>{words.length - learned}</strong></div>
        <div className="stat-card navy"><span>Completion</span><strong>{completion}%</strong></div>
      </section>

      {featured && (
        <section className="daily-card">
          <div className="daily-heading"><div><span className="eyebrow">Daily word</span><h2>{featured.word}</h2></div><span className="difficulty">{featured.difficulty}</span></div>
          <p className="pronunciation">{featured.pronunciation} · {featured.partOfSpeech}</p>
          <p className="bangla daily-bangla">{meaningfulBanglaMeanings(featured.banglaMeanings).join(', ') || 'বাংলা অর্থ যাচাই করা হচ্ছে'}</p>
          <p className="definition">{featured.definition}</p>
          <blockquote>{featured.example}<span className="bangla">{featured.exampleBangla}</span></blockquote>
          <Link className="text-link" to={`/word/${featured.id}`}>View full details <ArrowRight size={16} /></Link>
        </section>
      )}

      <section>
        <div className="section-heading"><h2>Quick actions</h2></div>
        <div className="action-grid">
          <Link to="/dictionary" className="action-card"><span className="icon-box"><Play size={20} /></span><div><strong>Start learning</strong><small>Continue your list</small></div></Link>
          <Link to="/dictionary" className="action-card"><span className="icon-box blue"><BookOpenCheck size={20} /></span><div><strong>Dictionary</strong><small>Browse all words</small></div></Link>
          <Link to="/test" className="action-card"><span className="icon-box gold"><GraduationCap size={20} /></span><div><strong>BCS test</strong><small>Exam preparation</small></div></Link>
          <Link to="/test" className="action-card"><span className="icon-box teal"><Bookmark size={20} /></span><div><strong>IELTS test</strong><small>Advanced contexts</small></div></Link>
        </div>
      </section>

      <section className="progress-card weekly-card">
        <div className="section-heading"><h2>Weekly vocabulary goal</h2><span>{weekly.published}/{weekly.target}</span></div>
        <div className="progress-track"><div style={{ width: `${weekly.target ? Math.min(100, (weekly.published / weekly.target) * 100) : 0}%` }} /></div>
        <div className="progress-meta"><span>{weekly.remaining} remaining</span><Link to="/dictionary">Continue learning</Link></div>
      </section>

      <section className="progress-card">
        <div className="section-heading"><h2>Learning progress</h2><span>{completion}%</span></div>
        <div className="progress-track"><div style={{ width: `${completion}%` }} /></div>
        <div className="progress-meta"><span>{learned} learned</span><span>{words.length - learned} remaining</span></div>
      </section>
    </div>
  )
}
