import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'

const categoryTargets = {
  'BCS and Bangladesh competitive exams': 300,
  'Advanced IELTS vocabulary': 250,
  'Academic vocabulary': 180,
  'Synonyms, antonyms and commonly confused words': 150,
  'Advanced English and formal vocabulary': 120,
}

test('initial 1000-word JSON exists and is unique', async () => {
  const entries = JSON.parse(await fs.readFile('public/data/vocabulary-1000.json', 'utf8')) as Array<Record<string, unknown>>
  assert.ok(entries.length >= 1000)
  const normalized = entries.map((entry) => String(entry.normalized_word || entry.word).trim().replace(/\s+/g, ' ').toLowerCase())
  assert.equal(new Set(normalized).size, entries.length)
  assert.ok(entries.every((entry) => typeof entry.word === 'string' && typeof entry.definition === 'string'))
})

test('initial seed category totals match the requested distribution', async () => {
  const entries = JSON.parse(await fs.readFile('public/data/vocabulary-1000.json', 'utf8')) as Array<{ category: string }>
  const counts: Record<string, number> = {}
  for (const entry of entries.slice(0, 1000)) counts[entry.category] = (counts[entry.category] || 0) + 1
  for (const [category, target] of Object.entries(categoryTargets)) assert.equal(counts[category], target)
})

test('initial seed covers every alphabet letter', async () => {
  const entries = JSON.parse(await fs.readFile('public/data/vocabulary-1000.json', 'utf8')) as Array<{ word: string }>
  const letters = new Set(entries.map((entry) => entry.word[0].toUpperCase()).filter((letter) => /^[A-Z]$/.test(letter)))
  assert.equal(letters.size, 26)
})

test('D1 migration is idempotent and contains 1000 insert statements', async () => {
  const sql = await fs.readFile('migrations/0002_seed_initial_1000.sql', 'utf8')
  const inserts = sql.match(/INSERT INTO vocabulary/g)?.length || 0
  assert.equal(inserts, 1000)
  assert.match(sql, /ON CONFLICT\(normalized_word\) DO NOTHING/)
})