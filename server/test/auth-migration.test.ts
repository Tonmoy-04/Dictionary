import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import { authorizeAdmin } from '../auth.js'

test('requires a configured admin secret', () => {
  assert.equal(authorizeAdmin(undefined, undefined, undefined).allowed, false)
})

test('accepts the admin bearer or header secret', () => {
  assert.equal(authorizeAdmin('secret', 'Bearer secret', undefined).allowed, true)
  assert.equal(authorizeAdmin('secret', undefined, 'secret').allowed, true)
  assert.equal(authorizeAdmin('secret', 'Bearer wrong', 'wrong').allowed, false)
})

test('migration creates vocabulary, job, batch, stats and settings tables', async () => {
  const migrationDir = path.join(process.cwd(), 'server', 'migrations')
  const first = await fs.readFile(path.join(migrationDir, '001_ai_vocabulary.sql'), 'utf8')
  const second = await fs.readFile(path.join(migrationDir, '002_gemini_generation.sql'), 'utf8')
  const third = await fs.readFile(path.join(migrationDir, '003_dictionary_lookup.sql'), 'utf8')
  const sql = `${first}\n${second}\n${third}`
  for (const table of ['ai_vocabulary', 'generation_jobs', 'generation_batches', 'generation_statistics', 'learning_updates', 'generator_settings', 'generation_cache', 'dictionary_lookup_cache', 'dictionary_lookup_usage']) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`))
  }
})
