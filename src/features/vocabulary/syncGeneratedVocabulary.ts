import { db } from '../../database/db'
import type { WordForm } from '../../types'

export async function syncGeneratedVocabulary() {
  if (!navigator.onLine) return { synced: 0, offline: true }
  const sinceSetting = await db.settings.get('aiSyncSince')
  const cursorSetting = await db.settings.get('aiSyncCursor')
  const since = typeof sinceSetting?.value === 'string' ? sinceSetting.value : '1970-01-01T00:00:00.000Z'
  let cursor = typeof cursorSetting?.value === 'string' ? cursorSetting.value : ''
  let synced = 0

  while (true) {
    const params = new URLSearchParams({ since, limit: '500' })
    if (cursor) params.set('cursor', cursor)
    const response = await fetch(`/api/vocabulary/sync?${params}`)
    if (!response.ok) throw new Error(`Synchronization failed: ${response.status}`)
    const data = await response.json() as { entries: Array<Record<string, unknown> & { id: string; publishedAt?: string }>; nextCursor: string | null; serverTime: string }

    await db.transaction('rw', db.vocabulary, async () => {
      for (const entry of data.entries) {
        const existing = await db.vocabulary.get(entry.id)
        if (!existing) {
          await db.vocabulary.add({
            id: entry.id,
            word: String(entry.word),
            pronunciation: String(entry.pronunciation || ''),
            partOfSpeech: String(entry.partOfSpeech),
            banglaMeanings: Array.isArray(entry.banglaMeanings) ? entry.banglaMeanings.map(String) : [],
            banglaExplanation: typeof entry.banglaExplanation === 'string' ? entry.banglaExplanation : '',
            definition: String(entry.definition),
            example: String(entry.example),
            exampleBangla: String(entry.exampleBangla),
            forms: Array.isArray(entry.forms) ? entry.forms as unknown as WordForm[] : [],
            synonyms: Array.isArray(entry.synonyms) ? entry.synonyms.map(String) : [],
            antonyms: Array.isArray(entry.antonyms) ? entry.antonyms.map(String) : [],
            tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
            difficulty: entry.difficulty as 'Beginner' | 'Intermediate' | 'Advanced',
            category: typeof entry.category === 'string' ? entry.category : undefined,
            aiQuality: typeof entry.aiQuality === 'number' ? entry.aiQuality : undefined,
            source: typeof entry.source === 'string' ? entry.source as 'AI Generated' | 'Imported' | 'Seed' | 'Curated Seed' | 'Verified Curated' : 'Seed',
            generationDate: typeof entry.generationDate === 'string' ? entry.generationDate : undefined,
          })
          synced++
        } else {
          const corrected = {
            id: String(entry.id),
            word: String(entry.word),
            pronunciation: String(entry.pronunciation || ''),
            partOfSpeech: String(entry.partOfSpeech),
            banglaMeanings: Array.isArray(entry.banglaMeanings) ? entry.banglaMeanings.map(String) : [],
            banglaExplanation: typeof entry.banglaExplanation === 'string' ? entry.banglaExplanation : '',
            definition: String(entry.definition),
            example: String(entry.example),
            exampleBangla: String(entry.exampleBangla),
            forms: Array.isArray(entry.forms) ? entry.forms as unknown as WordForm[] : [],
            synonyms: Array.isArray(entry.synonyms) ? entry.synonyms.map(String) : [],
            antonyms: Array.isArray(entry.antonyms) ? entry.antonyms.map(String) : [],
            tags: Array.isArray(entry.tags) ? entry.tags.map(String) : [],
            difficulty: entry.difficulty as 'Beginner' | 'Intermediate' | 'Advanced',
            category: typeof entry.category === 'string' ? entry.category : undefined,
            aiQuality: typeof entry.aiQuality === 'number' ? entry.aiQuality : undefined,
            source: typeof entry.source === 'string' ? entry.source as 'AI Generated' | 'Imported' | 'Seed' | 'Curated Seed' | 'Verified Curated' : undefined,
            generationDate: typeof entry.generationDate === 'string' ? entry.generationDate : undefined,
          }
          await db.vocabulary.put(corrected)
          synced++
        }
      }
    })

    if (!data.nextCursor) {
      const latestPublished = data.entries.length
        ? String(data.entries[data.entries.length - 1].publishedAt || data.serverTime)
        : data.serverTime
      await db.settings.bulkPut([
        { key: 'aiSyncSince', value: latestPublished },
        { key: 'aiSyncCursor', value: '' },
      ])
      break
    }
    cursor = data.nextCursor
    await db.settings.put({ key: 'aiSyncCursor', value: cursor })
  }
  return { synced, offline: false }
}

export async function syncTestHistory() {
  if (!navigator.onLine) return { synced: 0, offline: true }
  const tests = await db.tests.toArray()
  if (!tests.length) return { synced: 0, offline: false }
  const deviceSetting = await db.settings.get('deviceId')
  const deviceId = typeof deviceSetting?.value === 'string' ? deviceSetting.value : 'local-device'
  const response = await fetch('/api/test-history/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId, tests }),
  })
  if (!response.ok) throw new Error(`Test history sync failed: ${response.status}`)
  return { synced: tests.length, offline: false }
}

export async function syncAppSettings() {
  if (!navigator.onLine) return { synced: 0, offline: true }
  const settings = await db.settings.toArray()
  if (!settings.length) return { synced: 0, offline: false }
  const response = await fetch('/api/settings/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings }),
  })
  if (!response.ok) throw new Error(`Settings sync failed: ${response.status}`)
  return { synced: settings.length, offline: false }
}

export async function syncLearningQueue() {
  if (!navigator.onLine) return { synced: 0, offline: true }
  const queue = await db.syncQueue.toArray()
  if (!queue.length) return { synced: 0, offline: false }
  const deviceId = queue[0].deviceId
  const updates = queue.filter((item) => item.deviceId === deviceId).map((item) => item.payload)
  const response = await fetch('/api/learning/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ deviceId, updates }),
  })
  if (!response.ok) throw new Error(`Learning sync failed: ${response.status}`)
  const ids = queue.filter((item) => item.deviceId === deviceId).map((item) => item.id).filter((id): id is number => typeof id === 'number')
  await db.syncQueue.bulkDelete(ids)
  return { synced: updates.length, offline: false }
}
