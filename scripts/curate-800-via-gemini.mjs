import fs from 'node:fs/promises'
import wordnetModule from 'wordnet'

const wordnet = wordnetModule
await wordnet.init()

const workerUrl = process.env.BCS_WORKER_URL || 'https://bcs-vocabulary-master.bcsdictionary.workers.dev'
const curationToken = process.env.CURATION_TOKEN
if (!curationToken) throw new Error('CURATION_TOKEN is required')

const existingSource = await fs.readFile('src/database/seed.ts', 'utf8')
const rawMatch = existingSource.match(/const raw = `([\s\S]*?)`\n\nfunction slug/)
const existingWords = rawMatch ? rawMatch[1].trim().split('\n').map((line) => line.split('|')[0]).filter(Boolean) : []

const priorityWords = `ability abolish abstract abundant accelerate accessible accommodate accurate achieve acknowledge adapt adequate administer admirable admit adopt advocate affect allocate ambiguity ample analyze ancestor anticipate appraise appropriate approximate arbitrary assemble assert assess asset assume attain attribute audience authority balance barrier benefit bias capable capacity category cautious cease compensate competent complex concede concise conclude condemn conduct confer consensus consequent conservative consistent constitute constraint consult contemporary context contract contrast contribute controversy conventional conviction cooperate coordinate credible crucial cultivate cumulative current debate decline dedicate demand demonstrate denote derive despair despite determine detrimental devote diminish discipline disclose discriminate dismiss dispute distinct distribute diverse domestic dominant drastic durable eliminate emphasis enable encounter endorse enhance enormous ensure entity equivalent establish estimate ethical evaluate evidence evolve exceed exclude explicit exploit expose external feasible fluctuate foster formulate fragile framework fundamental generate global gradual grant guarantee guideline hamper hazard identify illustrate immense implicit imply impose incentive inclusive incur incorporate indicate individual induce inevitable infer influence infrastructure inherent inhibit initial innovate inspect instance integral integrate integrity intellect intense interpret intervene intricate intrinsic investigate justify latent launch legislation levy liberal likewise literature magnitude maintain majority mandate manipulate mature medium migrate minimal mitigate modern modify monitor motive mutual negligible neutralise nominate notion notwithstanding observe obsolete obtain occupation occur opposite optimum option outcome outlook output overall obscure penetrate perceive persistent perspective phenomenon policy premise preserve prevalent primary priority proceed profound prominent promise proportion prospect protocol provide pursue qualify quantity radical rational react realise reinforce relevant reluctant remarkable remedy remote remove represent require reside resolve resource restore restrain retain reveal revise rigid rival role scenario scholar scope sequence severe simulate solemn substantial substitute sufficient suspect sustain symbol systematic tangible tedious tenacious terminate tolerate transparent trend versatile viable volatile vulnerable warrant wholesome xenophobia yield youthful zenith zest`.split(/\s+/)

const candidateWords = [...new Set([...existingWords, ...priorityWords, ...(wordnet.list ? wordnet.list() : [])])]
  .map((word) => String(word).trim().replace(/\s+/g, ' ').toLowerCase())
  .filter((word) => /^[a-z][a-z '-]{3,14}$/.test(word))
const words = candidateWords.slice(0, 800)
if (words.length < 800) throw new Error(`Only ${words.length} validated candidates are available`)

const categoryAt = (index) => {
  if (index < 240) return 'BCS and competitive examination vocabulary'
  if (index < 440) return 'IELTS Band 7-9 vocabulary'
  if (index < 585) return 'Academic vocabulary'
  if (index < 665) return 'Phrasal verbs, idioms and collocations'
  if (index < 745) return 'Confusing words and precise synonyms'
  return 'Advanced formal English'
}

const accepted = []
const rejected = []
const startBatch = Number(process.env.CURATION_START_BATCH || 0)
const endBatch = Number(process.env.CURATION_END_BATCH || 40)
for (let batchIndex = startBatch, offset = startBatch * 20; batchIndex < endBatch && offset < words.length; batchIndex++, offset += 20) {
  const batch = words.slice(offset, offset + 20).map((word, index) => ({ word, category: categoryAt(offset + index) }))
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 60000)
  let response
  try {
    response = await fetch(`${workerUrl}/api/admin/curate-seed-batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Curation-Token': curationToken },
      body: JSON.stringify({ words: batch.map((item) => item.word), batchIndex }),
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timeout)
    rejected.push({ batchIndex, error: error instanceof Error ? error.message : 'Batch timed out' })
    await new Promise((resolve) => setTimeout(resolve, 750))
    continue
  }
  clearTimeout(timeout)
  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    rejected.push({ batchIndex, error: payload?.error || `HTTP ${response.status}` })
  } else {
    const normalizedEntries = (payload.entries || []).map((entry, index) => ({
      ...entry,
      word: String(entry.word || batch[index]?.word || '').trim(),
      forms: Array.isArray(entry.forms) ? entry.forms.map((form) => typeof form === 'string' ? { word: form, partOfSpeech: '', banglaMeaning: '' } : form) : [],
      category: categoryAt(offset + index),
      source: 'Curated Seed',
    }))
    accepted.push(...normalizedEntries)
  }
  await new Promise((resolve) => setTimeout(resolve, 750))
}

const unique = new Map()
for (const entry of accepted) {
  const normalized = String(entry.word).trim().replace(/\s+/g, ' ').toLowerCase()
  if (!unique.has(normalized)) unique.set(normalized, entry)
}

const entries = [...unique.values()].slice(0, 800)
const categoryDistribution = {}
const alphabetDistribution = {}
for (const entry of entries) {
  categoryDistribution[entry.category] = (categoryDistribution[entry.category] || 0) + 1
  const letter = entry.word[0]?.toUpperCase()
  if (letter) alphabetDistribution[letter] = (alphabetDistribution[letter] || 0) + 1
}

const report = {
  totalSelected: entries.length,
  categoryDistribution,
  alphabeticalDistribution: alphabetDistribution,
  duplicateCount: accepted.length - entries.length,
  missingMeanings: entries.filter((entry) => !entry.banglaMeanings?.length).length,
  questionableSynonyms: entries.filter((entry) => entry.synonyms?.some((synonym) => /\b(p)\b|_/.test(synonym))).length,
  weakExamples: entries.filter((entry) => !entry.example || entry.example.length < 30).length,
  entriesRequiringManualReview: rejected.length,
  batchFailures: rejected,
}

await fs.mkdir('public/data', { recursive: true })
await fs.mkdir('src/data', { recursive: true })
const json = JSON.stringify(entries, null, 2)
await fs.writeFile('public/data/vocabulary-curated-800.json', json, 'utf8')
await fs.writeFile('src/data/vocabulary-curated-800.json', json, 'utf8')
await fs.writeFile('QUALITY_REPORT.md', `# Vocabulary Quality Report\n\n${JSON.stringify(report, null, 2)}\n`, 'utf8')

console.log(JSON.stringify(report, null, 2))
