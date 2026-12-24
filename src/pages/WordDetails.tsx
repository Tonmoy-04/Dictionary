import { useLiveQuery } from 'dexie-react-hooks'
import { ArrowLeft, ChevronLeft, ChevronRight, Heart } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { db, setWordStatus, toggleFavorite } from '../database/db'
import type { VocabularyWord } from '../types'

function MeaningStatus({ word }: { word: VocabularyWord }) {
  const meanings = (word.banglaMeanings || []).filter((meaning) => !['বাংলা অর্থ', 'Meaning unavailable', 'N/A', 'NAN', ''].includes(meaning.trim()))
  return meanings.length
    ? <p className="bangla hero-bangla">{meanings.join(', ')}</p>
    : <p className="bangla hero-bangla pending-meaning">বাংলা অর্থ যাচাই করা হচ্ছে</p>
}

export default function WordDetails() {
  const { id } = useParams()
  const navigate = useNavigate()
  const words = useLiveQuery(() => db.vocabulary.orderBy('word').toArray(), []) ?? []
  const record = useLiveQuery(() => id ? db.learning.get(id) : undefined, [id])
  const index = words.findIndex((word) => word.id === id)
  const word = words[index]

  if (!word) return <div className="page"><button className="back-button" onClick={() => navigate(-1)}><ArrowLeft size={18} /> Back</button><p>Word not found.</p></div>

  return (
    <div className="page detail-page">
      <div className="detail-toolbar"><button className="icon-button" onClick={() => navigate(-1)}><ArrowLeft size={20} /></button><button className={`icon-button ${record?.favorite ? 'favorite' : ''}`} onClick={() => toggleFavorite(word.id)}><Heart size={20} fill={record?.favorite ? 'currentColor' : 'none'} /></button></div>
      <section className="word-hero"><span className="difficulty">{word.difficulty}</span><h1>{word.word}</h1><p>{word.pronunciation} · {word.partOfSpeech}</p><MeaningStatus word={word} /></section>
      <section className="detail-card"><h2>Definition</h2><p>{word.definition}</p></section>
      <section className="detail-card"><h2>Example</h2><blockquote>{word.example}<span className="bangla">{word.exampleBangla}</span></blockquote></section>
      <section className="detail-card"><h2>Synonyms & antonyms</h2><div className="chip-section"><div>{word.synonyms.map((item) => <span className="chip teal" key={item}>{item}</span>)}</div><div>{word.antonyms.map((item) => <span className="chip gold" key={item}>{item}</span>)}</div></div></section>
      {word.forms.length > 0 && <section className="detail-card"><h2>Word forms</h2>{word.forms.map((form) => <div className="form-row" key={form.word}><strong>{form.word}</strong><span>{form.partOfSpeech}</span><span className="bangla">{form.banglaMeaning}</span></div>)}</section>}
      <section className="status-card"><h2>Learning status</h2><div className="segmented">{(['New', 'Learning', 'Learned'] as const).map((status) => <button key={status} className={record?.status === status ? 'active' : ''} onClick={() => setWordStatus(word.id, status)}>{status}</button>)}</div></section>
      <nav className="word-navigation"><Link to={index > 0 ? `/word/${words[index - 1].id}` : '#'} className={index === 0 ? 'disabled' : ''}><ChevronLeft size={18} /> Previous</Link><Link to={index < words.length - 1 ? `/word/${words[index + 1].id}` : '#'} className={index === words.length - 1 ? 'disabled' : ''}>Next <ChevronRight size={18} /></Link></nav>
    </div>
  )
}
