import test from 'node:test'
import assert from 'node:assert/strict'
import { configuredTargets, defaultTargets, isoWeekId, weightedAlphabetAllocation } from '../generator.js'
import { isQuotaError, isTransientProviderError } from '../gemini.js'

test('uses the initial 300-word weekly distribution', () => {
  assert.equal(Object.values(defaultTargets).reduce((sum, value) => sum + value, 0), 300)
})

test('category allocations sum to exactly 300', () => {
  assert.equal(Object.values(defaultTargets).reduce((sum, value) => sum + value, 0), 300)
})

test('supports configurable target distribution', () => {
  process.env.GENERATION_TARGETS_JSON = JSON.stringify({ 'Advanced English': 5 })
  const targets = configuredTargets()
  assert.equal(targets['Advanced English'], 5)
  assert.equal(targets['Academic vocabulary'], 60)
  delete process.env.GENERATION_TARGETS_JSON
})

test('allocates exactly 300 weighted letters across A-Z', () => {
  const allocation = weightedAlphabetAllocation(300)
  assert.equal(Object.keys(allocation).length, 26)
  assert.equal(Object.values(allocation).reduce((sum, value) => sum + value, 0), 300)
  assert.ok(Object.values(allocation).every((value) => value >= 0))
})

test('recognizes Gemini quota and transient failures', () => {
  assert.equal(isQuotaError({ status: 429, message: 'Resource exhausted' }), true)
  assert.equal(isQuotaError({ status: 500 }), false)
  assert.equal(isTransientProviderError({ status: 503 }), true)
})

test('creates an idempotent UTC ISO week identifier', () => {
  const first = isoWeekId(new Date('2026-12-24T12:00:00Z'))
  const second = isoWeekId(new Date('2026-12-24T23:59:59Z'))
  assert.equal(first, second)
  assert.match(first, /^\d{4}-W\d{2}$/)
})
