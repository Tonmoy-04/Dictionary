import 'dotenv/config'
import { migrate } from './db.js'
import { runWeeklyGeneration } from './generator.js'

await migrate()
const result = await runWeeklyGeneration()
console.log(JSON.stringify(result, null, 2))
