import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidGeneratedWord, nearDuplicateWord, normalizeWord, stableVocabularyId } from '../quality.js'

const valid = {
  word: 'prudent', pronunciation: '/ˈpruːdənt/', partOfSpeech: 'Adjective',
  banglaMeanings: ['বিবেকবান'], definition: 'Acting carefully and with good judgment before making a decision.',
  example: 'A prudent investor reviews the risk before committing funds.', exampleBangla: 'একজন বিবেকবান বিনিয়োগকারী অর্থ বিনিয়োগের আগে ঝুঁকি পর্যালোচনা করেন।',
  forms: [], synonyms: ['sensible'], antonyms: ['reckless'], tags: ['BCS'], difficulty: 'Intermediate',
  category: 'BCS and Bangladesh competitive exams', letter: 'P', aiQuality: 92, source: 'AI Generated',
}

test('accepts a complete high-confidence vocabulary object', () => {
  assert.equal(isValidGeneratedWord(valid), true)
})

test('rejects incomplete or low-confidence objects', () => {
  assert.equal(isValidGeneratedWord({ ...valid, aiQuality: 40 }), false)
  assert.equal(isValidGeneratedWord({ ...valid, banglaMeanings: [] }), false)
  assert.equal(isValidGeneratedWord({ ...valid, exampleBangla: '' }), false)
})

test('normalizes capitalization and whitespace', () => {
  assert.equal(normalizeWord('  Prudent  '), 'prudent')
  assert.equal(stableVocabularyId('Prudent'), stableVocabularyId(' prudent '))
})

test('detects exact and near duplicates', () => {
  assert.equal(nearDuplicateWord('prudent', ['prudent']), true)
  assert.equal(nearDuplicateWord('prudent', ['prudant']), true)
  assert.equal(nearDuplicateWord('prudent', ['abandon']), false)
})
