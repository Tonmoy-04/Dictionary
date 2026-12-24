import crypto from 'node:crypto'
import { pool } from './db.js'
import { GeminiVocabularyProvider, isQuotaError, isTransientProviderError } from './gemini.js'
import { categories, generatedWordSchema, isValidGeneratedWord, normalizeWord, nearDuplicateWord, stableVocabularyId, type GeneratedWord } from './quality.js'

export interface WeeklyTargets {
  'BCS and Bangladesh competitive exams': number
  'Advanced IELTS vocabulary': number
  'Academic vocabulary': number
  'Synonyms, antonyms and commonly confused words': number
  'Advanced English': number
}

export const defaultTargets: WeeklyTargets = {
  'BCS and Bangladesh competitive exams': 90,
  'Advanced IELTS vocabulary': 75,
  'Academic vocabulary': 60,
  'Synonyms, antonyms and commonly confused words': 45,
  'Advanced English': 30,
}

export const alphabetWeights: Record<string, number> = {
  A: 38, B: 30, C: 37, D: 28, E: 30, F: 22,
  G: 20, H: 28, I: 17, J: 8, K: 15, L: 12,
  M: 24, N: 18, O: 23, P: 24, Q: 8, R: 38,
  S: 24, T: 18, U: 13, V: 8, W: 8, X: 3, Y: 3, Z: 3,
}

export function configuredTargets(): WeeklyTargets {
  if (!process.env.GENERATION_TARGETS_JSON) return defaultTargets
  try {
    const parsed = JSON.parse(process.env.GENERATION_TARGETS_JSON) as Partial<WeeklyTargets>
    return {
      'BCS and Bangladesh competitive exams': Number(parsed['BCS and Bangladesh competitive exams'] ?? 90),
      'Advanced IELTS vocabulary': Number(parsed['Advanced IELTS vocabulary'] ?? 75),
      'Academic vocabulary': Number(parsed['Academic vocabulary'] ?? 60),
      'Synonyms, antonyms and commonly confused words': Number(parsed['Synonyms, antonyms and commonly confused words'] ?? 45),
      'Advanced English': Number(parsed['Advanced English'] ?? 30),
    }
  } catch {
    return defaultTargets
  }
}

