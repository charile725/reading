// 依檔名順序套用 supabase/migrations 裡尚未執行過的 SQL，每個檔案各自一筆交易。
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

const dir = new URL('../supabase/migrations/', import.meta.url)
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
await db.connect()
try {
  await db.query(`create schema if not exists private;
    create table if not exists private.migrations (name text primary key, applied_at timestamptz not null default now())`)
  const done = new Set((await db.query('select name from private.migrations')).rows.map((r) => r.name))
  const todo = (await readdir(dir)).filter((f) => f.endsWith('.sql') && !done.has(f)).sort()
  for (const file of todo) {
    await db.query('begin')
    try {
      await db.query(await readFile(new URL(file, dir), 'utf8'))
      await db.query('insert into private.migrations (name) values ($1)', [file])
      await db.query("notify pgrst, 'reload schema'")
      await db.query('commit')
      console.log('已套用', file)
    } catch (e) {
      await db.query('rollback')
      throw new Error(`${file}：${e.message}${e.position ? `（位置 ${e.position}）` : ''}`)
    }
  }
  if (!todo.length) console.log('資料庫已是最新')
} finally {
  await db.end()
}
