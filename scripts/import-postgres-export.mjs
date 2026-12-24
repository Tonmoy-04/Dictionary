import fs from 'node:fs'
import path from 'node:path'

const input = process.argv[2]
if (!input) {
  console.error('Usage: node scripts/import-postgres-export.mjs <postgres-export.json>')
  process.exit(1)
}

const data = JSON.parse(fs.readFileSync(path.resolve(input), 'utf8'))
const entries = Array.isArray(data) ? data : Array.isArray(data.vocabulary) ? data.vocabulary : []
const learning = Array.isArray(data.learning) ? data.learning : []
const tests = Array.isArray(data.tests) ? data.tests : []

function sqlString(value) {
  return `'${String(value ?? '').replaceAll("'", "''")}'`
}

const statements = ['BEGIN TRANSACTION;']
for (const entry of entries) {
  const word = String(entry.word || '').trim().replace(/\s+/g, ' ')
  if (!word) continue
  const normalized = word.toLowerCase()
  const id = String(entry.id || `existing-${normalized.replace(/[^a-z0-9]+/g, '-')}`)
  const payload = JSON.stringify(entry)
  statements.push(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week,updated_at) VALUES(${sqlString(id)},${sqlString(normalized)},${sqlString(word)},${sqlString(payload)},${sqlString(entry.category || '')},${sqlString(entry.difficulty || 'Intermediate')},${sqlString(entry.aiQuality || 70)},${sqlString(entry.source || 'Imported')},${sqlString(normalized[0]?.toUpperCase() || '')},NULL,CURRENT_TIMESTAMP) ON CONFLICT(normalized_word) DO NOTHING;`)
}
for (const item of learning) {
  statements.push(`INSERT INTO learning_status(word_id,status,favorite,easy_count,medium_count,difficult_count,next_review,last_reviewed,learned_at,notes,updated_at) VALUES(${sqlString(item.wordId)},${sqlString(item.status || 'New')},${item.favorite ? 1 : 0},${Number(item.easyCount || 0)},${Number(item.mediumCount || 0)},${Number(item.difficultCount || 0)},${sqlString(item.nextReview ? new Date(item.nextReview).toISOString() : null)},${sqlString(item.lastReviewed ? new Date(item.lastReviewed).toISOString() : null)},${sqlString(item.learnedAt ? new Date(item.learnedAt).toISOString() : null)},${sqlString(item.notes || null)},${sqlString(item.updatedAt ? new Date(item.updatedAt).toISOString() : new Date().toISOString())}) ON CONFLICT(word_id) DO UPDATE SET status=excluded.status,favorite=excluded.favorite,easy_count=excluded.easy_count,medium_count=excluded.medium_count,difficult_count=excluded.difficult_count,next_review=excluded.next_review,last_reviewed=excluded.last_reviewed,learned_at=excluded.learned_at,notes=excluded.notes,updated_at=excluded.updated_at;`)
}
for (const test of tests) {
  statements.push(`INSERT INTO test_history(device_id,mode,completed_at,total,correct,incorrect,unanswered,score,max_score,time_consumed,answers) VALUES(NULL,${sqlString(test.mode)},${sqlString(test.completedAt ? new Date(test.completedAt).toISOString() : new Date().toISOString())},${Number(test.total || 0)},${Number(test.correct || 0)},${Number(test.incorrect || 0)},${Number(test.unanswered || 0)},${Number(test.score || 0)},${Number(test.maxScore || 0)},${Number(test.timeConsumed || 0)},${sqlString(JSON.stringify(test.answers || []))});`)
}
statements.push('COMMIT;')

const output = 'migrations/import-postgres-data.sql'
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, statements.join('\n'))
console.log(`Created ${output} with ${entries.length} vocabulary, ${learning.length} learning, and ${tests.length} test records.`)
