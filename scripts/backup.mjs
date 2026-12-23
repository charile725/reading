// 把完整備份存到本機的 backups/，格式與 App 內下載的相同，可在設定頁還原。
// 可以放進 Windows 工作排程器定期執行：npm run backup
import { mkdir, writeFile } from 'node:fs/promises'
import pg from 'pg'

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } })
await db.connect()
try {
  const { rows: [owner] } = await db.query("select id from auth.users where email = 'owner@deep-reading.local'")
  if (!owner) throw new Error('還沒有資料，請先開啟一次 App')
  const dir = new URL('../backups/', import.meta.url)
  await mkdir(dir, { recursive: true })
  const d = new Date()
  const stamp = new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().replace(/[:T]/g, '-').slice(0, 16)
  // 以使用者的身分匯出，與 App 走同一個函式
  await db.query('begin read only')
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: owner.id, role: 'authenticated' })])
  const { rows } = await db.query('select public.export_backup() as backup')
  await db.query('rollback')
  const name = `深讀備份-${stamp}.json`
  await writeFile(new URL(encodeURIComponent(name), dir), JSON.stringify(rows[0].backup, null, 1))
  const t = rows[0].backup.tables
  console.log(`已備份 ${t.books.length} 本書、${t.captures.length} 則筆記、${t.knowledge_cards.length} 張知識卡 → backups/${name}`)
} finally {
  await db.end()
}
