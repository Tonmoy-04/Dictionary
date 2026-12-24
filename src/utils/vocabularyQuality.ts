export const placeholderBanglaMeanings = new Set([
  'বাংলা অর্থ',
  'Meaning unavailable',
  'N/A',
  'NAN',
  'বাংলা অর্থ যাচাই করা হচ্ছে',
  'Pending',
])

export function meaningfulBanglaMeanings(meanings: unknown): string[] {
  if (!Array.isArray(meanings)) return []
  return meanings
    .map((meaning) => String(meaning).trim())
    .filter((meaning) => meaning.length > 0)
    .filter((meaning) => !placeholderBanglaMeanings.has(meaning))
    .filter((meaning) => !/[A-Za-z]{3,}/.test(meaning))
}

export function hasMeaningfulBanglaExample(exampleBangla: unknown) {
  if (typeof exampleBangla !== 'string') return false
  const value = exampleBangla.trim()
  if (!/[\u0980-\u09FF]/.test(value)) return false
  if (/পাঠককে বুঝতে হবে|শব্দটি একটি পরিষ্কার|careful reader|is used in context/i.test(value)) return false
  return value.length >= 12
}

export function hasGenericExample(example: unknown) {
  if (typeof example !== 'string') return false
  return /A careful reader should understand|This word is important|commonly used in context/i.test(example)
}
