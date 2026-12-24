import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Clock3, RotateCcw } from 'lucide-react'
import { db } from '../database/db'
import type { TestAnswer, TestHistory, VocabularyWord } from '../types'
import { meaningfulBanglaMeanings } from '../utils/vocabularyQuality'

type Mode = 'Practice' | 'BCS' | 'IELTS'

function shuffle<T>(items: T[]) {
  return [...items].sort(() => Math.random() - 0.5)
}

function optionsFor(word: VocabularyWord, words: VocabularyWord[], field: 'bangla' | 'synonym' | 'antonym') {
  const correct = field === 'bangla' ? word.banglaMeanings[0] : field === 'synonym' ? word.synonyms[0] : word.antonyms[0]
  if (!correct) return [word.word]
  const pool = words.flatMap((item) => field === 'bangla' ? item.banglaMeanings : field === 'synonym' ? item.synonyms : item.antonyms).filter((item, index, all) => item && item !== correct && all.indexOf(item) === index)
  return shuffle([correct, ...shuffle(pool).slice(0, 3)])
}

export default function Test() {
  const wordRows = useLiveQuery(() => db.vocabulary.toArray(), [])
  const learningRows = useLiveQuery(() => db.learning.toArray(), [])
  const words = useMemo(() => wordRows ?? [], [wordRows])
  const learning = useMemo(() => learningRows ?? [], [learningRows])
  const learnedIds = useMemo(() => new Set(learning.filter((item) => item.status === 'Learned').map((item) => item.wordId)), [learning])
  const [mode, setMode] = useState<Mode>('Practice')
  const [count, setCount] = useState(10)
  const [started, setStarted] = useState(false)
  const [current, setCurrent] = useState(0)
  const [answers, setAnswers] = useState<TestAnswer[]>([])
  const [selected, setSelected] = useState<string>()
  const [feedback, setFeedback] = useState<'correct' | 'incorrect' | undefined>()
  const [result, setResult] = useState<TestHistory | undefined>()
  const [remainingSeconds, setRemainingSeconds] = useState(600)

  const pool = useMemo(() => {
    if (mode === 'IELTS') return words.filter((word) => learnedIds.has(word.id))
    if (mode === 'Practice') return words
    return words
  }, [mode, words, learnedIds])

  const questions = useMemo(() => {
    const source = shuffle(pool).slice(0, Math.min(count, pool.length))
    return source.map((word, index) => {
      let field: 'bangla' | 'synonym' | 'antonym'
      if (mode === 'IELTS') field = index % 3 === 0 ? 'synonym' : index % 3 === 1 ? 'antonym' : 'bangla'
      else if (mode === 'BCS') field = index % 3 === 0 ? 'synonym' : index % 3 === 1 ? 'antonym' : 'bangla'
      else field = (['bangla', 'synonym', 'antonym'] as const)[index % 3]
      const banglaAnswer = meaningfulBanglaMeanings(word.banglaMeanings)[0]
      const options = field === 'bangla' && !banglaAnswer ? [word.word, ...shuffle(pool.map((item) => meaningfulBanglaMeanings(item.banglaMeanings)[0]).filter((value): value is string => Boolean(value))).slice(0, 3)] : optionsFor(word, pool, field)
      const correctAnswer = field === 'bangla' ? (banglaAnswer || word.word) : field === 'synonym' ? word.synonyms[0] : word.antonyms[0] || word.word
      const prefix = mode === 'IELTS' ? 'Academic context: choose the best ' + (field === 'bangla' ? 'meaning' : field) + ' for' : field === 'bangla' ? 'Choose the Bangla meaning of' : `Choose the ${field}`
      return { word, question: `${prefix} “${word.word}”`, options, correctAnswer }
    })
  }, [pool, count, mode])

  async function finish(finalAnswers: TestAnswer[]) {
    const answeredByWord = new Map(finalAnswers.map((answer) => [answer.wordId, answer]))
    const normalizedAnswers: TestAnswer[] = questions.map((question) => answeredByWord.get(question.word.id) ?? {
      wordId: question.word.id,
      question: question.question,
      options: question.options,
      selected: undefined,
      correctAnswer: question.correctAnswer,
      isCorrect: false,
    })
    const correct = normalizedAnswers.filter((answer) => answer.isCorrect).length
    const incorrect = normalizedAnswers.filter((answer) => answer.selected && !answer.isCorrect).length
    const unanswered = normalizedAnswers.filter((answer) => !answer.selected).length
    const score = mode === 'BCS' ? correct - incorrect * 0.5 : correct
    const maxScore = mode === 'BCS' ? questions.length : questions.length
    const timeConsumed = mode === 'BCS' ? 600 - remainingSeconds : 0
    const record: TestHistory = { mode, completedAt: Date.now(), total: questions.length, correct, incorrect, unanswered, score, maxScore, timeConsumed, answers: normalizedAnswers }
    await db.tests.add(record)
    setResult(record)
  }

  function submitAnswer() {
    if (!selected) return
    const question = questions[current]
    if (!question) return
    const isCorrect = selected === question.correctAnswer
    setFeedback(isCorrect ? 'correct' : 'incorrect')
    setAnswers((existing) => [...existing, { wordId: question.word.id, question: question.question, options: question.options, selected, correctAnswer: question.correctAnswer, isCorrect }])
  }

  async function nextAnswer() {
    const next = current + 1
    if (next >= questions.length) {
      const latest = [...answers]
      await finish(latest)
      setStarted(false)
    } else {
      setCurrent(next)
      setSelected(undefined)
      setFeedback(undefined)
    }
  }

  const expireExam = useEffectEvent(() => {
    void finish(answers)
    setStarted(false)
  })

  useEffect(() => {
    if (!started || mode !== 'BCS') return
    const timer = window.setInterval(() => {
      if (remainingSeconds <= 1) {
        window.clearInterval(timer)
        expireExam()
      } else {
        setRemainingSeconds((value) => Math.max(0, value - 1))
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [started, mode, remainingSeconds])

  function start() {
    setResult(undefined)
    setCurrent(0)
    setAnswers([])
    setSelected(undefined)
    setFeedback(undefined)
    setRemainingSeconds(mode === 'BCS' ? 600 : 0)
    setStarted(true)
  }

  async function skipQuestion() {
    const question = questions[current]
    if (!question) return
    const unanswered: TestAnswer = {
      wordId: question.word.id,
      question: question.question,
      options: question.options,
      selected: undefined,
      correctAnswer: question.correctAnswer,
      isCorrect: false,
    }
    const latest = [...answers.filter((answer) => answer.wordId !== question.word.id), unanswered]
    setAnswers(latest)
    if (current + 1 >= questions.length) {
      await finish(latest)
      setStarted(false)
    } else {
      setCurrent((value) => value + 1)
      setSelected(undefined)
      setFeedback(undefined)
    }
  }

  const insufficientIELTS = mode === 'IELTS' && pool.length < 5

  if (result) {
    const percentage = result.maxScore ? Math.round((result.score / result.maxScore) * 100) : 0
    return <div className="page"><header className="page-header"><div><p className="eyebrow">Test report</p><h1>{result.mode} result</h1></div></header><section className="score-card"><div className="score-ring" style={{ '--score': `${Math.max(0, percentage)}%` } as React.CSSProperties}><strong>{percentage}%</strong></div><p>{result.score} marks</p></section><div className="stat-grid"><div className="stat-card"><span>Correct</span><strong>{result.correct}</strong></div><div className="stat-card teal"><span>Incorrect</span><strong>{result.incorrect}</strong></div><div className="stat-card gold"><span>Unanswered</span><strong>{result.unanswered}</strong></div></div><section className="detail-card"><h2>Answer review</h2>{result.answers.map((answer) => <div className="review-row" key={answer.wordId}><span className={answer.isCorrect ? 'correct' : 'wrong'}>{answer.isCorrect ? 'Correct' : 'Review'}</span><div><strong>{answer.question}</strong><p>Correct answer: {answer.correctAnswer}</p></div></div>)}</section><button className="primary-button" onClick={() => setResult(undefined)}><RotateCcw size={18} /> Try another test</button></div>
  }

  if (started && questions[current]) {
    const question = questions[current]
    return <div className="page test-page"><header className="test-toolbar"><button className="back-button" onClick={() => setStarted(false)}>Exit</button><span>{current + 1} / {questions.length}</span>{mode === 'BCS' && <span className="exam-time"><Clock3 size={18} /> {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')}</span>}</header><div className="progress-track"><div style={{ width: `${((current + 1) / questions.length) * 100}%` }} /></div><section className="question-card"><span className="eyebrow">{mode} · Question {current + 1}</span><h2>{question.question}</h2><div className="option-list">{question.options.map((option) => <button key={option} className={`${selected === option ? 'selected' : ''} ${feedback && option === question.correctAnswer ? 'correct' : ''} ${feedback === 'incorrect' && selected === option ? 'wrong' : ''}`} onClick={() => !feedback && setSelected(option)}>{option}</button>)}</div>{feedback && <div className={`feedback ${feedback}`}><strong>{feedback === 'correct' ? 'Correct answer' : 'Not quite'}</strong><p>{question.word.definition}</p></div>}</section>{!feedback ? <><button className="primary-button" disabled={!selected} onClick={submitAnswer}>Submit answer</button>{mode === 'BCS' && <button className="secondary-button" onClick={() => void skipQuestion()}>Skip unanswered</button>}</> : <button className="primary-button" onClick={nextAnswer}>{current + 1 === questions.length ? 'View result' : 'Next question'}</button>}</div>
  }

  return <div className="page"><header className="page-header"><div><p className="eyebrow">Choose a mode</p><h1>Tests</h1></div></header><div className="mode-tabs">{(['Practice', 'BCS', 'IELTS'] as const).map((item) => <button key={item} className={mode === item ? 'active' : ''} onClick={() => setMode(item)}>{item}</button>)}</div><section className="test-config"><h2>{mode === 'Practice' ? 'Daily practice' : mode === 'BCS' ? 'BCS exam simulation' : 'Advanced IELTS'}</h2><p>{mode === 'Practice' ? 'Build recall with instant feedback and retry support.' : mode === 'BCS' ? 'Timed exam format with 20 questions and negative marking.' : 'Only previously learned words appear in challenging academic contexts.'}</p>{mode === 'BCS' && <div className="info-row"><span>Duration</span><strong>10 minutes</strong></div>}<label>Number of questions<select value={count} onChange={(event) => setCount(Number(event.target.value))}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select></label>{mode === 'BCS' && <div className="info-row"><span>Scoring</span><strong>+1 correct · -0.50 incorrect</strong></div>}</section>{insufficientIELTS ? <div className="warning-box">Learn at least 5 vocabulary words to unlock the IELTS mode. Currently learned: {pool.length}.</div> : <button className="primary-button" disabled={pool.length === 0} onClick={start}>Start {mode} test</button>}</div>
}
