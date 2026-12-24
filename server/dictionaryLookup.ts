import { z } from 'zod'
import { pool } from './db.js'
import { GeminiVocabularyProvider, isQuotaError } from './gemini.js'
import { categories, isValidGeneratedWord, normalizeWord, stableVocabularyId } from './quality.js'

export const lookupSchema = z.object({
  word: z.string().trim().min(2).max(80).regex(/^[A-Za-z][A-Za-z '-]*$/),
  pronunciation: z.string().max(100).optional().default(''),
  partOfSpeech: z.string().trim().min(2).max(50),
  banglaMeanings: z.array(z.string().trim().min(1).max(150)).min(1).max(5),
  banglaExplanation: z.string().trim().max(700).optional().default(''),
  definition: z.string().trim().min(20).max(500),
  example: z.string().trim().min(20).max(500),
  exampleBangla: z.string().trim().min(10).max(700),
  forms: z.array(z.object({
    word: z.string().trim().min(2).max(80),
    partOfSpeech: z.string().trim().min(2).max(50),
    banglaMeaning: z.string().trim().min(1).max(150),
  })).max(8).default([]),
  synonyms: z.array(z.string().trim().min(2).max(80)).max(10).default([]),
  antonyms: z.array(z.string().trim().min(2).max(80)).max(10).default([]),
  tags: z.array(z.enum(['BCS', 'IELTS', 'Important', 'Academic', 'Confusable'])).max(8).default([]),
  difficulty: z.enum(['Beginner', 'Intermediate', 'Advanced']),
  category: z.enum(categories),
  aiQuality: z.number().int().min(70).max(100),
  source: z.literal('AI Generated').default('AI Generated'),
}).strict()

export function validateLookupWord(word: string) {
  if (!/^[A-Za-z][A-Za-z '-]{1,79}$/.test(word.trim())) return false
  return normalizeWord(word).length >= 2
}

export function lookupResponseSchema() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['word', 'pronunciation', 'partOfSpeech', 'banglaMeanings', 'banglaExplanation', 'definition', 'example', 'exampleBangla', 'forms', 'synonyms', 'antonyms', 'tags', 'difficulty', 'category', 'aiQuality', 'source'],
    properties: {
      word: { type: 'string' }, pronunciation: { type: 'string' }, partOfSpeech: { type: 'string' },
      banglaMeanings: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 },
      banglaExplanation: { type: 'string' }, definition: { type: 'string' }, example: { type: 'string' },
      exampleBangla: { type: 'string' },
      forms: { type: 'array', maxItems: 8, items: { type: 'object', additionalProperties: false, required: ['word', 'partOfSpeech', 'banglaMeaning'], properties: { word: { type: 'string' }, partOfSpeech: { type: 'string' }, banglaMeaning: { type: 'string' } } } },
      synonyms: { type: 'array', maxItems: 10, items: { type: 'string' } }, antonyms: { type: 'array', maxItems: 10, items: { type: 'string' } },
      tags: { type: 'array', maxItems: 8, items: { type: 'string', enum: ['BCS', 'IELTS', 'Important', 'Academic', 'Confusable'] } },
      difficulty: { type: 'string', enum: ['Beginner', 'Intermediate', 'Advanced'] },
      category: { type: 'string', enum: [...categories] }, aiQuality: { type: 'integer', minimum: 70, maximum: 100 },
      source: { type: 'string', enum: ['AI Generated'] },
    },
  }
}

export interface LookupOutcome {
  source: 'existing' | 'cache' | 'gemini'
  entry: Record<string, unknown>
  saved: boolean
  usage: { promptTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd: number }
}

export async function lookupAndSaveWord(word: string): Promise<LookupOutcome> {
  if (!validateLookupWord(word)) throw new Error('Enter a valid English word')
  const normalized = normalizeWord(word)

  const existing = await pool.query<{ stable_id: string; payload: Record<string, unknown> }>('SELECT stable_id,payload FROM ai_vocabulary WHERE normalized_word=$1 LIMIT 1', [normalized])
  if (existing.rowCount) {
    await pool.query(`INSERT INTO dictionary_lookup_usage(normalized_word,cache_hit,success,saved) VALUES($1,true,true,false)`, [normalized])
    return { source: 'existing', entry: existing.rows[0].payload, saved: false, usage: { promptTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0 } }
  }

  const cached = await pool.query<{ payload: Record<string, unknown>; prompt_tokens: string; output_tokens: string; total_tokens: string; estimated_cost_usd: string }>('SELECT payload,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd FROM dictionary_lookup_cache WHERE normalized_word=$1', [normalized])
  let entry: Record<string, unknown>
  let usage: { promptTokens: number; outputTokens: number; totalTokens: number; estimatedCostUsd: number }
  let cacheHit = false

  if (cached.rowCount) {
    cacheHit = true
    entry = cached.rows[0].payload
    usage = {
      promptTokens: Number(cached.rows[0].prompt_tokens),
      outputTokens: Number(cached.rows[0].output_tokens),
      totalTokens: Number(cached.rows[0].total_tokens),
      estimatedCostUsd: Number(cached.rows[0].estimated_cost_usd),
    }
  } else {
    if (!process.env.GEMINI_API_KEY) throw new Error('Gemini lookup is not configured')
    const provider = new GeminiVocabularyProvider(process.env.GEMINI_API_KEY)
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'
    let result
    try {
      result = await provider.generateDictionaryEntry(`Generate one complete, accurate English-to-Bangla dictionary entry for the English word "${word.trim()}". The target learners are Bangladeshi BCS and IELTS candidates. Do not invent uncertain IPA pronunciation, word forms, synonyms, antonyms or meanings. Leave optional uncertain fields empty. Bangla meanings and the Bangla example translation must be natural and contextually correct. Return only JSON.`, lookupResponseSchema(), model)
    } catch (error) {
      await pool.query(`INSERT INTO dictionary_lookup_usage(normalized_word,cache_hit,success,saved,error) VALUES($1,false,false,false,$2)`, [normalized, isQuotaError(error) ? 'Gemini quota exhausted or HTTP 429' : error instanceof Error ? error.message : 'Gemini lookup failed'])
      throw error
    }
    const parsed = lookupSchema.safeParse(result.entry)
    if (!parsed.success || !isValidGeneratedWord({ ...parsed.data, letter: normalizeWord(parsed.data.word)[0]?.toUpperCase() })) {
      await pool.query(`INSERT INTO dictionary_lookup_usage(normalized_word,cache_hit,success,saved,error) VALUES($1,false,false,false,'Invalid or unreliable Gemini dictionary entry')`, [normalized])
      throw new Error('Gemini returned an invalid or unreliable dictionary entry')
    }
    entry = parsed.data as unknown as Record<string, unknown>
    usage = result.usage

    await pool.query(`INSERT INTO dictionary_lookup_cache(normalized_word,payload,confidence,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd)
      VALUES($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT(normalized_word) DO UPDATE SET payload=EXCLUDED.payload,updated_at=now()`, [normalized, entry, parsed.data.aiQuality, usage.promptTokens, usage.outputTokens, usage.totalTokens, usage.estimatedCostUsd])
  }

  const payloadWord = String(entry.word || word).trim().replace(/\s+/g, ' ')
  const stableId = stableVocabularyId(payloadWord)
  const generationDate = new Date().toISOString()
  const payload = { ...entry, id: stableId, word: payloadWord, banglaExplanation: entry.banglaExplanation || '', generationDate, source: 'AI Generated' }
  let saved: boolean

  await pool.query('BEGIN')
  try {
    const duplicate = await pool.query('SELECT stable_id,payload FROM ai_vocabulary WHERE normalized_word=$1 LIMIT 1', [normalized])
    if (duplicate.rowCount) {
      entry = duplicate.rows[0].payload
      saved = false
      await pool.query('COMMIT')
    } else {
      const result = await pool.query(`INSERT INTO ai_vocabulary(stable_id,normalized_word,word,payload,category,difficulty,confidence,source,generation_date,provider)
        VALUES($1,$2,$3,$4,$5,$6,$7,'AI Generated',$8,'Gemini')
        ON CONFLICT(normalized_word) DO NOTHING`, [stableId, normalizeWord(payloadWord), payloadWord, payload, String(entry.category), String(entry.difficulty), Number(entry.aiQuality), generationDate])
      await pool.query('COMMIT')
      saved = Boolean(result.rowCount)
      entry = payload
    }
  } catch (error) {
    await pool.query('ROLLBACK')
    throw error
  }

  await pool.query(`INSERT INTO dictionary_lookup_usage(normalized_word,cache_hit,success,saved,prompt_tokens,output_tokens,total_tokens,estimated_cost_usd)
    VALUES($1,$2,true,$3,$4,$5,$6,$7)`, [normalized, cacheHit, saved, usage.promptTokens, usage.outputTokens, usage.totalTokens, usage.estimatedCostUsd])
  return { source: cacheHit ? 'cache' : 'gemini', entry, saved, usage }
}
