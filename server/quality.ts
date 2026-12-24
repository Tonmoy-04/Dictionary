import crypto from 'node:crypto'
import { z } from 'zod'

export const categories = [
  'BCS and Bangladesh competitive exams',
  'Advanced IELTS vocabulary',
  'Academic vocabulary',
  'Synonyms, antonyms and commonly confused words',
  'Advanced English',
] as const

export const difficultyValues = ['Beginner', 'Intermediate', 'Advanced'] as const

export const generatedWordSchema = z.object({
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
  difficulty: z.enum(difficultyValues),
  category: z.enum(categories),
  letter: z.string().regex(/^[A-Z]$/),
  aiQuality: z.number().int().min(70).max(100),
  source: z.literal('AI Generated').default('AI Generated'),
  generationDate: z.string().datetime().optional(),
}).strict()

export type GeneratedWord = z.infer<typeof generatedWordSchema>

export function normalizeWord(word: string) {
  return word.trim().replace(/\s+/g, ' ').toLowerCase()
}

export function stableVocabularyId(word: string) {
  return `ai-${crypto.createHash('sha256').update(normalizeWord(word)).digest('hex').slice(0, 32)}`
}

export function isValidGeneratedWord(value: unknown): value is GeneratedWord {
  const parsed = generatedWordSchema.safeParse(value)
  if (!parsed.success) return false
  const word = parsed.data
  if (word.word.trim().toLowerCase().includes('  ')) return false
  if (word.banglaMeanings.some((meaning) => /[A-Za-z]{3,}/.test(meaning))) return false
  if (word.exampleBangla === '' || /[A-Za-z]{3,}/.test(word.exampleBangla)) return false
  return word.aiQuality >= 70
}

export function nearDuplicateWord(word: string, existing: string[]) {
  const normalized = normalizeWord(word)
  return existing.some((candidate) => {
    const left = normalizeWord(candidate)
    if (left === normalized) return true
    if (Math.abs(left.length - normalized.length) > 1) return false
    return levenshtein(left, normalized) <= 1
  })
}

function levenshtein(left: string, right: string) {
  const matrix = Array.from({ length: right.length + 1 }, () => Array(left.length + 1).fill(0))
  for (let index = 0; index <= left.length; index++) matrix[0][index] = index
  for (let index = 0; index <= right.length; index++) matrix[index][0] = index
  for (let row = 1; row <= right.length; row++) {
    for (let column = 1; column <= left.length; column++) {
      matrix[row][column] = right[row - 1] === left[column - 1]
        ? matrix[row - 1][column - 1]
        : Math.min(matrix[row - 1][column - 1] + 1, matrix[row][column - 1] + 1, matrix[row - 1][column] + 1)
    }
  }
  return matrix[right.length][left.length]
}
