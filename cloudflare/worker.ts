/* eslint-disable @typescript-eslint/no-explicit-any */
import { GoogleGenAI } from '@google/genai'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  GEMINI_API_KEY: string
  GEMINI_MODEL?: string
  ADMIN_SECRET: string
  CURATION_TOKEN?: string
  ALLOWED_ORIGINS?: string
  LOOKUP_REQUESTS_PER_MINUTE?: string
  GENERATION_BATCH_SIZE?: string
  GEMINI_REQUEST_LIMIT_PER_JOB?: string
}

const categories = [
  'BCS and Bangladesh competitive exams',
  'Advanced IELTS vocabulary',
  'Academic vocabulary',
  'Synonyms, antonyms and commonly confused words',
  'Advanced English',
] as const

const targets: Record<(typeof categories)[number], number> = {
  'BCS and Bangladesh competitive exams': 90,
  'Advanced IELTS vocabulary': 75,
  'Academic vocabulary': 60,
  'Synonyms, antonyms and commonly confused words': 45,
  'Advanced English': 30,
}

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const alphabetWeights: Record<string, number> = {
  A:38,B:30,C:37,D:28,E:30,F:22,G:20,H:28,I:17,J:8,K:15,L:12,
  M:24,N:18,O:23,P:24,Q:8,R:38,S:24,T:18,U:13,V:8,W:8,X:3,Y:3,Z:3,
}

function json(data: unknown, status = 200, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', ...headers } })
}

function isoWeek(date = new Date()) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

function normalizeWord(word: string) {
  return word.trim().replace(/\s+/g, ' ').toLowerCase()
}

function stableId(word: string) {
  let hash = 2166136261
  for (let i = 0; i < normalizeWord(word).length; i++) {
    hash ^= normalizeWord(word).charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return `ai-${(hash >>> 0).toString(16).padStart(8, '0')}-${normalizeWord(word).replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`
}

function corsHeaders(request: Request, env: Env) {
  const origin = request.headers.get('Origin')
  const allowed = env.ALLOWED_ORIGINS?.split(',').map((item) => item.trim()).filter(Boolean)
  if (!origin || (allowed && allowed.length && !allowed.includes(origin))) return {}
  return { 'Access-Control-Allow-Origin': allowed?.length ? origin : '*', 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Secret', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' }
}

function requireAdmin(request: Request, env: Env) {
  if (!env.ADMIN_SECRET) return false
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  return request.headers.get('X-Admin-Secret') === env.ADMIN_SECRET || bearer === env.ADMIN_SECRET
}

function nextSundayUtc() {
  const now = new Date()
  const next = new Date(now)
  const days = (7 - now.getUTCDay()) % 7 || 7
  next.setUTCDate(now.getUTCDate() + days)
  next.setUTCHours(3, 0, 0, 0)
  return next.toISOString()
}

function weightedAlphabet(total: number) {
  const weightTotal = letters.reduce((sum, letter) => sum + alphabetWeights[letter], 0)
  const exact = letters.map((letter) => ({ letter, value: total * alphabetWeights[letter] / weightTotal }))
  const allocation = Object.fromEntries(exact.map(({ letter, value }) => [letter, Math.floor(value)]))
  let assigned = Object.values(allocation).reduce((sum, value) => sum + value, 0)
  const fractional = [...exact].sort((a, b) => (b.value - Math.floor(b.value)) - (a.value - Math.floor(a.value)))
  for (const item of fractional) {
    if (assigned >= total) break
    allocation[item.letter]++
    assigned++
  }
  return allocation as Record<string, number>
}

async function geminiGenerate(env: Env, prompt: string, schema: unknown) {
  if (!env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not configured')
  const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY })
  const sdkResponse = await ai.models.generateContent({
    model: env.GEMINI_MODEL || 'gemini-2.5-flash-lite',
    contents: prompt,
    config: { temperature: 0.6, maxOutputTokens: 14000, responseMimeType: 'application/json', responseJsonSchema: schema },
  })
  if (!sdkResponse.text) {
    throw new Error('Gemini returned empty content')
  }
  const text = sdkResponse.text
  if (!text) throw new Error('Gemini returned empty content')
  const usage = sdkResponse.usageMetadata || {}
  return {
    parsed: JSON.parse(text) as { entries?: unknown[] },
    usage: {
      promptTokens: Number(usage.promptTokenCount || 0),
      outputTokens: Number(usage.candidatesTokenCount || 0),
      totalTokens: Number(usage.totalTokenCount || 0),
    },
  }
}

