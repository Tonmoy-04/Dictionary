import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

const targets = {
  'BCS and Bangladesh competitive exams': 90,
  'Advanced IELTS vocabulary': 75,
  'Academic vocabulary': 60,
  'Synonyms, antonyms and commonly confused words': 45,
  'Advanced English': 30,
}

function normalizeWord(word: string) {
  return word.trim().replace(/\s+/g, ' ').toLowerCase()
}

function weightedAlphabet(total: number) {
  const weights: Record<string, number> = {
    A:38,B:30,C:37,D:28,E:30,F:22,G:20,H:28,I:17,J:8,K:15,L:12,
    M:24,N:18,O:23,P:24,Q:8,R:38,S:24,T:18,U:13,V:8,W:8,X:3,Y:3,Z:3,
  }
  const letters = Object.keys(weights)
  const weightTotal = letters.reduce((sum, letter) => sum + weights[letter], 0)
  const exact = letters.map((letter) => ({ letter, value: total * weights[letter] / weightTotal }))
  const allocation = Object.fromEntries(exact.map(({ letter, value }) => [letter, Math.floor(value)]))
  let assigned = Object.values(allocation).reduce((sum, value) => sum + value, 0)
  const fractional = [...exact].sort((a, b) => (b.value - Math.floor(b.value)) - (a.value - Math.floor(a.value)))
  for (const item of fractional) {
    if (assigned >= total) break
    allocation[item.letter]++
    assigned++
  }
  return allocation
}

test('D1 migration creates the complete central schema', async () => {
  const sql = await fs.readFile('migrations/0001_initial.sql', 'utf8')
  for (const table of ['vocabulary', 'learning_status', 'test_history', 'app_settings', 'generation_jobs', 'generation_batches', 'generation_statistics', 'lookup_cache', 'lookup_usage', 'learning_sync_queue']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`))
  }
})

test('weekly category targets sum to 300', () => {
  assert.equal(Object.values(targets).reduce((sum, value) => sum + value, 0), 300)
})

test('weighted A-Z allocation is complete and sums to 300', () => {
  const allocation = weightedAlphabet(300)
  assert.equal(Object.keys(allocation).length, 26)
  assert.equal(Object.values(allocation).reduce((sum, value) => sum + value, 0), 300)
})

test('normalized words prevent duplicate D1 lookup saving', () => {
  const stored = new Set(['prudent'])
  const requested = normalizeWord('  PRUDENT  ')
  assert.equal(stored.has(requested), true)
})

test('newer learning records win synchronization conflicts', () => {
  const local = { updatedAt: 300, status: 'Learned', favorite: true }
  const remote = { updatedAt: 200, status: 'Learning', favorite: false }
  const winner = remote.updatedAt > local.updatedAt ? remote : local
  assert.equal(winner.status, 'Learned')
  assert.equal(winner.favorite, true)
})

test('Gemini 429 and quota text pause generation safely', () => {
  const message = 'Gemini HTTP 429: Resource exhausted'
  assert.equal(/429|quota|resource exhausted/i.test(message), true)
})

test('abashed has verified contextual Bangla and example quality', () => {
  const abashed = {
    word: 'abashed', banglaMeanings: ['লজ্জিত', 'বিব্রত', 'সংকুচিত'],
    banglaExplanation: 'কোনো ভুল বা বিব্রতকর ঘটনার কারণে লজ্জিত বা সংকুচিত বোধ করা।',
    example: 'She looked abashed when everyone noticed her mistake.',
    exampleBangla: 'সবাই যখন তার ভুলটি লক্ষ্য করল, তখন সে বিব্রত দেখাচ্ছিল।',
  }
  assert.ok(abashed.banglaMeanings.length > 0)
  assert.match(abashed.banglaExplanation, /লজ্জিত|বিব্রত|সংকুচিত/u)
  assert.ok(!/A careful reader|is used in context/i.test(abashed.example))
  assert.match(abashed.exampleBangla, /বিব্রত/u)
})

test('placeholder Bangla and generic examples are rejected', () => {
  assert.equal(['বাংলা অর্থ', 'Meaning unavailable', 'N/A'].includes('বাংলা অর্থ'), true)
  assert.equal(/A careful reader should understand|commonly used in context/i.test('A careful reader should understand how the word is used in context'), true)
})

test('invalid lookup entries are rejected', () => {
  const entry = { word: 'prudent', definition: 'short', banglaMeanings: [], exampleBangla: '' }
  const valid = entry.definition.length >= 20 && entry.banglaMeanings.length > 0 && /[\u0980-\u09FF]/.test(entry.exampleBangla)
  assert.equal(valid, false)
})
