// Usage (after repair-bangla.mjs): GEMINI_API_KEY=... node scripts/expand-bcs.mjs   (re-run to resume)
import fs from 'node:fs/promises'

const KEY = process.env.GEMINI_API_KEY
if (!KEY) throw new Error('Set GEMINI_API_KEY')
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const FILES = ['public/data/vocabulary-1000.json', 'src/data/vocabulary-1000.json']
const TARGET = 2689
const bangla = (s) => typeof s === 'string' && /[\u0980-\u09FF]/.test(s)
const entries = JSON.parse(await fs.readFile(FILES[0], 'utf8'))
if (entries.some((e) => e.banglaMeanings.includes('বাংলা অর্থ'))) throw new Error('Run repair-bangla.mjs first')
const seen = new Set(entries.map((e) => e.word.toLowerCase()))
const letters = 'ABCDEFGHIJKLMNOPQRSTUVW'

for (let turn = 0, failures = 0; entries.length < TARGET && failures < 10; turn++) {
  const letter = letters[turn % letters.length]
  const taken = [...seen].filter((w) => w[0] === letter.toLowerCase())
  const prompt = `List 25 English words starting with "${letter}" that matter for Bangladesh BCS exam vocabulary (synonyms, antonyms, previous-year style words). Exclude: ${taken.join(', ')}.
Return a JSON array of {word, partOfSpeech, banglaMeanings: string[], banglaExplanation, definition (English), example, exampleBangla, synonyms: string[], antonyms: string[]}.`
  let added = 0
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
    })
    if (!res.ok) throw new Error(`Gemini ${res.status}`)
    for (const e of JSON.parse((await res.json()).candidates[0].content.parts[0].text)) {
      const word = String(e.word || '').trim().toLowerCase()
      if (entries.length >= TARGET || seen.has(word) || !/^[a-z][a-z -]+$/.test(word)) continue
      if (!e.banglaMeanings?.length || !e.banglaMeanings.every(bangla) || !bangla(e.exampleBangla) || !e.definition || !e.example) continue
      seen.add(word)
      added++
      entries.push({ ...e, word, id: word.replaceAll(' ', '-'), normalized_word: word, pronunciation: '', forms: [], synonyms: e.synonyms || [], antonyms: e.antonyms || [],
        tags: ['BCS'], difficulty: 'Intermediate', category: 'BCS and Bangladesh competitive exams', aiQuality: 85, source: 'Seed', generationDate: new Date().toISOString() })
    }
    for (const file of FILES) await fs.writeFile(file, JSON.stringify(entries))
  } catch (error) {
    console.error(error.message)
  }
  failures = added ? 0 : failures + 1
  console.log(`${entries.length}/${TARGET}`)
  await new Promise((r) => setTimeout(r, 6000))
}

const q = (s) => `'${String(s).replaceAll("'", "''")}'`
if (entries.length < TARGET) console.log('Not finished yet: run again.')
else await fs.writeFile('migrations/0004_expand_bcs.sql', entries.slice(1000).map((e) =>
  `INSERT OR IGNORE INTO vocabulary(id,normalized_word,word,payload,category,difficulty,confidence,source,letter) VALUES(${[e.id, e.normalized_word, e.word, JSON.stringify(e), e.category, e.difficulty].map(q).join(',')},85,'Seed',${q(e.word[0].toUpperCase())});`).join('\n') + '\n')