export function isoWeekId(date = new Date()) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const day = utc.getUTCDay() || 7
  utc.setUTCDate(utc.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1))
  const week = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `${utc.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

export function weightedAlphabetAllocation(total: number) {
  const letters = Object.keys(alphabetWeights)
  const weightTotal = letters.reduce((sum, letter) => sum + alphabetWeights[letter], 0)
  const exact = letters.map((letter) => ({ letter, value: (total * alphabetWeights[letter]) / weightTotal }))
  const allocation = Object.fromEntries(exact.map(({ letter, value }) => [letter, Math.floor(value)]))
  let assigned = Object.values(allocation).reduce((sum, value) => sum + value, 0)
  const remainder = [...exact].sort((a, b) => (b.value - Math.floor(b.value)) - (a.value - Math.floor(a.value)))
  for (const item of remainder) {
    if (assigned >= total) break
    allocation[item.letter]++
    assigned++
  }
  return allocation as Record<string, number>
}

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

function responseSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['entries'],
    properties: {
      entries: {
        type: 'array',
        maxItems: 12,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['word', 'pronunciation', 'partOfSpeech', 'banglaMeanings', 'definition', 'example', 'exampleBangla', 'forms', 'synonyms', 'antonyms', 'tags', 'difficulty', 'category', 'letter', 'aiQuality', 'source'],
          properties: {
            word: { type: 'string' }, pronunciation: { type: 'string' }, partOfSpeech: { type: 'string' },
            banglaMeanings: { type: 'array', items: { type: 'string' }, minItems: 1 }, definition: { type: 'string' },
            example: { type: 'string' }, exampleBangla: { type: 'string' },
            forms: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['word', 'partOfSpeech', 'banglaMeaning'], properties: { word: { type: 'string' }, partOfSpeech: { type: 'string' }, banglaMeaning: { type: 'string' } } } },
            synonyms: { type: 'array', items: { type: 'string' } }, antonyms: { type: 'array', items: { type: 'string' } },
            tags: { type: 'array', items: { type: 'string', enum: ['BCS', 'IELTS', 'Important', 'Academic', 'Confusable'] } },
            difficulty: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
            category: { type: 'string', enum: [...categories] },
            letter: { type: 'string', pattern: '^[A-Z]$' }, aiQuality: { type: 'integer', minimum: 70, maximum: 100 },
            source: { type: 'string', enum: ['AI Generated'] },
          },
        },
      },
    },
  }
}

async function existingWords() {
  const result = await pool.query<{ normalized_word: string }>('SELECT normalized_word FROM ai_vocabulary')
  return result.rows.map((row) => row.normalized_word)
}

async function getCachedBatch(cacheKey: string) {
  const result = await pool.query<{ payload: { entries: unknown[]; usage: { promptTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd: number } } }>('SELECT payload FROM generation_cache WHERE cache_key=$1', [cacheKey])
  return result.rows[0]?.payload
}

async function cacheBatch(cacheKey: string, result: { entries: unknown[]; usage: { promptTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd: number } }) {
  await pool.query(`INSERT INTO generation_cache(cache_key,provider,payload,confidence)
    VALUES($1,'Gemini',$2,$3)
    ON CONFLICT(cache_key) DO UPDATE SET payload=EXCLUDED.payload`, [cacheKey, result, 70])
}

export async function runWeeklyGeneration(options: { manual?: boolean; targets?: WeeklyTargets; maxRetries?: number } = {}) {
  if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is required')
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')

  const weekId = isoWeekId()
  const existingJob = await pool.query<{ id: string; status: string; published: number }>('SELECT id,status,published FROM generation_jobs WHERE week_id=$1', [weekId])
  if (existingJob.rowCount && existingJob.rows[0].status === 'running') {
    return { weekId, status: 'running', jobId: existingJob.rows[0].id, published: existingJob.rows[0].published }
  }
  if (existingJob.rowCount && existingJob.rows[0].status === 'completed') {
    return { weekId, status: existingJob.rows[0].status, jobId: existingJob.rows[0].id, published: existingJob.rows[0].published }
  }

  const targets = options.targets ?? configuredTargets()
  const target = Object.values(targets).reduce((sum, value) => sum + value, 0)
  if (target !== 300) throw new Error(`Configured weekly total must be exactly 300; received ${target}`)
  const jobId = `${weekId}-gemini-${crypto.createHash('sha256').update(weekId).digest('hex').slice(0, 12)}`
  await pool.query(`INSERT INTO generation_jobs(id,week_id,status,target,provider) VALUES($1,$2,'running',$3,'Gemini')
    ON CONFLICT(week_id) DO UPDATE SET status='running', provider='Gemini', error=NULL, started_at=now()`, [jobId, weekId, target])

  const provider = new GeminiVocabularyProvider(process.env.GEMINI_API_KEY)
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'
  const batchSize = Math.min(Number(process.env.GENERATION_BATCH_SIZE || 8), 12)
  const maxRetries = options.maxRetries ?? Number(process.env.GENERATION_MAX_RETRIES || 12)
  const requestLimit = Number(process.env.GEMINI_REQUEST_LIMIT_PER_JOB || 100)
  const costLimit = Number(process.env.GEMINI_MAX_ESTIMATED_COST_USD || 0)
  const inputCost = Number(process.env.GEMINI_ESTIMATED_COST_PER_1M_INPUT || 0)
  const outputCost = Number(process.env.GEMINI_ESTIMATED_COST_PER_1M_OUTPUT || 0)

  const currentWeekCount = await pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM ai_vocabulary WHERE generation_week=$1 AND source='AI Generated'", [weekId])
  let published = Number(currentWeekCount.rows[0]?.count || 0)
  let promptTokens = 0
  let outputTokens = 0
  let totalTokens = 0
  let estimatedCostUsd = 0
  let requests = 0
  const counters = { generated: 0, validated: 0, rejected: 0, duplicate: 0, failed: 0 }
  const alphabeticalCoverage: Record<string, number> = Object.fromEntries(Object.keys(alphabetWeights).map((letter) => [letter, 0]))
  const categoryCoverage: Record<string, number> = Object.fromEntries(categories.map((category) => [category, 0]))
  const letterRows = await pool.query<{ letter: string; count: string }>("SELECT letter,COUNT(*)::text AS count FROM ai_vocabulary WHERE generation_week=$1 AND source='AI Generated' GROUP BY letter", [weekId])
  for (const row of letterRows.rows) if (row.letter) alphabeticalCoverage[row.letter] = Number(row.count)
  const categoryRows = await pool.query<{ category: string; count: string }>("SELECT category,COUNT(*)::text AS count FROM ai_vocabulary WHERE generation_week=$1 AND source='AI Generated' GROUP BY category", [weekId])
  for (const row of categoryRows.rows) categoryCoverage[row.category] = Number(row.count)

  try {
    for (const category of categories) {
      const categoryTarget = targets[category]
      const letterAllocation = weightedAlphabetAllocation(categoryTarget)
      for (const letter of Object.keys(letterAllocation)) {
        const letterTarget = letterAllocation[letter]
        if (letterTarget <= 0) continue
        const letterCount = await pool.query<{ count: string }>("SELECT COUNT(*)::text AS count FROM ai_vocabulary WHERE generation_week=$1 AND category=$2 AND letter=$3 AND source='AI Generated'", [weekId, category, letter])
        let letterPublished = Number(letterCount.rows[0]?.count || 0)
        let retries = 0

        if (letterPublished >= letterTarget) continue
        while (letterPublished < letterTarget && retries < maxRetries) {
          if (requests >= requestLimit || estimatedCostUsd > costLimit) {
            await pool.query(`UPDATE generation_jobs SET status='paused_limit', quota_state='limit_reached', error=$1, prompt_tokens=$2, output_tokens=$3, total_tokens=$4, estimated_cost_usd=$5, alphabetical_coverage=$6, category_coverage=$7, completed_at=NULL WHERE id=$8`, ['Configured Gemini request or estimated-cost limit reached', promptTokens, outputTokens, totalTokens, estimatedCostUsd, JSON.stringify(alphabeticalCoverage), JSON.stringify(categoryCoverage), jobId])
            return { weekId, status: 'paused_limit', jobId, published, target, shortfall: target - published, ...counters }
          }

          const requested = Math.min(batchSize, letterTarget - letterPublished + 4)
          const prompt = `Generate ${requested} high-quality English vocabulary entries for Bangladeshi BCS/IELTS learners. Category: ${category}. Every headword must begin with ${letter}. Avoid inflection-only entries and infrequent low-quality words. Do not invent IPA pronunciation, word forms, synonyms, antonyms, or translations. Leave optional uncertain fields empty. Return natural Bangla meanings and natural Bangla translation of each example. The JSON letter field must be ${letter}. Existing normalized headwords to avoid: ${(await existingWords()).slice(-800).join(', ')}`
          const cacheKey = crypto.createHash('sha256').update(`${weekId}|${category}|${letter}|${retries}|${requested}`).digest('hex')

          try {
            let result = await getCachedBatch(cacheKey)
            if (!result) {
              result = await provider.generateBatch(prompt, responseSchema(), model)
              requests++
              promptTokens += result.usage.promptTokens
              outputTokens += result.usage.outputTokens
              totalTokens += result.usage.totalTokens
              const batchEstimated = (result.usage.promptTokens / 1000000) * inputCost + (result.usage.outputTokens / 1000000) * outputCost
              estimatedCostUsd += batchEstimated
              result.usage.estimatedCostUsd = batchEstimated
              await cacheBatch(cacheKey, result)
            }

            counters.generated += result.entries.length
            let batchValidated = 0
            let batchRejected = 0
            let batchDuplicate = 0

            for (const raw of result.entries) {
              const parsed = generatedWordSchema.safeParse(raw)
              if (!parsed.success || !isValidGeneratedWord(raw)) {
                batchRejected++
                counters.rejected++
                continue
              }
              batchValidated++
              counters.validated++
              const entry: GeneratedWord = parsed.data
              if (entry.letter !== letter || normalizeWord(entry.word)[0]?.toUpperCase() !== letter) {
                batchRejected++
                counters.rejected++
                continue
              }

              const normalized = normalizeWord(entry.word)
              const existing = await existingWords()
              const again = await pool.query('SELECT 1 FROM ai_vocabulary WHERE normalized_word=$1', [normalized])
              if (again.rowCount || nearDuplicateWord(entry.word, existing)) {
                batchDuplicate++
                counters.duplicate++
                continue
              }

              const stableId = stableVocabularyId(entry.word)
              const generationDate = entry.generationDate || new Date().toISOString()
              const payload = { ...entry, id: stableId, word: entry.word.trim().replace(/\s+/g, ' '), generationDate, source: 'AI Generated', letter }
              await pool.query(`INSERT INTO ai_vocabulary(stable_id,normalized_word,word,payload,category,difficulty,confidence,source,generation_date,letter,generation_week,provider)
                VALUES($1,$2,$3,$4,$5,$6,$7,'AI Generated',$8,$9,$10,'Gemini')
                ON CONFLICT(normalized_word) DO NOTHING`, [stableId, normalized, payload.word, payload, entry.category, entry.difficulty, entry.aiQuality, generationDate, letter, weekId])
              const inserted = await pool.query('SELECT 1 FROM ai_vocabulary WHERE normalized_word=$1', [normalized])
              if (inserted.rowCount) {
                published++
                letterPublished++
                alphabeticalCoverage[letter]++
                categoryCoverage[category]++
              }
              if (published >= target) break
            }

            await pool.query(`INSERT INTO generation_batches(job_id,batch_number,category,letter,requested,generated,validated,rejected,duplicate,provider,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd)
              VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'Gemini',$10,$11,$12,$13)`, [jobId, retries + 1, category, letter, requested, result.entries.length, batchValidated, batchRejected, batchDuplicate, result.usage.promptTokens, result.usage.outputTokens, result.usage.totalTokens, result.usage.estimatedCostUsd])
            retries++
          } catch (error) {
            counters.failed++
            retries++
            if (isQuotaError(error)) {
              await pool.query(`UPDATE generation_jobs SET status='paused_quota',quota_state='quota_exhausted',error=$1,prompt_tokens=$2,output_tokens=$3,total_tokens=$4,estimated_cost_usd=$5,alphabetical_coverage=$6,category_coverage=$7,completed_at=NULL WHERE id=$8`, ['Gemini free-tier quota or HTTP 429 limit reached. Generation is paused and can resume automatically when quota is available.', promptTokens, outputTokens, totalTokens, estimatedCostUsd, JSON.stringify(alphabeticalCoverage), JSON.stringify(categoryCoverage), jobId])
              await pool.query(`INSERT INTO generation_batches(job_id,batch_number,category,letter,requested,provider,quota_state,failure)
                VALUES($1,$2,$3,$4,$5,'Gemini','quota_exhausted',$6)`, [jobId, retries, category, letter, requested, error instanceof Error ? error.message : 'Gemini HTTP 429/quota exhaustion'])
              return { weekId, status: 'paused_quota', jobId, published, target, shortfall: target - published, ...counters }
            }

            await pool.query(`INSERT INTO generation_batches(job_id,batch_number,category,letter,requested,provider,quota_state,failure)
              VALUES($1,$2,$3,$4,$5,'Gemini',$6,$7)`, [jobId, retries, category, letter, requested, isTransientProviderError(error) ? 'retryable' : 'failed', error instanceof Error ? error.message : 'Gemini generation failure'])
            await sleep(500 * 2 ** Math.min(retries, 6))
          }
        }
        if (published >= target) break
      }
      if (published >= target) break
    }

    const shortfall = Math.max(0, target - published)
    const status = shortfall === 0 ? 'completed' : 'shortfall'
    await pool.query(`UPDATE generation_jobs SET status=$1,published=$2,generated=$3,validated=$4,rejected=$5,duplicate=$6,failed=$7,prompt_tokens=$8,output_tokens=$9,total_tokens=$10,estimated_cost_usd=$11,provider='Gemini',quota_state='ok',alphabetical_coverage=$12,category_coverage=$13,error=$14,completed_at=now() WHERE id=$15`, [status, published, counters.generated, counters.validated, counters.rejected, counters.duplicate, counters.failed, promptTokens, outputTokens, totalTokens, estimatedCostUsd, JSON.stringify(alphabeticalCoverage), JSON.stringify(categoryCoverage), shortfall ? `Target shortfall: ${shortfall} entries` : null, jobId])
    await pool.query(`INSERT INTO generation_statistics(week_id,generated,validated,rejected,duplicate,published,failed,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd,alphabetical_coverage,category_coverage,provider,quota_state)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Gemini','ok')
      ON CONFLICT(week_id) DO UPDATE SET generated=EXCLUDED.generated,validated=EXCLUDED.validated,rejected=EXCLUDED.rejected,duplicate=EXCLUDED.duplicate,published=EXCLUDED.published,failed=EXCLUDED.failed,prompt_tokens=EXCLUDED.prompt_tokens,output_tokens=EXCLUDED.output_tokens,total_tokens=EXCLUDED.total_tokens,estimated_cost_usd=EXCLUDED.estimated_cost_usd,alphabetical_coverage=EXCLUDED.alphabetical_coverage,category_coverage=EXCLUDED.category_coverage,provider='Gemini',quota_state='ok',updated_at=now()`, [weekId, counters.generated, counters.validated, counters.rejected, counters.duplicate, published, counters.failed, promptTokens, outputTokens, totalTokens, estimatedCostUsd, JSON.stringify(alphabeticalCoverage), JSON.stringify(categoryCoverage)])

    return { weekId, status, jobId, published, target, shortfall, ...counters, promptTokens, outputTokens, totalTokens, estimatedCostUsd, alphabeticalCoverage, categoryCoverage }
  } catch (error) {
    await pool.query(`UPDATE generation_jobs SET status='failed',failed=failed+1,error=$1,completed_at=now(),provider='Gemini' WHERE id=$2`, [error instanceof Error ? error.message : 'Unknown Gemini failure', jobId])
    throw error
  }
}