function curatedSchema() {
  return {
    type: 'object',
    properties: {
      entries: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            word: { type: 'string' },
            pronunciation: { type: 'string' },
            partOfSpeech: { type: 'string' },
            banglaMeanings: { type: 'array', items: { type: 'string' } },
            banglaExplanation: { type: 'string' },
            definition: { type: 'string' },
            example: { type: 'string' },
            exampleBangla: { type: 'string' },
            synonyms: { type: 'array', items: { type: 'string' } },
            antonyms: { type: 'array', items: { type: 'string' } },
            forms: { type: 'array', items: { type: 'string' } },
            difficulty: { type: 'string' },
            category: { type: 'string' },
            aiQuality: { type: 'integer' },
            usageNotes: { type: 'string' },
            source: { type: 'string' },
          },
        },
      },
    },
  }
}

function validateCuratedEntry(entry: any) {
  if (!entry || typeof entry !== 'object') return false
  if (!/^[A-Za-z][A-Za-z -]{1,79}$/.test(String(entry.word || '').trim())) return false
  if (!Array.isArray(entry.banglaMeanings) || entry.banglaMeanings.length === 0) return false
  if (!entry.banglaMeanings.every((meaning: unknown) => typeof meaning === 'string' && /[\u0980-\u09FF]/.test(meaning))) return false
  if (typeof entry.banglaExplanation !== 'string' || !/[\u0980-\u09FF]/.test(entry.banglaExplanation)) return false
  if (typeof entry.definition !== 'string' || entry.definition.length < 25) return false
  if (typeof entry.example !== 'string' || entry.example.length < 30) return false
  if (typeof entry.exampleBangla !== 'string' || !/[\u0980-\u09FF]/.test(entry.exampleBangla)) return false
  if (!Number.isInteger(entry.aiQuality) || entry.aiQuality < 85) return false
  return true
}

function lookupSchema() {
  return {
    type: 'object', additionalProperties: false,
    required: ['word', 'pronunciation', 'partOfSpeech', 'banglaMeanings', 'banglaExplanation', 'definition', 'example', 'exampleBangla', 'forms', 'synonyms', 'antonyms', 'tags', 'difficulty', 'category', 'aiQuality', 'source'],
    properties: {
      word: { type: 'string' }, pronunciation: { type: 'string' }, partOfSpeech: { type: 'string' },
      banglaMeanings: { type: 'array', items: { type: 'string' } }, banglaExplanation: { type: 'string' },
      definition: { type: 'string' }, example: { type: 'string' }, exampleBangla: { type: 'string' },
      forms: { type: 'array', items: { type: 'object', properties: { word: { type: 'string' }, partOfSpeech: { type: 'string' }, banglaMeaning: { type: 'string' } } } },
      synonyms: { type: 'array', items: { type: 'string' } }, antonyms: { type: 'array', items: { type: 'string' } },
      tags: { type: 'array', items: { type: 'string' } }, difficulty: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
      category: { type: 'string', enum: [...categories] }, aiQuality: { type: 'integer', minimum: 70, maximum: 100 }, source: { type: 'string', enum: ['AI Generated'] },
    },
  }
}

function validLookupEntry(entry: any, requestedWord: string) {
  if (!entry || typeof entry !== 'object') return false
  if (normalizeWord(String(entry.word || '')) !== normalizeWord(requestedWord)) return false
  if (typeof entry.definition !== 'string' || entry.definition.length < 20) return false
  if (!Array.isArray(entry.banglaMeanings) || entry.banglaMeanings.length === 0) return false
  if (!entry.banglaMeanings.every((m: unknown) => typeof m === 'string' && /[\u0980-\u09FF]/.test(m))) return false
  if (typeof entry.exampleBangla !== 'string' || entry.exampleBangla.length < 10) return false
  if (!/[\u0980-\u09FF]/.test(entry.exampleBangla)) return false
  if (!Number.isInteger(entry.aiQuality) || entry.aiQuality < 70) return false
  return true
}

const lookupBuckets = new Map<string, { count: number; resetAt: number }>()

