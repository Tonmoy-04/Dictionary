import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import path from 'node:path'
import crypto from 'node:crypto'
import fs from 'node:fs'
import { pool, migrate } from './db.js'
import { configuredTargets, isoWeekId, runWeeklyGeneration } from './generator.js'
import { requireAdmin } from './auth.js'
import { lookupAndSaveWord, lookupSchema } from './dictionaryLookup.js'

const app = express()
const lookupRequests = new Map<string, { count: number; resetAt: number }>()
app.disable('x-powered-by')
app.use(cors({ origin: true }))
app.use(express.json({ limit: '10mb' }))
app.use((req, res, next) => {
  if (req.path === '/sw.js' || req.path.startsWith('/workbox-')) {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  } else if (req.path === '/manifest.webmanifest') {
    res.setHeader('Content-Type', 'application/manifest+json')
  } else if (req.path.startsWith('/assets/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
  }
  next()
})

app.get('/api/health', (_req, res) => res.json({ ok: true, weekId: isoWeekId(), time: new Date().toISOString() }))

app.get('/api/ai/status', async (_req, res) => {
  try {
    const weekId = isoWeekId()
    const job = await pool.query('SELECT * FROM generation_jobs WHERE week_id=$1', [weekId])
    const stats = await pool.query('SELECT * FROM generation_statistics WHERE week_id=$1', [weekId])
    const lookupStats = await pool.query(`SELECT
      COUNT(*)::int AS requests,
      COUNT(*) FILTER (WHERE cache_hit)::int AS cache_hits,
      COUNT(*) FILTER (WHERE success)::int AS successes,
      COUNT(*) FILTER (WHERE saved)::int AS saved,
      COALESCE(SUM(prompt_tokens),0)::bigint AS prompt_tokens,
      COALESCE(SUM(output_tokens),0)::bigint AS output_tokens,
      COALESCE(SUM(total_tokens),0)::bigint AS total_tokens,
      COALESCE(SUM(estimated_cost_usd),0)::numeric AS estimated_cost_usd
      FROM dictionary_lookup_usage WHERE created_at >= now() - interval '7 days'`)
    const now = new Date()
    const next = new Date(now)
    const daysUntilSunday = (7 - now.getUTCDay()) % 7 || 7
    next.setUTCDate(now.getUTCDate() + daysUntilSunday)
    next.setUTCHours(3, 0, 0, 0)
    const rollingWeeks = await pool.query<{ generation_week: string }>(`SELECT DISTINCT generation_week FROM ai_vocabulary WHERE generation_week IS NOT NULL ORDER BY generation_week DESC LIMIT 4`)
    const fourWeekAlphabetical = await pool.query<{ letter: string; count: string }>(`SELECT letter,COUNT(*)::text AS count FROM ai_vocabulary WHERE generation_week = ANY($1::text[]) AND source='AI Generated' GROUP BY letter`, [rollingWeeks.rows.map((row) => row.generation_week)])
    res.json({
      weekId,
      target: Object.values(configuredTargets()).reduce((sum, value) => sum + value, 0),
      status: job.rows[0]?.status || 'scheduled',
      published: job.rows[0]?.published ?? stats.rows[0]?.published ?? 0,
      validated: job.rows[0]?.validated ?? stats.rows[0]?.validated ?? 0,
      rejected: job.rows[0]?.rejected ?? stats.rows[0]?.rejected ?? 0,
      duplicate: job.rows[0]?.duplicate ?? stats.rows[0]?.duplicate ?? 0,
      generated: job.rows[0]?.generated ?? stats.rows[0]?.generated ?? 0,
      failed: job.rows[0]?.failed ?? stats.rows[0]?.failed ?? 0,
      costUsd: Number(job.rows[0]?.estimated_cost_usd ?? stats.rows[0]?.estimated_cost_usd ?? 0),
      promptTokens: Number(job.rows[0]?.prompt_tokens ?? stats.rows[0]?.prompt_tokens ?? 0),
      outputTokens: Number(job.rows[0]?.output_tokens ?? stats.rows[0]?.output_tokens ?? 0),
      totalTokens: Number(job.rows[0]?.total_tokens ?? stats.rows[0]?.total_tokens ?? 0),
      quotaState: job.rows[0]?.quota_state ?? stats.rows[0]?.quota_state ?? 'ok',
      alphabeticalCoverage: job.rows[0]?.alphabetical_coverage ?? stats.rows[0]?.alphabetical_coverage ?? {},
      categoryCoverage: job.rows[0]?.category_coverage ?? stats.rows[0]?.category_coverage ?? {},
      provider: 'Gemini',
      fourWeekAlphabeticalCoverage: Object.fromEntries(fourWeekAlphabetical.rows.map((row) => [row.letter, Number(row.count)])),
      lookupUsage: lookupStats.rows[0],
      lastGenerationDate: job.rows[0]?.completed_at || null,
      nextScheduledRun: next.toISOString(),
    })
  } catch (error) {
    res.status(503).json({ error: 'Generator database unavailable', detail: error instanceof Error ? error.message : 'Unknown' })
  }
})

app.get('/api/ai/history', async (_req, res) => {
  try {
    const result = await pool.query('SELECT * FROM generation_jobs ORDER BY started_at DESC LIMIT 52')
    res.json({ history: result.rows })
  } catch {
    res.status(503).json({ error: 'History unavailable' })
  }
})

app.get('/api/ai/settings', async (_req, res) => {
  const result = await pool.query('SELECT key, value FROM generator_settings')
  const overrides = Object.fromEntries(result.rows.map((row) => [row.key, row.value]))
  res.json({
    weeklyTarget: 300,
    batchSize: Number(process.env.GENERATION_BATCH_SIZE || 8),
    maxRetries: Number(process.env.GENERATION_MAX_RETRIES || 12),
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite',
    provider: 'Gemini',
    requestLimit: Number(process.env.GEMINI_REQUEST_LIMIT_PER_JOB || 100),
    costLimit: Number(process.env.GEMINI_MAX_ESTIMATED_COST_USD || 0),
    targets: overrides.targets ?? configuredTargets(),
  })
})

const lookupThrottlePerMinute = Number(process.env.LOOKUP_REQUESTS_PER_MINUTE || 10)

app.post('/api/dictionary/lookup', async (req, res) => {
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown')
  const now = Date.now()
  const bucket = lookupRequests.get(ip)
  if (!bucket || bucket.resetAt <= now) {
    lookupRequests.set(ip, { count: 1, resetAt: now + 60000 })
  } else {
    bucket.count++
    if (bucket.count > lookupThrottlePerMinute) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)))
      return res.status(429).json({ error: 'Too many dictionary lookups. Please wait before retrying.' })
    }
  }

  const word = typeof req.body?.word === 'string' ? req.body.word.trim() : ''
  if (!word) return res.status(400).json({ error: 'An English word is required.' })

  try {
    const result = await lookupAndSaveWord(word)
    res.json({
      source: result.source,
      saved: result.saved,
      entry: result.entry,
      message: result.saved ? 'The new word was automatically saved to the permanent dictionary.' : result.source === 'existing' ? 'This word already exists in the dictionary.' : 'The word was loaded from cache and is already saved.',
      usage: result.usage,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Dictionary lookup failed'
    const quota = /429|quota|resource exhausted/i.test(message)
    res.status(quota ? 429 : 503).json({ error: quota ? 'Gemini quota limit reached. Please retry later.' : message })
  }
})

