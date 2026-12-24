import pg from 'pg'
import fs from 'node:fs/promises'
import path from 'node:path'

const { Pool } = pg

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
})

export async function migrate() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required')
  const dir = path.join(process.cwd(), 'server', 'migrations')
  const files = (await fs.readdir(dir)).filter((file) => file.endsWith('.sql')).sort()
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`)
  for (const file of files) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file])
    if (applied.rowCount) continue
    const sql = await fs.readFile(path.join(dir, file), 'utf8')
    await pool.query('BEGIN')
    try {
      await pool.query(sql)
      await pool.query('INSERT INTO schema_migrations(name) VALUES ($1)', [file])
      await pool.query('COMMIT')
    } catch (error) {
      await pool.query('ROLLBACK')
      throw error
    }
  }
}
