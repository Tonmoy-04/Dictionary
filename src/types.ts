export type LearningStatus = 'New' | 'Learning' | 'Learned'
export type Difficulty = 'Beginner' | 'Intermediate' | 'Advanced'

export interface WordForm {
  word: string
  partOfSpeech: string
  banglaMeaning: string
}

export interface SyncQueueItem {
  id?: number
  deviceId: string
  wordId: string
  status: LearningStatus
  favorite: boolean
  updatedAt: number
  payload: LearningRecord
}

export interface VocabularyWord {
  id: string
  word: string
  pronunciation: string
  partOfSpeech: string
  banglaMeanings: string[]
  banglaExplanation?: string
  definition: string
  example: string
  exampleBangla: string
  forms: WordForm[]
  synonyms: string[]
  antonyms: string[]
  tags: string[]
  difficulty: Difficulty
  category?: string
  aiQuality?: number
  source?: 'AI Generated' | 'Imported' | 'Seed' | 'Curated Seed' | 'Verified Curated'
  generationDate?: string
}

export interface LearningRecord {
  wordId: string
  status: LearningStatus
  favorite: boolean
  easyCount: number
  mediumCount: number
  difficultCount: number
  nextReview: number
  lastReviewed?: number
  learnedAt?: number
  notes?: string
  updatedAt: number
}

export interface TestHistory {
  id?: number
  mode: 'Practice' | 'BCS' | 'IELTS'
  completedAt: number
  total: number
  correct: number
  incorrect: number
  unanswered: number
  score: number
  maxScore: number
  timeConsumed: number
  answers: TestAnswer[]
}

export interface TestAnswer {
  wordId: string
  question: string
  options: string[]
  selected?: string
  correctAnswer: string
  isCorrect: boolean
}

export interface AppSetting {
  key: string
  value: unknown
}