async function lookupDictionary(request: Request, env: Env) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const limit = Number(env.LOOKUP_REQUESTS_PER_MINUTE || 10)
  const now = Date.now()
  const bucket = lookupBuckets.get(ip)
  if (!bucket || bucket.resetAt <= now) lookupBuckets.set(ip, { count: 1, resetAt: now + 60000 })
  else {
    bucket.count++
    if (bucket.count > limit) return json({ error: 'Too many dictionary lookups. Please wait before retrying.' }, 429)
  }

  const body = await request.json().catch(() => null) as { word?: unknown } | null
  const word = typeof body?.word === 'string' ? body.word.trim() : ''
  if (!/^[A-Za-z][A-Za-z '-]{1,79}$/.test(word)) return json({ error: 'Enter a valid English word.' }, 400)
  const normalized = normalizeWord(word)

  const existing = await env.DB.prepare('SELECT payload FROM vocabulary WHERE normalized_word=? LIMIT 1').bind(normalized).first<{ payload: string }>()
  if (existing) {
    await env.DB.prepare('INSERT INTO lookup_usage(normalized_word,cache_hit,success,saved) VALUES(?,?,?,?)').bind(normalized, 1, 1, 0).run()
    return json({ source: 'existing', saved: false, entry: JSON.parse(existing.payload), message: 'Found in the existing database. No Gemini request was made.' })
  }

  const cached = await env.DB.prepare('SELECT payload,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd FROM lookup_cache WHERE normalized_word=?').bind(normalized).first()
  let entry: any
  let cacheHit = false
  let usage: { promptTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd: number }
  if (cached) {
    cacheHit = true
    entry = JSON.parse(String(cached.payload))
    usage = { promptTokens: Number(cached.prompt_tokens), outputTokens: Number(cached.output_tokens), totalTokens: Number(cached.total_tokens), estimatedCostUsd: Number(cached.estimated_cost_usd) }
  } else {
    const prompt = `Generate one complete, accurate English-to-Bangla dictionary entry for "${word}" for Bangladeshi BCS and IELTS learners. Do not invent uncertain IPA, word forms, synonyms, antonyms or meanings. Leave uncertain optional fields empty. Return natural Bangla meanings and natural Bangla example translation.`
    try {
      const result = await geminiGenerate(env, prompt, lookupSchema())
      entry = result.parsed
      usage = { ...result.usage, estimatedCostUsd: 0 }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gemini lookup failed'
      await env.DB.prepare('INSERT INTO lookup_usage(normalized_word,cache_hit,success,saved,error) VALUES(?,?,?,?,?)').bind(normalized, 0, 0, 0, message).run()
      if (/429|quota|resource exhausted/i.test(message)) return json({ error: 'Gemini quota limit reached. Please retry later.' }, 429)
      return json({ error: message }, 503)
    }
    if (!validLookupEntry(entry, word)) {
      await env.DB.prepare('INSERT INTO lookup_usage(normalized_word,cache_hit,success,saved,error) VALUES(?,?,?,?,?)').bind(normalized, 0, 0, 0, 'Invalid Gemini dictionary entry').run()
      return json({ error: 'Gemini returned an invalid or unreliable dictionary entry.' }, 422)
    }
    await env.DB.prepare(`INSERT INTO lookup_cache(normalized_word,payload,confidence,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd)
      VALUES(?,?,?,?,?,?,?) ON CONFLICT(normalized_word) DO UPDATE SET payload=excluded.payload,updated_at=CURRENT_TIMESTAMP`).bind(normalized, JSON.stringify(entry), Number(entry.aiQuality), usage.promptTokens, usage.outputTokens, usage.totalTokens, usage.estimatedCostUsd).run()
  }

  const stableIdValue = stableId(String(entry.word || word))
  const payload = { ...entry, id: stableIdValue, word: String(entry.word || word).trim().replace(/\s+/g, ' '), generationDate: new Date().toISOString(), source: 'AI Generated' }
  let saved = false
  try {
    const duplicate = await env.DB.prepare('SELECT id,payload FROM vocabulary WHERE normalized_word=? LIMIT 1').bind(normalized).first()
    if (!duplicate) {
      const insert = await env.DB.prepare(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(normalized_word) DO NOTHING`).bind(stableIdValue, normalized, payload.word, JSON.stringify(payload), String(entry.category), String(entry.difficulty), Number(entry.aiQuality), 'AI Generated', normalized[0].toUpperCase(), null).run()
      saved = Number(insert.meta.changes || 0) > 0
    }
  } catch {
    return json({ error: 'Could not save dictionary entry.' }, 500)
  }

  await env.DB.prepare(`INSERT INTO lookup_usage(normalized_word,cache_hit,success,saved,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd)
    VALUES(?,?,?,?,?,?,?,?)`).bind(normalized, cacheHit ? 1 : 0, 1, saved ? 1 : 0, usage.promptTokens, usage.outputTokens, usage.totalTokens, usage.estimatedCostUsd).run()
  return json({ source: cacheHit ? 'cache' : 'gemini', saved, entry: payload, message: saved ? 'The new word was automatically saved and is now available offline.' : 'The word is already saved.' })
}

async function boundedGeneration(env: Env) {
  if (!env.GEMINI_API_KEY) return json({ error: 'GEMINI_API_KEY is not configured' }, 503)
  const week = isoWeek()
  const existing = await env.DB.prepare('SELECT * FROM generation_jobs WHERE week_id=?').bind(week).first<any>()
  if (existing && ['running', 'completed'].includes(existing.status)) return json({ weekId: week, status: existing.status, published: existing.published, target: 300 })

  let job = existing
  if (!job) {
    const id = `week-${week}-gemini`
    await env.DB.prepare(`INSERT INTO generation_jobs(id,week_id,status,target,provider) VALUES(?,?,?,?,?)`).bind(id, week, 'running', 300, 'Gemini').run()
    job = { id, week_id: week, published: 0 }
  } else {
    await env.DB.prepare("UPDATE generation_jobs SET status='running',error=NULL,completed_at=NULL WHERE week_id=?").bind(week).run()
  }

  const batchSize = Math.min(Number(env.GENERATION_BATCH_SIZE || 4), 6)
  const requestLimit = Number(env.GEMINI_REQUEST_LIMIT_PER_JOB || 20)
  const coverageRow = await env.DB.prepare('SELECT letter,COUNT(*) AS count FROM vocabulary WHERE generation_week=? GROUP BY letter').bind(week).all<{ letter: string; count: number }>()
  const coverage: Record<string, number> = Object.fromEntries(letters.map((letter) => [letter, 0]))
  for (const row of coverageRow.results || []) if (row.letter) coverage[row.letter] = Number(row.count)

  let requests = 0
  let promptTokens = 0
  let outputTokens = 0
  let totalTokens = 0
  let published = Number(job.published || 0)

  for (const category of categories) {
    const categoryTarget = targets[category]
    const allocation = weightedAlphabet(categoryTarget)
    for (const letter of letters) {
      if (published >= 300) break
      const needed = allocation[letter]
      if (!needed) continue
      const existingCount = await env.DB.prepare("SELECT COUNT(*) AS count FROM vocabulary WHERE generation_week=? AND category=? AND letter=?").bind(week, category, letter).first<{ count: number }>()
      const letterPublished = Number(existingCount?.count || 0)
      if (letterPublished >= needed) continue
      if (requests >= requestLimit) {
        await env.DB.prepare("UPDATE generation_jobs SET status='paused_limit',quota_state='limit_reached',alphabetical_coverage=?,category_coverage=? WHERE week_id=?").bind(JSON.stringify(coverage), '{}', week).run()
        return json({ weekId: week, status: 'paused_limit', published, target: 300 })
      }

      const requested = Math.min(batchSize, needed - letterPublished)
      const prompt = `Generate ${requested} high-quality unique English vocabulary entries beginning with ${letter}. Category: ${category}. Bangladeshi BCS/IELTS context. Do not invent uncertain data. Leave uncertain optional fields empty. Return JSON {"entries":[...]}.`
      try {
        const response = await geminiGenerate(env, prompt, { type: 'object', properties: { entries: { type: 'array', items: { type: 'object' } } } })
        requests++
        promptTokens += response.usage.promptTokens
        outputTokens += response.usage.outputTokens
        totalTokens += response.usage.totalTokens
        for (const raw of response.parsed.entries || []) {
          const entry = raw as any
          if (!entry || normalizeWord(String(entry.word || '')).charAt(0) !== letter.toLowerCase()) continue
          if (!entry.word || !entry.definition || !Array.isArray(entry.banglaMeanings) || entry.banglaMeanings.length === 0) continue
          const normalized = normalizeWord(String(entry.word))
          const duplicate = await env.DB.prepare('SELECT id FROM vocabulary WHERE normalized_word=?').bind(normalized).first()
          if (duplicate) continue
          const id = stableId(normalized)
          const payload = { ...entry, id, word: String(entry.word).trim().replace(/\s+/g, ' '), source: 'AI Generated', generationDate: new Date().toISOString(), letter }
          await env.DB.prepare(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week)
            VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(normalized_word) DO NOTHING`).bind(id, normalized, payload.word, JSON.stringify(payload), category, String(entry.difficulty || 'Intermediate'), Number(entry.aiQuality || 70), 'AI Generated', letter, week).run()
          const inserted = await env.DB.prepare('SELECT id FROM vocabulary WHERE normalized_word=?').bind(normalized).first()
          if (inserted) {
            published++
            coverage[letter]++
          }
        }
        await env.DB.prepare(`INSERT INTO generation_batches(job_id,batch_number,category,letter,requested,generated,provider,prompt_tokens,output_tokens,total_tokens)
          VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(existing?.id || job.id, 1, category, letter, requested, 0, 'Gemini', response.usage.promptTokens, response.usage.outputTokens, response.usage.totalTokens).run()
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gemini generation failed'
        await env.DB.prepare(`INSERT INTO generation_batches(job_id,batch_number,category,letter,requested,failure,quota_state)
          VALUES(?,?,?,?,?,?,?)`).bind(existing?.id || job.id, 1, category, letter, requested, message, /429|quota/i.test(message) ? 'quota_exhausted' : 'retryable').run()
        if (/429|quota/i.test(message)) {
          await env.DB.prepare("UPDATE generation_jobs SET status='paused_quota',quota_state='quota_exhausted',error=?,prompt_tokens=?,output_tokens=?,total_tokens=?,alphabetical_coverage=? WHERE week_id=?").bind(message, promptTokens, outputTokens, totalTokens, JSON.stringify(coverage), week).run()
          return json({ weekId: week, status: 'paused_quota', published, target: 300 })
        }
        continue
      }
    }
  }

  const status = published >= 300 ? 'completed' : 'shortfall'
  await env.DB.prepare(`UPDATE generation_jobs SET status=?,published=?,prompt_tokens=?,output_tokens=?,total_tokens=?,alphabetical_coverage=?,category_coverage=?,completed_at=? WHERE week_id=?`).bind(status, published, promptTokens, outputTokens, totalTokens, JSON.stringify(coverage), '{}', new Date().toISOString(), week).run()
  return json({ weekId: week, status, published, target: 300 })
}

async function dailyWords(env: Env) {
  const letter = letters[Math.floor(Date.now() / 86400000) % 23]
  const rows = await env.DB.prepare('SELECT normalized_word FROM vocabulary WHERE letter=?').bind(letter).all<{ normalized_word: string }>()
  const taken = new Set((rows.results || []).map((row) => row.normalized_word))
  const prompt = `Generate 20 English vocabulary entries starting with ${letter} for Bangladesh BCS exam preparation, category "${categories[0]}", with Bangla meanings and example translation. In forms, list real forms of the word in other parts of speech, each with a Bangla meaning. Exclude: ${[...taken].join(', ')}.`
  const { parsed } = await geminiGenerate(env, prompt, { type: 'object', required: ['entries'], properties: { entries: { type: 'array', items: lookupSchema() } } })
  let added = 0
  for (const entry of (parsed.entries || []) as any[]) {
    const normalized = normalizeWord(String(entry?.word || ''))
    if (added >= 10 || taken.has(normalized) || !normalized.startsWith(letter.toLowerCase()) || !validLookupEntry(entry, normalized)) continue
    const id = stableId(normalized)
    const payload = { ...entry, id, source: 'AI Generated', generationDate: new Date().toISOString() }
    const result = await env.DB.prepare(`INSERT OR IGNORE INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter)
      VALUES(?,?,?,?,?,?,?,?,?)`).bind(id, normalized, String(entry.word).trim(), JSON.stringify(payload), categories[0], String(entry.difficulty), Number(entry.aiQuality), 'AI Generated', letter).run()
    added += Number(result.meta.changes || 0)
  }
  console.log(`Daily words added: ${added}`)
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    const cors = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    if (url.pathname === '/api/health') return json({ ok: true, weekId: isoWeek(), time: new Date().toISOString() }, 200, cors)
    if (url.pathname === '/api/ai/status') {
      const week = isoWeek()
      const job = await env.DB.prepare('SELECT * FROM generation_jobs WHERE week_id=?').bind(week).first<any>()
      const rollingWeeks = await env.DB.prepare("SELECT DISTINCT generation_week FROM vocabulary WHERE source='AI Generated' AND generation_week IS NOT NULL ORDER BY generation_week DESC LIMIT 4").all<{ generation_week: string }>()
      const weekValues = (rollingWeeks.results || []).map((row) => row.generation_week).filter(Boolean)
      const rolling = weekValues.length
        ? await env.DB.prepare(`SELECT letter,COUNT(*) AS count FROM vocabulary WHERE source='AI Generated' AND generation_week IN (${weekValues.map(() => '?').join(',')}) GROUP BY letter`).bind(...weekValues).all<{ letter: string; count: number }>()
        : { results: [] as Array<{ letter: string; count: number }> }
      const lookup = await env.DB.prepare(`SELECT COUNT(*) AS requests, SUM(cache_hit) AS cache_hits, SUM(saved) AS saved, SUM(prompt_tokens) AS prompt_tokens, SUM(output_tokens) AS output_tokens, SUM(total_tokens) AS total_tokens, SUM(estimated_cost_usd) AS estimated_cost_usd FROM lookup_usage`).first<any>()
      return json({ weekId: week, target: 300, status: job?.status || 'scheduled', published: job?.published || 0, generated: job?.generated || 0, validated: job?.validated || 0, rejected: job?.rejected || 0, duplicate: job?.duplicate_count || 0, failed: job?.failed || 0, promptTokens: job?.prompt_tokens || 0, outputTokens: job?.output_tokens || 0, totalTokens: job?.total_tokens || 0, costUsd: job?.estimated_cost_usd || 0, quotaState: job?.quota_state || 'ok', alphabeticalCoverage: job?.alphabetical_coverage ? JSON.parse(job.alphabetical_coverage) : {}, categoryCoverage: job?.category_coverage ? JSON.parse(job.category_coverage) : {}, provider: 'Gemini', fourWeekAlphabeticalCoverage: Object.fromEntries((rolling.results || []).map((row) => [row.letter, row.count])), lookupUsage: lookup || {}, lastGenerationDate: job?.completed_at || null, nextScheduledRun: nextSundayUtc(), categoryTargets: targets }, 200, cors)
    }
    if (url.pathname === '/api/ai/settings') return json({ weeklyTarget: 300, batchSize: Number(env.GENERATION_BATCH_SIZE || 4), model: env.GEMINI_MODEL || 'gemini-2.5-flash-lite', provider: 'Gemini', targets, requestLimit: Number(env.GEMINI_REQUEST_LIMIT_PER_JOB || 20) }, 200, cors)
    if (url.pathname === '/api/ai/history') {
      const history = await env.DB.prepare('SELECT * FROM generation_jobs ORDER BY started_at DESC LIMIT 52').all()
      return json({ history: history.results }, 200, cors)
    }
    if (url.pathname === '/api/dictionary/lookup' && request.method === 'POST') return lookupDictionary(request, env)
    if (url.pathname === '/api/dictionary/save' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { entry?: any } | null
      const entry = body?.entry
      const word = typeof entry?.word === 'string' ? entry.word.trim() : ''
      const normalized = normalizeWord(word)
      if (!word || !validLookupEntry(entry, word)) return json({ error: 'Invalid dictionary entry' }, 400, cors)
      const id = stableId(word)
      const payload = { ...entry, id, word: word.replace(/\s+/g, ' '), source: 'AI Generated', generationDate: new Date().toISOString() }
      const existing = await env.DB.prepare('SELECT payload FROM vocabulary WHERE normalized_word=?').bind(normalized).first()
      if (existing) return json({ saved: false, source: 'existing', entry: JSON.parse(String(existing.payload)) }, 200, cors)
      const insert = await env.DB.prepare(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week)
        VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(normalized_word) DO NOTHING`).bind(id, normalized, payload.word, JSON.stringify(payload), String(entry.category), String(entry.difficulty), Number(entry.aiQuality), 'AI Generated', normalized[0].toUpperCase(), null).run()
      return json({ saved: Number(insert.meta.changes || 0) > 0, source: 'gemini', entry: payload }, Number(insert.meta.changes || 0) > 0 ? 201 : 200, cors)
    }
    if (url.pathname === '/api/content/audit' && request.method === 'GET') {
      const total = await env.DB.prepare('SELECT COUNT(*) AS count FROM vocabulary').first<{ count: number }>()
      const placeholder = await env.DB.prepare("SELECT COUNT(*) AS count FROM vocabulary WHERE payload LIKE '%বাংলা অর্থ%' OR payload LIKE '%A careful reader%' OR payload LIKE '%Meaning unavailable%' OR payload LIKE '%N/A%'").first<{ count: number }>()
      const generic = await env.DB.prepare("SELECT COUNT(*) AS count FROM vocabulary WHERE payload LIKE '%A careful reader%' OR payload LIKE '%is used in context%'").first<{ count: number }>()
      const learning = await env.DB.prepare('SELECT COUNT(*) AS count FROM learning_status').first<{ count: number }>()
      const tests = await env.DB.prepare('SELECT COUNT(*) AS count FROM test_history').first<{ count: number }>()
      return json({ total: total?.count || 0, placeholderEntries: placeholder?.count || 0, genericExamples: generic?.count || 0, learningRows: learning?.count || 0, testRows: tests?.count || 0 }, 200, cors)
    }
    if (url.pathname === '/api/dictionary/lookup/stats') {
      const stats = await env.DB.prepare(`SELECT COUNT(*) AS requests,SUM(cache_hit) AS cache_hits,SUM(saved) AS saved,SUM(prompt_tokens) AS prompt_tokens,SUM(output_tokens) AS output_tokens,SUM(total_tokens) AS total_tokens,SUM(estimated_cost_usd) AS estimated_cost_usd FROM lookup_usage`).first()
      return json(stats || {}, 200, cors)
    }
    if (url.pathname === '/api/vocabulary/sync' && request.method === 'GET') {
      const since = url.searchParams.get('since') || '1970-01-01T00:00:00.000Z'
      const cursor = url.searchParams.get('cursor') || ''
      const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500)
      const rows = await env.DB.prepare('SELECT id,payload,updated_at FROM vocabulary WHERE updated_at>=? AND id>? ORDER BY id ASC LIMIT ?').bind(since, cursor, limit).all<{ id: string; payload: string; updated_at: string }>()
      const entries = (rows.results || []).map((row) => ({ ...JSON.parse(row.payload), id: row.id, publishedAt: row.updated_at }))
      const nextCursor = entries.length === limit ? entries[entries.length - 1].id : null
      return json({ entries, nextCursor, serverTime: new Date().toISOString() }, 200, cors)
    }
    if (url.pathname.startsWith('/api/vocabulary/by-letter/') && request.method === 'GET') {
      const letter = url.pathname.split('/').pop()?.toUpperCase() || ''
      if (!/^[A-Z]$/.test(letter)) return json({ error: 'Letter must be A-Z' }, 400, cors)
      const limit = Math.min(Number(url.searchParams.get('limit') || 100), 500)
      const rows = await env.DB.prepare('SELECT id,payload FROM vocabulary WHERE letter=? LIMIT ?').bind(letter, limit).all<{ id: string; payload: string }>()
      return json({ letter, count: rows.results?.length || 0, entries: (rows.results || []).map((row) => ({ id: row.id, ...JSON.parse(row.payload) })) }, 200, cors)
    }
    if (url.pathname === '/api/vocabulary/register-existing' && request.method === 'POST') {
      if (!requireAdmin(request, env)) return json({ error: 'Unauthorized' }, 401, cors)
      const body = await request.json().catch(() => null) as { entries?: Array<any> } | null
      let registered = 0
      for (const entry of (body?.entries || []).slice(0, 5000)) {
        const word = typeof entry?.word === 'string' ? entry.word.trim().replace(/\s+/g, ' ') : ''
        if (!word) continue
        const normalized = normalizeWord(word)
        const id = String(entry.id || `existing-${normalized.replace(/[^a-z0-9]+/g, '-')}`)
        const payload = { ...entry, id, word, source: entry.source || 'Imported' }
        const insert = await env.DB.prepare(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week)
          VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(normalized_word) DO NOTHING`).bind(id, normalized, word, JSON.stringify(payload), String(entry.category || ''), String(entry.difficulty || 'Intermediate'), Number(entry.aiQuality || 70), String(entry.source || 'Imported'), normalized[0].toUpperCase(), null).run()
        registered += Number(insert.meta.changes || 0)
      }
      return json({ registered }, 200, cors)
    }
    if (url.pathname === '/api/admin/curate-seed-batch' && request.method === 'POST') {
      const token = request.headers.get('X-Curation-Token')
      if (!env.CURATION_TOKEN || token !== env.CURATION_TOKEN) return json({ error: 'Unauthorized' }, 401, cors)
      const body = await request.json().catch(() => null) as { words?: string[]; batchIndex?: number } | null
      const words = Array.isArray(body?.words) ? body.words.slice(0, 20).map((word) => String(word).trim()).filter(Boolean) : []
      if (!words.length) return json({ error: 'words are required' }, 400, cors)

      const prompt = `Create exactly ${words.length} high-quality English dictionary entries for serious BCS and IELTS preparation. Words: ${words.join(', ')}. Use real educational meanings, natural Bangla meanings and explanations, realistic examples, accurate Bangla translations, useful synonyms and contextual distinction. Do not include filler, archaic low-utility entries or placeholder Bangla. Return JSON {"entries":[...]}.`
      try {
        const response = await geminiGenerate(env, prompt, curatedSchema())
        const entries = (response.parsed.entries || []).filter((entry: any) => {
          if (!validateCuratedEntry(entry)) return false
          return words.some((word) => normalizeWord(String(entry.word)) === normalizeWord(word))
        })

        let accepted = 0
        const rejected = (response.parsed.entries?.length || 0) - entries.length
        for (const entry of entries) {
          const word = String(entry.word).trim().replace(/\s+/g, ' ')
          const normalized = normalizeWord(word)
          const existing = await env.DB.prepare('SELECT source FROM vocabulary WHERE normalized_word=?').bind(normalized).first<{ source: string }>()
          if (existing?.source && ['AI Generated', 'Imported'].includes(existing.source)) continue
          const id = stableId(word)
          const payload = { ...entry, id, word, source: 'Verified Curated', qualityStatus: 'Verified', generationDate: new Date().toISOString() }
          await env.DB.prepare(`INSERT INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter,generation_week)
            VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(normalized_word) DO UPDATE SET
            payload=excluded.payload,word=excluded.word,category=excluded.category,difficulty=excluded.difficulty,confidence=excluded.confidence,
            source='Verified Curated',letter=excluded.letter,generation_week=excluded.generation_week,updated_at=CURRENT_TIMESTAMP`).bind(id, normalized, word, JSON.stringify(payload), String(entry.category), String(entry.difficulty), Number(entry.aiQuality), 'Verified Curated', normalized[0].toUpperCase(), null).run()
          accepted++
        }
        await env.DB.prepare(`INSERT INTO generation_jobs(id,week_id,status,target,provider) VALUES(?,?,?,?,?) ON CONFLICT(week_id) DO UPDATE SET status='running',provider='Gemini'`).bind(`curated-${isoWeek()}`, isoWeek(), 'running', 800, 'Gemini').run()
        await env.DB.prepare(`INSERT INTO generation_batches(job_id,batch_number,category,letter,requested,generated,validated,rejected,duplicate_count)
          VALUES(?,?,?,?,?,?,?,?,?)`).bind(`curated-${isoWeek()}`, 1, 'Curated replacement', '', words.length, response.parsed.entries?.length || 0, entries.length, rejected, 0).run()
        return json({ accepted, rejected, entries }, 200, cors)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gemini curation failed'
        return json({ error: message }, /429|quota/i.test(message) ? 429 : 503, cors)
      }
    }

    if (url.pathname === '/api/admin/finalize-curated-seed' && request.method === 'POST') {
      const token = request.headers.get('X-Curation-Token')
      if (!env.CURATION_TOKEN || token !== env.CURATION_TOKEN) return json({ error: 'Unauthorized' }, 401, cors)
      const result = await env.DB.prepare("SELECT COUNT(*) AS count FROM vocabulary WHERE source IN ('Curated Seed','Verified Curated')").first<{ count: number }>()
      const count = Number(result?.count || 0)
      if (count < 800) return json({ error: `Only ${count} curated entries exist; replacement was not finalized.` }, 409, cors)
      await env.DB.prepare("DELETE FROM vocabulary WHERE source='Seed'").run()
      return json({ finalized: true, curatedCount: count }, 200, cors)
    }

    if (url.pathname === '/api/admin/generate' && request.method === 'POST') {
      if (!requireAdmin(request, env)) return json({ error: 'Unauthorized' }, 401, cors)
      return boundedGeneration(env)
    }
    if (url.pathname === '/api/learning/sync' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { deviceId?: string; updates?: Array<any> } | null
      if (!body?.deviceId || !Array.isArray(body.updates)) return json({ error: 'deviceId and updates are required' }, 400, cors)
      let received = 0
      for (const update of body.updates.slice(0, 1000)) {
        if (!update?.wordId) continue
        await env.DB.prepare(`INSERT INTO learning_status(word_id,device_id,status,favorite,easy_count,medium_count,difficult_count,next_review,last_reviewed,learned_at,notes,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(word_id) DO UPDATE SET
          device_id=excluded.device_id,status=excluded.status,favorite=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.favorite ELSE learning_status.favorite END,
          easy_count=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.easy_count ELSE learning_status.easy_count END,
          medium_count=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.medium_count ELSE learning_status.medium_count END,
          difficult_count=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.difficult_count ELSE learning_status.difficult_count END,
          next_review=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.next_review ELSE learning_status.next_review END,
          last_reviewed=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.last_reviewed ELSE learning_status.last_reviewed END,
          learned_at=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.learned_at ELSE learning_status.learned_at END,
          notes=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.notes ELSE learning_status.notes END,
          updated_at=CASE WHEN excluded.updated_at>=learning_status.updated_at THEN excluded.updated_at ELSE learning_status.updated_at END`).bind(update.wordId, body.deviceId, update.status || 'New', update.favorite ? 1 : 0, update.easyCount || 0, update.mediumCount || 0, update.difficultCount || 0, update.nextReview ? new Date(update.nextReview).toISOString() : null, update.lastReviewed ? new Date(update.lastReviewed).toISOString() : null, update.learnedAt ? new Date(update.learnedAt).toISOString() : null, update.notes || null, new Date(update.updatedAt || Date.now()).toISOString()).run()
        received++
      }
      return json({ received }, 200, cors)
    }
    if (url.pathname === '/api/test-history/sync' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { deviceId?: string; tests?: Array<any> } | null
      if (!body?.deviceId || !Array.isArray(body.tests)) return json({ error: 'deviceId and tests are required' }, 400, cors)
      let received = 0
      for (const test of body.tests.slice(0, 1000)) {
        const syncId = `${body.deviceId}-${test.mode}-${test.completedAt || test.id || Date.now()}`
        await env.DB.prepare(`INSERT INTO test_history(sync_id,device_id,mode,completed_at,total,correct,incorrect,unanswered,score,max_score,time_consumed,answers)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(sync_id) DO NOTHING`).bind(syncId, body.deviceId, String(test.mode), new Date(test.completedAt || Date.now()).toISOString(), Number(test.total || 0), Number(test.correct || 0), Number(test.incorrect || 0), Number(test.unanswered || 0), Number(test.score || 0), Number(test.maxScore || 0), Number(test.timeConsumed || 0), JSON.stringify(test.answers || [])).run()
        received++
      }
      return json({ received }, 200, cors)
    }
    if (url.pathname === '/api/settings/sync' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { settings?: Array<{ key: string; value: unknown }> } | null
      if (!Array.isArray(body?.settings)) return json({ error: 'settings are required' }, 400, cors)
      for (const setting of body.settings.slice(0, 500)) {
        await env.DB.prepare(`INSERT INTO app_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP`).bind(String(setting.key), JSON.stringify(setting.value)).run()
      }
      return json({ received: body.settings.length }, 200, cors)
    }
    if ((url.pathname === '/api/generate/cron' || url.pathname === '/api/admin/generate') && request.method === 'POST') {
      if (!requireAdmin(request, env)) return json({ error: 'Unauthorized' }, 401, cors)
      return boundedGeneration(env)
    }

    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404, cors)
    return env.ASSETS.fetch(request)
  },

  async scheduled(_event: ScheduledEvent, env: Env) {
    await dailyWords(env)
  },
} satisfies ExportedHandler<Env>
