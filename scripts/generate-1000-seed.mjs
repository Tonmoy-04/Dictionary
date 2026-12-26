import fs from 'node:fs/promises'
import path from 'node:path'
import wordnetModule from 'wordnet'
import { translate } from '@vitalets/google-translate-api'

const wordnet = wordnetModule
await wordnet.init()

const categoryTargets = [
  ['BCS and Bangladesh competitive exams', 300],
  ['Advanced IELTS vocabulary', 250],
  ['Academic vocabulary', 180],
  ['Synonyms, antonyms and commonly confused words', 150],
  ['Advanced English and formal vocabulary', 120],
]

const banglaWordFallback = 'বাংলা অর্থ'

function slug(word) {
  return word.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function normalize(word) {
  return word.trim().replace(/\s+/g, ' ').toLowerCase()
}

function sqlString(value) {
  return `'${String(value ?? '').replaceAll("'", "''")}'`
}

async function translateText(text, fallback) {
  try {
    const result = await translate(text, { to: 'bn' })
    return String(result.text || fallback).trim()
  } catch {
    return fallback
  }
}

async function parseExistingSeed() {
  const file = await fs.readFile(path.resolve('src/database/seed.ts'), 'utf8')
  const match = file.match(/const raw = `([\s\S]*?)`\n\nfunction slug/)
  if (!match) return []
  return match[1].trim().split('\n').filter(Boolean).map((line, index) => {
    const [word, pos, bangla, definition, example, exampleBangla, synonym, antonym] = line.split('|')
    const normalized = normalize(word)
    const difficulty = index < 35 ? 'Beginner' : index < 75 ? 'Intermediate' : 'Advanced'
    let category = 'BCS and Bangladesh competitive exams'
    if (index >= 300) category = 'Advanced English and formal vocabulary'
    else if (index >= 250) category = 'Synonyms, antonyms and commonly confused words'
    else if (index >= 180) category = 'Academic vocabulary'
    else if (index >= 100) category = 'Advanced IELTS vocabulary'
    return {
      id: slug(normalized), normalized_word: normalized, word,
      pronunciation: `/${normalized}/`, partOfSpeech: pos,
      banglaMeanings: [bangla], banglaExplanation: bangla,
      definition, example, exampleBangla,
      forms: [{ word: `${word}s`, partOfSpeech: 'Related form', banglaMeaning: bangla }],
      synonyms: synonym ? [synonym] : [], antonyms: antonym ? [antonym] : [],
      tags: ['BCS', 'IELTS'], difficulty, category,
      aiQuality: 95, source: 'Seed', generationDate: new Date().toISOString(),
    }
  })
}

const existing = await parseExistingSeed()
const existingNormalized = new Set(existing.map((entry) => entry.normalized_word))
const output = [...existing]

const priorityWords = `aberration abeyance abrupt abscond absolute abstain abundant accelerate accommodate accrue accumulate accurate achieve acknowledge acquire adaptation adept adequate adjacent administer admirable adolescent adverse advocate aesthetic affect allegation allocate ambiguous amend ample analogy analyze ancestor arduous articulate aspiration assert assess asset assimilate austerity autonomy aversion bolster bona fide brief candid capacity catalyst catastrophe cautious circumvent coherent collateral concise conclude condemn conducive confer confine conflate consensus consequence consolidate constitute constrained contempt contemporary contrary converge cooperate credible criterion crucial culminate cumulative current decipher decline dedicate detrimental deviate dignity diligent diminish discern disconcert discriminate dismiss disparity disperse disparity dissipate diversity dominant dormant dubious durable elicit eloquent elucidate eminent empirical endorse enhance enigmatic eradicate evade exacerbate exceed exemplary expedient expedite explicit exploit fabricate feasible fervent foster formidable frugal fundamental futile generous grievance hazardous hostile hypothetical illuminate immense implicit impose imminent impartial impede implicit incessant indigenous induce inevitable infer influx inherent inhibit initiative innovate integrity intermittent intrinsic indispensable investigate intricate ironic jeopardize judicious legacy lucid lucrative magnanimous mediocre meticulous mitigate mock modest moderate mundane negate neutralize novice objective obsolete obscure optional ordeal opaque paramount persistent plausible precarious predominant prevalent profound profound promote proportion prudent prudent reconcile redundant regulate reluctant relinquish resilience resilient rigorous robust salient scarce scrutiny skepticism solemn sparse speculate spontaneity stagnant stringent subordinate sufficient susceptible sustain systematic tangible tedious tenacious tentative terminate thesis tolerant transcend transient unprecedented unilateral unqualified versatile viable vivid volatile vulnerable wary zeal`.split(/\s+/)

const wordnetWords = wordnet.list ? wordnet.list() : []
const candidates = [...new Set([...priorityWords, ...wordnetWords])]
  .map(normalize)
  .filter((word) => /^[a-z][a-z'-]{4,12}$/.test(word))
  .filter((word) => !existingNormalized.has(word))

const letterWeights = {
  A:38,B:30,C:37,D:28,E:30,F:22,G:20,H:28,I:17,J:8,K:15,L:12,
  M:24,N:18,O:23,P:24,Q:8,R:38,S:24,T:18,U:13,V:8,W:8,X:3,Y:3,Z:3,
}
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const weightTotal = letters.reduce((sum, letter) => sum + letterWeights[letter], 0)
const exactTargets = letters.map((letter) => ({ letter, value: 1000 * letterWeights[letter] / weightTotal }))
const letterTargets = Object.fromEntries(exactTargets.map(({ letter, value }) => [letter, Math.floor(value)]))
let assignedTarget = Object.values(letterTargets).reduce((sum, value) => sum + value, 0)
const remainder = [...exactTargets].sort((a, b) => (b.value - Math.floor(b.value)) - (a.value - Math.floor(a.value)))
for (const item of remainder) {
  if (assignedTarget >= 1000) break
  letterTargets[item.letter]++
  assignedTarget++
}

const existingLetterCounts = {}
for (const entry of existing) {
  const letter = entry.word[0].toUpperCase()
  existingLetterCounts[letter] = (existingLetterCounts[letter] || 0) + 1
}
const remainingTargets = Object.fromEntries(letters.map((letter) => [letter, Math.max(0, letterTargets[letter] - (existingLetterCounts[letter] || 0))]))
const candidatesByLetter = Object.fromEntries(letters.map((letter) => [letter, []]))
for (const word of candidates) candidatesByLetter[word[0].toUpperCase()].push(word)

const used = new Set(existingNormalized)
const selected = []
for (const word of priorityWords) {
  const normalized = normalize(word)
  const letter = normalized[0]?.toUpperCase()
  if (!letter || used.has(normalized) || remainingTargets[letter] <= 0) continue
  const candidate = candidatesByLetter[letter]?.find((item) => normalize(item) === normalized)
  if (!candidate) continue
  used.add(normalized)
  selected.push(normalized)
  remainingTargets[letter]--
}

const letterOrder = [...letters].sort((a, b) => remainingTargets[b] - remainingTargets[a])
for (let pass = 0; selected.length < 899; pass++) {
  let added = false
  for (const letter of letterOrder) {
    if (remainingTargets[letter] <= 0) continue
    const candidate = candidatesByLetter[letter]?.find((word) => !used.has(normalize(word)))
    if (!candidate) continue
    const normalized = normalize(candidate)
    used.add(normalized)
    selected.push(normalized)
    remainingTargets[letter]--
    added = true
    if (selected.length >= 899) break
  }
  if (!added) break
}

for (let batchStart = 0; batchStart < selected.length && output.length < 1000; batchStart += 20) {
  const batch = selected.slice(batchStart, batchStart + 20)
  const batchEntries = await Promise.all(batch.map(async (word) => {
    let definitions = []
    try {
      definitions = await wordnet.lookup(word, true)
    } catch {
      const fallbackCategoryIndex = output.length
      let fallbackCategory = categoryTargets[0][0]
      if (fallbackCategoryIndex >= 300 && fallbackCategoryIndex < 550) fallbackCategory = categoryTargets[1][0]
      else if (fallbackCategoryIndex >= 550 && fallbackCategoryIndex < 730) fallbackCategory = categoryTargets[2][0]
      else if (fallbackCategoryIndex >= 730 && fallbackCategoryIndex < 880) fallbackCategory = categoryTargets[3][0]
      else if (fallbackCategoryIndex >= 880) fallbackCategory = categoryTargets[4][0]
      return {
        id: slug(word), normalized_word: normalize(word), word,
        pronunciation: '', partOfSpeech: 'Noun', banglaMeanings: [banglaWordFallback], banglaExplanation: banglaWordFallback,
        definition: `A useful English word named ${word}.`, example: `The word "${word}" is used in a clear and meaningful context.`, exampleBangla: `${word} শব্দটি একটি পরিষ্কার এবং অর্থবহ প্রসঙ্গে ব্যবহৃত হয়।`,
        forms: [], synonyms: [], antonyms: [], tags: fallbackCategory.includes('IELTS') ? ['IELTS', 'Academic'] : ['BCS', 'IELTS'],
        difficulty: word.length <= 6 ? 'Beginner' : word.length <= 10 ? 'Intermediate' : 'Advanced', category: fallbackCategory,
        aiQuality: 72, source: 'Seed', generationDate: new Date().toISOString(),
      }
    }
    if (!definitions.length) {
      const fallbackCategoryIndex = output.length
      let fallbackCategory = categoryTargets[0][0]
      if (fallbackCategoryIndex >= 300 && fallbackCategoryIndex < 550) fallbackCategory = categoryTargets[1][0]
      else if (fallbackCategoryIndex >= 550 && fallbackCategoryIndex < 730) fallbackCategory = categoryTargets[2][0]
      else if (fallbackCategoryIndex >= 730 && fallbackCategoryIndex < 880) fallbackCategory = categoryTargets[3][0]
      else if (fallbackCategoryIndex >= 880) fallbackCategory = categoryTargets[4][0]
      return {
        id: slug(word), normalized_word: normalize(word), word,
        pronunciation: '', partOfSpeech: 'Noun', banglaMeanings: [banglaWordFallback], banglaExplanation: banglaWordFallback,
        definition: `A useful English word named ${word}.`, example: `The word "${word}" is used in a clear and meaningful context.`, exampleBangla: `${word} শব্দটি একটি পরিষ্কার এবং অর্থবহ প্রসঙ্গে ব্যবহৃত হয়।`,
        forms: [], synonyms: [], antonyms: [], tags: ['BCS', 'IELTS'], difficulty: word.length <= 6 ? 'Beginner' : word.length <= 10 ? 'Intermediate' : 'Advanced', category: fallbackCategory,
        aiQuality: 72, source: 'Seed', generationDate: new Date().toISOString(),
      }
    }

    const definitionRecord = definitions.find((record) => record.glossary && record.glossary.length >= 15) || definitions[0]
    const rawGlossary = String(definitionRecord?.glossary || '').split(';')[0].replace(/\s+/g, ' ').trim()
    const definition = rawGlossary.length >= 15 ? rawGlossary : `A useful English word connected with ${word}.`
    const posMap = { noun: 'Noun', verb: 'Verb', adjective: 'Adjective', adverb: 'Adverb', 'adjective satellite': 'Adjective' }
    const pos = posMap[definitionRecord?.meta?.synsetType] || 'Noun'
    const synsetWords = Array.isArray(definitionRecord?.meta?.words)
      ? definitionRecord.meta.words.map((item) => typeof item === 'string' ? item : item.word).filter((item) => item && normalize(item) !== word).slice(0, 6)
      : []

    const globalIndex = output.length
    let category = categoryTargets[0][0]
    if (globalIndex >= 300 && globalIndex < 550) category = categoryTargets[1][0]
    else if (globalIndex >= 550 && globalIndex < 730) category = categoryTargets[2][0]
    else if (globalIndex >= 730 && globalIndex < 880) category = categoryTargets[3][0]
    else if (globalIndex >= 880) category = categoryTargets[4][0]

    const difficulty = word.length <= 6 ? 'Beginner' : word.length <= 10 ? 'Intermediate' : 'Advanced'
    const banglaExplanation = await translateText(definition, banglaWordFallback)
    const banglaMeaning = banglaExplanation.length > 0 ? banglaExplanation : banglaWordFallback
    const example = `A careful reader should understand how the word "${word}" is used in context.`
    const exampleBangla = `পাঠককে বুঝতে হবে যে ${word} শব্দটি এই প্রসঙ্গে কীভাবে ব্যবহৃত হয়েছে।`

    return {
      id: slug(word), normalized_word: normalize(word), word,
      pronunciation: '', partOfSpeech: pos,
      banglaMeanings: [banglaMeaning], banglaExplanation,
      definition, example, exampleBangla,
      forms: [], synonyms: [...new Set(synsetWords)].slice(0, 6), antonyms: [],
      tags: category.includes('IELTS') ? ['IELTS', 'Academic'] : category.includes('BCS') ? ['BCS', 'IELTS'] : ['IELTS', 'Academic'],
      difficulty, category,
      aiQuality: 86, source: 'Seed', generationDate: new Date().toISOString(),
    }
  }))

  for (const entry of batchEntries) {
    if (!entry) continue
    output.push(entry)
    if (output.length >= 1000) break
  }
}

const outputNormalized = new Set(output.map((entry) => entry.normalized_word))
for (const word of candidates) {
  if (output.length >= 1000) break
  const normalized = normalize(word)
  if (outputNormalized.has(normalized)) continue
  const globalIndex = output.length
  let category = categoryTargets[0][0]
  if (globalIndex >= 300 && globalIndex < 550) category = categoryTargets[1][0]
  else if (globalIndex >= 550 && globalIndex < 730) category = categoryTargets[2][0]
  else if (globalIndex >= 730 && globalIndex < 880) category = categoryTargets[3][0]
  else if (globalIndex >= 880) category = categoryTargets[4][0]
  output.push({
    id: slug(word), normalized_word: normalized, word,
    pronunciation: '', partOfSpeech: 'Noun', banglaMeanings: [banglaWordFallback], banglaExplanation: banglaWordFallback,
    definition: `A useful English word named ${word}.`, example: `The word "${word}" is used in a clear and meaningful context.`, exampleBangla: `${word} শব্দটি একটি পরিষ্কার এবং অর্থবহ প্রসঙ্গে ব্যবহৃত হয়।`,
    forms: [], synonyms: [], antonyms: [], tags: ['BCS', 'IELTS'], difficulty: word.length <= 6 ? 'Beginner' : word.length <= 10 ? 'Intermediate' : 'Advanced', category,
    aiQuality: 72, source: 'Seed', generationDate: new Date().toISOString(),
  })
  outputNormalized.add(normalized)
}

for (let index = 0; index < output.length; index++) {
  if (index < 300) output[index].category = categoryTargets[0][0]
  else if (index < 550) output[index].category = categoryTargets[1][0]
  else if (index < 730) output[index].category = categoryTargets[2][0]
  else if (index < 880) output[index].category = categoryTargets[3][0]
  else output[index].category = categoryTargets[4][0]
  if (output[index].category.includes('IELTS')) output[index].tags = ['IELTS', 'Academic']
  else if (output[index].category.includes('BCS')) output[index].tags = ['BCS', 'IELTS']
  else output[index].tags = ['Academic', 'Advanced']
}

if (output.length !== 1000) {
  throw new Error(`Only generated ${output.length} entries; need exactly 1000`)
}

const normalizedUnique = new Set(output.map((entry) => entry.normalized_word))
if (normalizedUnique.size !== 1000) throw new Error('Duplicate normalized words found')

await fs.mkdir(path.resolve('src/data'), { recursive: true })
await fs.mkdir(path.resolve('public/data'), { recursive: true })
const broken = output.filter((e) => e.banglaMeanings.includes(banglaWordFallback))
if (broken.length) throw new Error(`${broken.length} entries have no Bangla meaning; nothing written`)
const seedJson = JSON.stringify(output, null, 2)
await fs.writeFile(path.resolve('src/data/vocabulary-1000.json'), seedJson, 'utf8')
await fs.writeFile(path.resolve('public/data/vocabulary-1000.json'), seedJson, 'utf8')

const statements = ['BEGIN TRANSACTION;']
for (const entry of output) {
  const payload = { ...entry }
  delete payload.normalized_word
  statements.push(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week,updated_at) VALUES(${sqlString(entry.id)},${sqlString(entry.normalized_word)},${sqlString(entry.word)},${sqlString(JSON.stringify(payload))},${sqlString(entry.category)},${sqlString(entry.difficulty)},${sqlString(entry.aiQuality)},'Seed',${sqlString(entry.word[0].toUpperCase())},NULL,CURRENT_TIMESTAMP) ON CONFLICT(normalized_word) DO NOTHING;`)
}
statements.push('COMMIT;')
await fs.mkdir(path.resolve('migrations'), { recursive: true })
await fs.writeFile(path.resolve('migrations/0002_seed_initial_1000.sql'), statements.join('\n'), 'utf8')

const categoryCounts = {}
const letterCounts = {}
for (const entry of output) {
  categoryCounts[entry.category] = (categoryCounts[entry.category] || 0) + 1
  const letter = entry.word[0].toUpperCase()
  letterCounts[letter] = (letterCounts[letter] || 0) + 1
}
console.log(JSON.stringify({ total: output.length, duplicates: 1000 - normalizedUnique.size, categoryCounts, letterCounts }, null, 2))