app.post('/api/dictionary/save', async (req, res) => {
  const parsed = lookupSchema.safeParse(req.body?.entry)
  if (!parsed.success) return res.status(400).json({ error: 'Invalid dictionary entry' })
  const normalized = parsed.data.word.trim().replace(/\s+/g, ' ').toLowerCase()
  const stableId = `ai-${crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 32)}`
  const payload = { ...parsed.data, id: stableId, word: parsed.data.word.trim().replace(/\s+/g, ' '), generationDate: new Date().toISOString(), source: 'AI Generated' }

  await pool.query('BEGIN')
  try {
    const existing = await pool.query('SELECT stable_id,payload FROM ai_vocabulary WHERE normalized_word=$1 LIMIT 1', [normalized])
    if (existing.rowCount) {
      await pool.query('COMMIT')
      return res.status(200).json({ saved: false, source: 'existing', entry: existing.rows[0].payload })
    }
    await pool.query(`INSERT INTO ai_vocabulary(stable_id,normalized_word,word,payload,category,difficulty,confidence,source,generation_date,provider)
      VALUES($1,$2,$3,$4,$5,$6,$7,'AI Generated',$8,'Gemini')
      ON CONFLICT(normalized_word) DO NOTHING`, [stableId, normalized, payload.word, payload, parsed.data.category, parsed.data.difficulty, parsed.data.aiQuality, payload.generationDate])
    await pool.query('COMMIT')
    res.status(201).json({ saved: true, source: 'gemini', entry: payload })
  } catch {
    await pool.query('ROLLBACK')
    res.status(500).json({ error: 'Could not save dictionary entry' })
  }
})

app.get('/api/dictionary/lookup/stats', async (_req, res) => {
  const result = await pool.query(`SELECT
    COUNT(*)::int AS requests,
    COUNT(*) FILTER (WHERE cache_hit)::int AS cache_hits,
    COUNT(*) FILTER (WHERE success)::int AS successes,
    COUNT(*) FILTER (WHERE saved)::int AS saved,
    COALESCE(SUM(prompt_tokens),0)::bigint AS prompt_tokens,
    COALESCE(SUM(output_tokens),0)::bigint AS output_tokens,
    COALESCE(SUM(total_tokens),0)::bigint AS total_tokens,
    COALESCE(SUM(estimated_cost_usd),0)::numeric AS estimated_cost_usd
    FROM dictionary_lookup_usage WHERE created_at >= now() - interval '7 days'`)
  res.json(result.rows[0])
})

