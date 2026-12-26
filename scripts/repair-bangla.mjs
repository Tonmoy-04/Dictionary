// Usage: GEMINI_API_KEY=... node scripts/repair-bangla.mjs   (safe to re-run; it resumes)
import fs from 'node:fs/promises'

const KEY = process.env.GEMINI_API_KEY
if (!KEY) throw new Error('Set GEMINI_API_KEY')
const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite'
const FILES = ['public/data/vocabulary-1000.json', 'src/data/vocabulary-1000.json']
const PROGRESS = 'repair-progress.json'
const FIELDS = ['banglaMeanings', 'banglaExplanation', 'definition', 'example', 'exampleBangla']
const bangla = (s) => typeof s === 'string' && /[\u0980-\u09FF]/.test(s) && s.trim() !== 'বাংলা অর্থ'
const valid = (e) => Array.isArray(e?.banglaMeanings) && e.banglaMeanings.length > 0 && e.banglaMeanings.every(bangla)
  && bangla(e.banglaExplanation) && bangla(e.exampleBangla)
  && typeof e.definition === 'string' && e.definition.length >= 15 && !/^A useful English word/.test(e.definition)
  && typeof e.example === 'string' && e.example.toLowerCase().includes(e.word.toLowerCase().slice(0, 4))

const entries = JSON.parse(await fs.readFile(FILES[0], 'utf8'))
const done = JSON.parse(await fs.readFile(PROGRESS, 'utf8').catch(() => '{}'))

async function ask(batch) {
  const prompt = `For each English word, write an accurate English-to-Bangla dictionary entry for BCS learners.
Return a JSON array of {word, banglaMeanings: string[], banglaExplanation, definition (English), example (natural English sentence using the word), exampleBangla}.
Words: ${JSON.stringify(batch.map((e) => ({ word: e.word, partOfSpeech: e.partOfSpeech })))}`
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.3 } }),
  })
  if (!res.ok) throw new Error(`Gemini ${res.status}`)
  const data = await res.json()
  return JSON.parse(data.candidates[0].content.parts[0].text)
}

const pending = entries.filter((e) => !done[e.id])
for (let i = 0; i < pending.length; i += 20) {
  const batch = pending.slice(i, i + 20)
  try {
    for (const out of await ask(batch)) {
      const target = batch.find((e) => e.word.toLowerCase() === String(out.word).toLowerCase())
      if (target && valid({ ...out, word: target.word })) done[target.id] = Object.fromEntries(FIELDS.map((f) => [f, out[f]]))
    }
    await fs.writeFile(PROGRESS, JSON.stringify(done))
  } catch (error) {
    console.error(error.message)
  }
  console.log(`${Object.keys(done).length}/${entries.length} repaired`)
  await new Promise((r) => setTimeout(r, 6000))
}

const fixed = entries.map((e) => (done[e.id] ? { ...e, ...done[e.id] } : e))
for (const file of FILES) await fs.writeFile(file, JSON.stringify(fixed, null, 2))
const q = (s) => `'${String(s).replaceAll("'", "''")}'`
const sql = fixed.filter((e) => done[e.id]).map((e) =>
  `UPDATE vocabulary SET payload=${q(JSON.stringify(e))}, updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE normalized_word=${q(e.normalized_word)} AND payload LIKE '%বাংলা অর্থ%';`)
const left = entries.length - sql.length
if (left) console.log(`${left} words still need repair: run again. No migration written yet.`)
else await fs.writeFile('migrations/0003_repair_bangla.sql', sql.join('\n') + '\n')
