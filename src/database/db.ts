import Dexie, { type EntityTable } from 'dexie'
import type { AppSetting, LearningRecord, SyncQueueItem, TestHistory, VocabularyWord } from '../types'

export class VocabularyDatabase extends Dexie {
  vocabulary!: EntityTable<VocabularyWord, 'id'>
  learning!: EntityTable<LearningRecord, 'wordId'>
  tests!: EntityTable<TestHistory, 'id'>
  settings!: EntityTable<AppSetting, 'key'>
  syncQueue!: EntityTable<SyncQueueItem, 'id'>

  constructor() {
    super('BCSVocabularyMaster')
    this.version(1).stores({
      vocabulary: 'id, word, difficulty, *tags',
      learning: 'wordId, status, favorite, nextReview',
      tests: '++id, mode, completedAt',
      settings: 'key',
    })
    this.version(2).stores({
      syncQueue: '++id, wordId, updatedAt',
    })
  }
}

export const db = new VocabularyDatabase()

export async function mergeSeedVocabulary(words: VocabularyWord[]) {
  await db.transaction('rw', db.vocabulary, async () => {
    for (const word of words) {
      const existing = await db.vocabulary.get(word.id)
      // Replace entries cached with the old placeholder meaning
      if (!existing) await db.vocabulary.add(word)
      else if (existing.banglaMeanings.includes('বাংলা অর্থ')) await db.vocabulary.put(word)
      else if (!existing.forms?.length && word.forms?.length) await db.vocabulary.update(word.id, { forms: word.forms })
    }
  })
}

export async function seedIfEmpty(words: VocabularyWord[]) {
  await db.transaction('rw', db.vocabulary, async () => {
    for (const word of words) {
      if (!(await db.vocabulary.get(word.id))) await db.vocabulary.add(word)
    }
  })
}

async function enqueueLearning(record: LearningRecord) {
  let deviceSetting = await db.settings.get('deviceId')
  if (!deviceSetting) {
    const deviceId = crypto.randomUUID()
    await db.settings.put({ key: 'deviceId', value: deviceId })
    deviceSetting = { key: 'deviceId', value: deviceId }
  }
  await db.syncQueue.add({
    deviceId: String(deviceSetting.value),
    wordId: record.wordId,
    status: record.status,
    favorite: record.favorite,
    updatedAt: record.updatedAt,
    payload: record,
  })
}

export async function setWordStatus(wordId: string, status: LearningRecord['status']) {
  const existing = await db.learning.get(wordId)
  const record: LearningRecord = {
    wordId,
    status,
    favorite: existing?.favorite ?? false,
    easyCount: existing?.easyCount ?? 0,
    mediumCount: existing?.mediumCount ?? 0,
    difficultCount: existing?.difficultCount ?? 0,
    nextReview: existing?.nextReview ?? Date.now() + 86400000,
    lastReviewed: existing?.lastReviewed,
    updatedAt: Date.now(),
  }
  await db.learning.put(record)
  await enqueueLearning(record)
}

export async function toggleFavorite(wordId: string) {
  const existing = await db.learning.get(wordId)
  const record: LearningRecord = {
    wordId,
    status: existing?.status ?? 'New',
    favorite: !(existing?.favorite ?? false),
    easyCount: existing?.easyCount ?? 0,
    mediumCount: existing?.mediumCount ?? 0,
    difficultCount: existing?.difficultCount ?? 0,
    nextReview: existing?.nextReview ?? Date.now() + 86400000,
    updatedAt: Date.now(),
  }
  await db.learning.put(record)
  await enqueueLearning(record)
}

export async function resetProgress() {
  await db.learning.clear()
  await db.tests.clear()
}

export async function backupData() {
  return {
    exportedAt: new Date().toISOString(),
    vocabulary: await db.vocabulary.toArray(),
    learning: await db.learning.toArray(),
    tests: await db.tests.toArray(),
    settings: await db.settings.toArray(),
  }
}

export function validateBackupData(value: unknown): value is {
  vocabulary?: VocabularyWord[]
  learning?: LearningRecord[]
  tests?: TestHistory[]
  settings?: AppSetting[]
} {
  if (!value || typeof value !== 'object') return false
  const data = value as Record<string, unknown>
  for (const key of ['vocabulary', 'learning', 'tests', 'settings']) {
    if (data[key] !== undefined && !Array.isArray(data[key])) return false
  }
  if (data.vocabulary) {
    for (const word of data.vocabulary as unknown[]) {
      if (!word || typeof word !== 'object') return false
      const entry = word as Record<string, unknown>
      if (typeof entry.id !== 'string' || typeof entry.word !== 'string') return false
      if (!Array.isArray(entry.banglaMeanings) || !Array.isArray(entry.synonyms) || !Array.isArray(entry.antonyms)) return false
    }
  }
  return true
}

export async function restoreData(data: {
  vocabulary?: VocabularyWord[]
  learning?: LearningRecord[]
  tests?: TestHistory[]
  settings?: AppSetting[]
}) {
  await db.transaction('rw', db.vocabulary, db.learning, db.tests, db.settings, async () => {
    if (data.vocabulary) {
      await db.vocabulary.bulkPut(data.vocabulary)
    }
    if (data.learning) {
      await db.learning.clear()
      await db.learning.bulkPut(data.learning)
    }
    if (data.tests) {
      await db.tests.clear()
      await db.tests.bulkPut(data.tests)
    }
    if (data.settings) {
      await db.settings.clear()
      await db.settings.bulkPut(data.settings)
    }
  })
}
