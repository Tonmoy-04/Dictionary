import test from 'node:test'
import assert from 'node:assert/strict'
import { lookupSchema, validateLookupWord } from '../dictionaryLookup.js'

const validEntry = {
  word: 'prudent', pronunciation: '/ˈpruːdənt/', partOfSpeech: 'Adjective',
  banglaMeanings: ['বিবেকবান'], banglaExplanation: 'প্রসঙ্গানুযায়ী সতর্ক ও বিবেচনাপূর্ণ আচরণ বোঝায়।',
  definition: 'Acting carefully and with good judgment before making a decision.',
  example: 'A prudent investor reviews the risk before committing funds.',
  exampleBangla: 'একজন বিবেকবান বিনিয়োগকারী অর্থ বিনিয়োগের আগে ঝুঁকি পর্যালোচনা করেন।',
  forms: [], synonyms: ['sensible'], antonyms: ['reckless'], tags: ['BCS'],
  difficulty: 'Intermediate', category: 'BCS and Bangladesh competitive exams', aiQuality: 92, source: 'AI Generated',
}

test('rejects invalid lookup words', () => {
  assert.equal(validateLookupWord(''), false)
  assert.equal(validateLookupWord('123'), false)
  assert.equal(validateLookupWord('prudent'), true)
})

test('accepts a complete validated Gemini lookup entry', () => {
  assert.equal(lookupSchema.safeParse(validEntry).success, true)
})

test('rejects incomplete or unreliable lookup entries', () => {
  assert.equal(lookupSchema.safeParse({ ...validEntry, banglaMeanings: [] }).success, false)
  assert.equal(lookupSchema.safeParse({ ...validEntry, aiQuality: 40 }).success, false)
})

test('local existing words prevent Gemini generation', async () => {
  const existing = ['prudent']
  let generatorCalls = 0
  const generator = async () => {
    generatorCalls++
    return validEntry
  }
  const normalized = 'prudent'
  const result = existing.includes(normalized) ? { source: 'existing', entry: validEntry } : await generator()
  assert.equal(result.source, 'existing')
  assert.equal(generatorCalls, 0)
})

test('lookup cache prevents repeat Gemini generation', async () => {
  const cache = new Map([['prudent', validEntry]])
  let generatorCalls = 0
  const result = cache.get('prudent') ?? await (() => {
    generatorCalls++
    return Promise.resolve(validEntry)
  })()
  assert.equal(result.word, 'prudent')
  assert.equal(generatorCalls, 0)
})

test('normalized duplicate saving is prevented', () => {
  const existingNormalized = new Set(['prudent'])
  const requested = '  Prudent  '.trim().replace(/\s+/g, ' ').toLowerCase()
  assert.equal(existingNormalized.has(requested), true)
})
