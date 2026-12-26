// Usage: GROQ_API_KEY=... (or GEMINI_API_KEY) node scripts/add-forms.mjs   (re-run to resume)
import fs from 'node:fs/promises'

const GROQ = process.env.GROQ_API_KEY
const KEY = GROQ || process.env.GEMINI_API_KEY
if (!KEY) throw new Error('Set GROQ_API_KEY or GEMINI_API_KEY')
const MODEL = GROQ ? process.env.GROQ_MODEL || 'openai/gpt-oss-120b' : process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
const SIZE = GROQ ? 25 : 40

async function ask(prompt) {
  const res = GROQ
    ? await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
      body: JSON.stringify({ model: MODEL, reasoning_effort: 'low', messages: [{ role: 'user', content: prompt }] }),
    })
    : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json' } }),
    })
  if (res.status === 429) return null
  if (!res.ok) throw new Error(`API ${res.status}`)
  const data = await res.json()
  const text = GROQ ? data.choices[0].message.content : data.candidates[0].content.parts[0].text
  return JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1))
}
const FILES = ['public/data/vocabulary-1000.json', 'src/data/vocabulary-1000.json']
const PROGRESS = 'forms-progress.json'
const entries = JSON.parse(await fs.readFile(FILES[0], 'utf8'))
const done = JSON.parse(await fs.readFile(PROGRESS, 'utf8').catch(() => '{}'))
const pending = entries.filter((e) => !done[e.id])

for (let i = 0; i < pending.length; i += SIZE) {
  const batch = pending.slice(i, i + SIZE)
  const prompt = `For each English word, list its real, standard forms in OTHER parts of speech (noun, verb, adjective, adverb), from the same word family.
Never invent a word. Do not include the word itself or plurals. Use an empty list if there are none.
Return a JSON array of {word, forms: [{word, partOfSpeech, banglaMeaning}]}, one item per input word.
Words: ${JSON.stringify(batch.map((e) => ({ word: e.word, partOfSpeech: e.partOfSpeech })))}`
  try {
    const items = await ask(prompt)
    if (!items) { console.log('Rate limit (429). Run again later.'); break }
    for (const item of items) {
      const target = batch.find((e) => e.word.toLowerCase() === String(item.word).toLowerCase())
      if (!target || !Array.isArray(item.forms)) continue
      done[target.id] = item.forms.filter((f) => f?.word && f.partOfSpeech && /[\u0980-\u09FF]/.test(f.banglaMeaning)
        && f.word.toLowerCase() !== target.word.toLowerCase())
    }
    await fs.writeFile(PROGRESS, JSON.stringify(done))
  } catch (error) {
    console.error(error.message)
  }
  console.log(`${entries.filter((e) => done[e.id]).length}/${entries.length}`)
  await new Promise((r) => setTimeout(r, GROQ ? 45000 : 6000))
}

const left = entries.filter((e) => !done[e.id]).length
if (left && !process.env.PARTIAL) console.log(`${left} words left. No migration written yet.`)
else {
  for (const file of FILES) await fs.writeFile(file, JSON.stringify(entries.map((e) => ({ ...e, forms: done[e.id] || e.forms }))))
  const published = JSON.parse(await fs.readFile('forms-published.json', 'utf8').catch(() => '[]'))
  const fresh = entries.filter((e) => done[e.id]?.length && !published.includes(e.id))
  const q = (s) => `'${String(s).replaceAll("'", "''")}'`
  if (fresh.length) {
    const name = `migrations/${String((await fs.readdir('migrations')).length + 1).padStart(4, '0')}_word_forms.sql`
    await fs.writeFile(name, fresh.map((e) =>
      `UPDATE vocabulary SET payload=json_set(payload,'$.forms',json(${q(JSON.stringify(done[e.id]))})), updated_at=strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE normalized_word=${q(e.normalized_word || e.word.toLowerCase())};`).join('\n') + '\n')
    await fs.writeFile('forms-published.json', JSON.stringify([...published, ...fresh.map((e) => e.id)]))
    console.log(`Wrote ${name} (${fresh.length} words with forms). ${left} words left.`)
  } else console.log(`Nothing new to publish. ${left} words left.`)
}