import { useMemo, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight, Download, LoaderCircle, Search, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { backupData, db, restoreData, validateBackupData } from '../database/db'
import type { VocabularyWord } from '../types'
import { meaningfulBanglaMeanings } from '../utils/vocabularyQuality'

export default function Dictionary() {
  const words = useLiveQuery(() => db.vocabulary.toArray(), []) ?? []
  const learningRows = useLiveQuery(() => db.learning.toArray(), [])
  const learning = useMemo(() => learningRows ?? [], [learningRows])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const [lookupQuery, setLookupQuery] = useState('')
  const [lookupLoading, setLookupLoading] = useState(false)
  const [lookupMessage, setLookupMessage] = useState('')
  const [lookupResult, setLookupResult] = useState<VocabularyWord | undefined>()
  const [lookupSource, setLookupSource] = useState<'Existing database' | 'Gemini' | 'Cache' | ''>('')

  const statusMap = useMemo(() => new Map(learning.map((item) => [item.wordId, item])), [learning])
  const filtered = words.filter((word) => {
    const record = statusMap.get(word.id)
    const haystack = [word.word, word.partOfSpeech, ...word.banglaMeanings, ...word.synonyms].join(' ').toLowerCase()
    if (query && !haystack.includes(query.toLowerCase())) return false
    if (filter === 'Learned') return record?.status === 'Learned'
    if (filter === 'Learning') return record?.status === 'Learning'
    if (filter === 'Unlearned') return !record || record.status === 'New'
    if (filter === 'Favorites') return record?.favorite
    if (filter === 'BCS') return word.tags.includes('BCS')
    if (filter === 'IELTS') return word.tags.includes('IELTS')
    if (['Beginner', 'Intermediate', 'Advanced'].includes(filter)) return word.difficulty === filter
    return true
  })

  function normalizeLookupWord(value: string) {
    return value.trim().replace(/\s+/g, ' ').toLowerCase()
  }

  async function searchWord(event: FormEvent) {
    event.preventDefault()
    const normalized = normalizeLookupWord(lookupQuery)
    if (!/^[a-z][a-z '-]{1,79}$/i.test(normalized)) {
      setLookupMessage('Enter a valid English word.')
      setLookupResult(undefined)
      return
    }

    setLookupLoading(true)
    setLookupMessage('')
    setLookupSource('')
    setLookupResult(undefined)
    try {
      const existing = words.find((word) => normalizeLookupWord(word.word) === normalized)
      if (existing) {
        setLookupResult(existing)
        setLookupSource('Existing database')
        setLookupMessage('Found in the existing local database. No Gemini request was made.')
        await db.settings.put({ key: 'aiLookupHistory', value: [normalized, ...await db.settings.get('aiLookupHistory').then((item) => Array.isArray(item?.value) ? item.value as string[] : [])].filter((value, index, array) => array.indexOf(value) === index).slice(0, 20) })
        return
      }

      const response = await fetch('/api/dictionary/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ word: lookupQuery.trim() }),
      })
      const contentType = response.headers.get('content-type') || ''
      const payload = contentType.includes('application/json') ? await response.json() : null
      if (!response.ok) throw new Error(payload?.error || 'Dictionary lookup failed')

      const entry = payload.entry as Record<string, unknown>
      const stableId = String(entry.id || `ai-${normalized.replace(/[^a-z0-9]+/g, '-')}`)
      const savedWord: VocabularyWord = {
        id: stableId,
        word: String(entry.word || lookupQuery.trim()),
        pronunciation: String(entry.pronunciation || ''),
        partOfSpeech: String(entry.partOfSpeech),
        banglaMeanings: Array.isArray(entry.banglaMeanings) ? entry.banglaMeanings.map(String) : [],
        banglaExplanation: typeof entry.banglaExplanation === 'string' ? entry.banglaExplanation : '',
        definition: String(entry.definition),
        example: String(entry.example),
        exampleBangla: String(entry.exampleBangla),
        forms: Array.isArray(entry.forms) ? entry.forms as VocabularyWord['forms'] : [],
        synonyms: Array.isArray(entry.synonyms) ? entry.synonyms.map(String) : [],
        antonyms: Array.isArray(entry.antonyms) ? entry.antonyms.map(String) : [],
        tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
        difficulty: entry.difficulty as VocabularyWord['difficulty'],
        category: typeof entry.category === 'string' ? entry.category : undefined,
        aiQuality: typeof entry.aiQuality === 'number' ? entry.aiQuality : undefined,
        source: 'AI Generated',
        generationDate: typeof entry.generationDate === 'string' ? entry.generationDate : undefined,
      }

      await db.transaction('rw', db.vocabulary, db.learning, async () => {
        const existingById = await db.vocabulary.get(savedWord.id)
        if (!existingById) await db.vocabulary.add(savedWord)
      })

      setLookupResult(savedWord)
      setLookupSource(payload.source === 'cache' ? 'Cache' : 'Gemini')
      setLookupMessage(payload.saved ? 'The new word was automatically saved and is now available offline.' : 'The word is available from the dictionary service.')

      const previousSetting = await db.settings.get('aiLookupHistory')
      const previous = Array.isArray(previousSetting?.value) ? previousSetting.value as string[] : []
      await db.settings.put({ key: 'aiLookupHistory', value: [normalized, ...previous].filter((value, index, array) => array.indexOf(value) === index).slice(0, 20) })
    } catch (error) {
      setLookupSource('Gemini')
      setLookupMessage(error instanceof Error ? error.message : 'AI lookup failed')
    } finally {
      setLookupLoading(false)
    }
  }

  async function exportData() {
    const data = await backupData()
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'bcs-vocabulary-backup.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  async function importData(file?: File) {
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      const payload = Array.isArray(data) ? { vocabulary: data } : data
      if (!validateBackupData(payload)) throw new Error('Invalid backup or vocabulary JSON')
      await restoreData(payload)
      window.alert('Vocabulary backup imported successfully. Duplicate IDs were merged.')
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Invalid backup file')
    }
  }

  return (
    <div className="page">
      <header className="page-header"><div><p className="eyebrow">Vocabulary library</p><h1>Dictionary</h1></div><div className="header-actions"><button className="icon-button" onClick={exportData} title="Export backup"><Download size={20} /></button><label className="icon-button" title="Import backup"><Upload size={20} /><input type="file" accept="application/json" onChange={(event) => importData(event.target.files?.[0])} /></label></div></header>
      <form className="search-box lookup-search" onSubmit={searchWord}><Search size={20} /><input value={lookupQuery} onChange={(event) => { setLookupQuery(event.target.value); setQuery(event.target.value) }} placeholder="Search any English word..." enterKeyHint="search" /><button type="submit" disabled={lookupLoading || !lookupQuery.trim()} aria-label="Search word">{lookupLoading ? <LoaderCircle className="spin" size={18} /> : 'Search'}</button></form>
      {lookupMessage && <div className="lookup-message"><strong>{lookupSource && `${lookupSource}: `}</strong>{lookupMessage}</div>}
      {lookupResult && (
        <section className="lookup-result detail-card">
          <div className="section-heading"><div><span className="difficulty">{lookupResult.difficulty}</span><h2>{lookupResult.word}</h2></div><Link to={`/word/${lookupResult.id}`} className="text-link">Open details</Link></div>
          <p>{lookupResult.pronunciation} · {lookupResult.partOfSpeech}</p>
          <p className="bangla daily-bangla">{meaningfulBanglaMeanings(lookupResult.banglaMeanings).join(', ') || 'বাংলা অর্থ যাচাই করা হচ্ছে'}</p>
          <p>{lookupResult.definition}</p>
          {lookupResult.banglaExplanation && <p className="bangla">{lookupResult.banglaExplanation}</p>}
        </section>
      )}
      <div className="filter-row">
        {['All', 'Learned', 'Learning', 'Unlearned', 'Favorites', 'BCS', 'IELTS', 'Beginner', 'Intermediate', 'Advanced'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}
      </div>
      <p className="result-count">{filtered.length} words</p>
      <div className="word-list">
        {filtered.map((word: VocabularyWord) => {
          const record = statusMap.get(word.id)
          const meanings = meaningfulBanglaMeanings(word.banglaMeanings)
          return <Link to={`/word/${word.id}`} className="word-row" key={word.id}><div><div className="word-row-title"><strong>{word.word}</strong><span className={`status-dot ${record?.status?.toLowerCase() ?? 'new'}`} /></div><p className="bangla">{meanings.length ? meanings.join(', ') : 'বাংলা অর্থ যাচাই করা হচ্ছে'}</p><small>{word.partOfSpeech} · {word.difficulty}</small></div><ChevronRight size={18} /></Link>
        })}
      </div>
    </div>
  )
}
