import { GoogleGenAI } from '@google/genai'

export interface ProviderUsage {
  promptTokens: number
  outputTokens: number
  totalTokens: number
  estimatedCostUsd: number
}

export interface ProviderResult {
  entries: unknown[]
  usage: ProviderUsage
}

export interface DictionaryLookupResult {
  entry: unknown
  usage: ProviderUsage
}

export interface VocabularyProvider {
  name: 'Gemini'
  generateBatch(prompt: string, schema: unknown, model: string): Promise<ProviderResult>
  generateDictionaryEntry(prompt: string, schema: unknown, model: string): Promise<DictionaryLookupResult>
}

export class GeminiVocabularyProvider implements VocabularyProvider {
  name = 'Gemini' as const
  private readonly client: GoogleGenAI

  constructor(apiKey: string) {
    this.client = new GoogleGenAI({ apiKey })
  }

  async generateDictionaryEntry(prompt: string, schema: unknown, model: string): Promise<DictionaryLookupResult> {
    const response = await this.client.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.2,
        maxOutputTokens: 3500,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      },
    })
    const text = response.text
    if (!text) throw new Error('Gemini returned empty content')
    const parsed = JSON.parse(text) as unknown
    const metadata = response.usageMetadata
    const promptTokens = Number(metadata?.promptTokenCount || 0)
    const outputTokens = Number(metadata?.candidatesTokenCount || 0)
    const totalTokens = Number(metadata?.totalTokenCount || promptTokens + outputTokens)
    return {
      entry: parsed,
      usage: { promptTokens, outputTokens, totalTokens, estimatedCostUsd: 0 },
    }
  }

  async generateBatch(prompt: string, schema: unknown, model: string): Promise<ProviderResult> {
    const response = await this.client.models.generateContent({
      model,
      contents: prompt,
      config: {
        temperature: 0.6,
        maxOutputTokens: 14000,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      },
    })

    const text = response.text
    if (!text) throw new Error('Gemini returned empty content')
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new Error('Gemini returned invalid JSON')
    }
    const entries = Array.isArray((parsed as { entries?: unknown }).entries)
      ? ((parsed as { entries: unknown[] }).entries)
      : []
    const metadata = response.usageMetadata
    const promptTokens = Number(metadata?.promptTokenCount || 0)
    const outputTokens = Number(metadata?.candidatesTokenCount || 0)
    const totalTokens = Number(metadata?.totalTokenCount || promptTokens + outputTokens)

    return {
      entries,
      usage: {
        promptTokens,
        outputTokens,
        totalTokens,
        estimatedCostUsd: 0,
      },
    }
  }
}

export function isQuotaError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { status?: number; statusCode?: number; code?: number | string; message?: string }
  const status = candidate.status ?? candidate.statusCode ?? (typeof candidate.code === 'number' ? candidate.code : undefined)
  const message = candidate.message?.toLowerCase() || ''
  return status === 429 || message.includes('429') || message.includes('quota') || message.includes('resource exhausted')
}

export function isTransientProviderError(error: unknown) {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { status?: number; statusCode?: number; code?: number | string }
  const status = candidate.status ?? candidate.statusCode ?? (typeof candidate.code === 'number' ? candidate.code : undefined)
  return status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504
}