app.get('/api/vocabulary/sync', async (req, res) => {
  try {
    const since = typeof req.query.since === 'string' ? req.query.since : '1970-01-01T00:00:00.000Z'
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : ''
    const limit = Math.min(Number(req.query.limit || 100), 500)
    const result = await pool.query(
      `SELECT stable_id, payload, published_at, updated_at FROM ai_vocabulary
       WHERE published_at >= $1::timestamptz AND stable_id > $2
       ORDER BY published_at ASC, stable_id ASC LIMIT $3`,
      [since, cursor, limit],
    )
    const entries = result.rows.map((row) => {
      const payload = row.payload as Record<string, unknown>
      return {
        ...payload,
        id: row.stable_id,
        source: 'AI Generated',
        generationDate: payload.generationDate,
        publishedAt: row.published_at,
      }
    })
    const nextCursor = entries.length === limit ? result.rows[result.rows.length - 1]?.stable_id ?? null : null
    res.json({ entries, nextCursor, serverTime: new Date().toISOString() })
  } catch {
    res.status(503).json({ error: 'Vocabulary synchronization unavailable' })
  }
})

app.get('/api/vocabulary/by-letter/:letter', async (req, res) => {
  const letter = req.params.letter?.toUpperCase()
  if (!/^[A-Z]$/.test(letter)) return res.status(400).json({ error: 'Letter must be A-Z' })
  const limit = Math.min(Number(req.query.limit || 100), 500)
  const result = await pool.query('SELECT stable_id,word,payload,generation_week FROM ai_vocabulary WHERE letter=$1 ORDER BY word ASC LIMIT $2', [letter, limit])
  res.json({ letter, count: result.rowCount, entries: result.rows.map((row) => ({ id: row.stable_id, ...row.payload })) })
})

app.post('/api/vocabulary/register-existing', requireAdmin, async (req, res) => {
  const entries = req.body?.entries
  if (!Array.isArray(entries)) return res.status(400).json({ error: 'entries must be an array' })
  let registered = 0
  for (const entry of entries.slice(0, 5000)) {
    if (!entry || typeof entry !== 'object' || typeof entry.word !== 'string') continue
    const normalized = entry.word.trim().replace(/\s+/g, ' ').toLowerCase()
    const normalizedExists = await pool.query('SELECT 1 FROM ai_vocabulary WHERE normalized_word=$1', [normalized])
    if (normalizedExists.rowCount) continue
    const stableId = entry.id && typeof entry.id === 'string' ? `existing-${entry.id}` : `existing-${normalized}`
    await pool.query(`INSERT INTO ai_vocabulary(stable_id, normalized_word, word, payload, category, difficulty, confidence, source, generation_date)
      VALUES($1,$2,$3,$4,$5,$6,$7,'Imported',$8)
      ON CONFLICT(stable_id) DO NOTHING`, [stableId, normalized, entry.word, entry, entry.tags?.includes('IELTS') ? 'Advanced IELTS vocabulary' : 'Academic vocabulary', entry.difficulty || 'Intermediate', 100, entry.generationDate || new Date().toISOString()])
    registered++
  }
  res.json({ registered })
})

app.post('/api/learning/sync', async (req, res) => {
  const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId.slice(0, 120) : ''
  const updates = Array.isArray(req.body?.updates) ? req.body.updates.slice(0, 1000) : []
  if (!deviceId) return res.status(400).json({ error: 'deviceId is required' })
  let received = 0
  for (const update of updates) {
    if (!update || typeof update.wordId !== 'string') continue
    await pool.query(`INSERT INTO learning_updates(device_id,word_id,status,favorite,payload,received_at)
      VALUES($1,$2,$3,$4,$5,now())`, [deviceId, update.wordId, update.status || 'New', typeof update.favorite === 'boolean' ? update.favorite : null, update])
    received++
  }
  res.json({ received })
})

app.post(['/api/admin/generate', '/api/generate/cron'], requireAdmin, async (_req, res) => {
  try {
    const result = await runWeeklyGeneration({ manual: true })
    res.json(result)
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Generation failed' })
  }
})

const distDirectory = path.resolve(process.cwd(), 'dist')
if (fs.existsSync(distDirectory)) {
  app.use(express.static(distDirectory, { maxAge: '1h', immutable: false }))
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) return next()
    res.sendFile(path.join(distDirectory, 'index.html'))
  })
}

const port = Number(process.env.PORT || 3001)

async function start() {
  await migrate()
  app.listen(port, '0.0.0.0', () => console.log(`Server listening on port ${port}`))
}

start().catch((error) => {
  console.error(error)
  process.exit(1)
})
