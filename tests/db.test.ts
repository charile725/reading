import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { admin, anon, createTempUser, deleteTempUser, must, type TempUser } from './helpers'

let a: TempUser, b: TempUser
beforeAll(async () => { [a, b] = await Promise.all([createTempUser(), createTempUser()]) })
afterAll(async () => { await Promise.all([deleteTempUser(a), deleteTempUser(b)]) })

const TABLES = ['categories', 'books', 'captures', 'reflections', 'book_syntheses', 'knowledge_cards', 'card_sources', 'revisions']

async function seed(u: TempUser) {
  const cat = must(await u.db.from('categories').insert({ name: '策略管理' }).select().single())
  const book = must(await u.db.from('books').insert({ title: '好策略，壞策略', author: 'Richard Rumelt', category_id: cat.id, pre_reason: '想分辨目標與策略' }).select().single())
  const caps = must(await u.db.from('captures').insert([
    { book_id: book.id, content: '好策略的核心是診斷', chapter: '第一章', page: '12', type: 'excerpt' },
    { book_id: book.id, content: '100%_特殊字元', type: 'insight' },
  ], { defaultToNull: false }).select())
  const card = must(await u.db.from('knowledge_cards').insert({ name: '策略核心', content: '診斷、方針、行動', category_id: cat.id, depth: { mechanism: '集中資源於關鍵點' } }).select().single())
  const source = must(await u.db.from('card_sources').insert({ card_id: card.id, book_id: book.id, capture_id: caps[0].id }).select().single())
  return { cat, book, caps, card, source }
}

describe.concurrent('資料庫', () => {
  test('未登入與其他帳號都讀不到、改不到資料', async ({ expect }) => {
    const { book } = await seed(a)
    const anonReads = await Promise.all(TABLES.map((t) => anon.from(t).select('id').limit(1)))
    for (const r of anonReads) expect(r.data ?? []).toEqual([])
    expect((await anon.rpc('export_backup')).error).toBeTruthy()

    const otherReads = await Promise.all(TABLES.map((t) => b.db.from(t).select('id').eq('user_id', a.id)))
    for (const r of otherReads) expect(must(r)).toEqual([])
    expect(must(await b.db.from('books').update({ title: '竄改' }).eq('id', book.id).select())).toEqual([])
    expect((await b.db.from('captures').insert({ book_id: book.id, content: 'x', user_id: a.id })).error).toBeTruthy()

    // 後面的測試各用自己的帳號，這裡順便驗證整合筆記會隨書建立
    expect(must(await a.db.from('book_syntheses').select('id').eq('id', book.id))).toHaveLength(1)
  })

  test('版本號擋下過期的寫入，筆記第一次修改會保留原文', async ({ expect }) => {
    const u = await createTempUser()
    try {
      const { caps } = await seed(u)
      const id = caps[0].id
      const first = must(await u.db.from('captures').update({ content: '改過的內容' }).eq('id', id).eq('version', 1).select())
      expect(first[0].version).toBe(2)
      expect(must(await u.db.from('captures').update({ content: '過期寫入' }).eq('id', id).eq('version', 1).select())).toEqual([])
      const revs = must(await u.db.from('revisions').select('*').eq('entity_id', id))
      expect(revs).toHaveLength(1)
      expect(revs[0].snapshot.content).toBe('好策略的核心是診斷')
    } finally { await deleteTempUser(u) }
  })

  test('搜尋：中文子字串、多關鍵字、特殊字元、分類與深度欄位', async ({ expect }) => {
    const u = await createTempUser()
    try {
      const { cat, book } = await seed(u)
      const s = async (q: string, extra = {}) => must(await u.db.rpc('search_all', { q, ...extra })) as { kind: string; snippet: string }[]
      const [diag, two, none, depth, pct, under, empty, filtered] = await Promise.all([
        s('診斷'), s('策略 診斷'), s('診斷 不存在'), s('關鍵點'), s('100%_'), s('_'), s('  '), s('診斷', { kinds: ['card'], cat: cat.id }),
      ])
      expect(diag.map((r) => r.kind).sort()).toEqual(['capture', 'card'])
      expect(two).toHaveLength(2)
      expect(none).toEqual([])
      expect(depth.map((r) => r.kind)).toEqual(['card'])
      expect(pct).toHaveLength(1)
      expect(under).toHaveLength(1)
      expect(empty).toEqual([])
      expect(filtered.map((r) => r.kind)).toEqual(['card'])
      must(await u.db.from('books').update({ deleted_at: new Date().toISOString() }).eq('id', book.id).select())
      expect((await s('診斷')).map((r) => r.kind)).toEqual(['card'])
    } finally { await deleteTempUser(u) }
  })

  test('備份可完整還原，也能搬到另一個帳號', async ({ expect }) => {
    const [u, v] = await Promise.all([createTempUser(), createTempUser()])
    try {
      const { book, caps, card } = await seed(u)
      must(await u.db.from('captures').update({ content: '第二版' }).eq('id', caps[0].id).select())
      const backup = must(await u.db.rpc('export_backup'))
      expect(backup.tables.revisions).toHaveLength(1)

      // 破壞資料後完整還原
      must(await u.db.from('knowledge_cards').update({ name: '被改掉' }).eq('id', card.id).select())
      must(await u.db.from('books').insert({ title: '備份之後才加的書' }).select())
      must(await u.db.rpc('restore_backup', { payload: backup, mode: 'replace' }))
      const after = must(await u.db.rpc('export_backup'))
      expect(after.tables).toEqual(backup.tables)

      // 補回模式：刪掉的回來，現有的不動
      must(await u.db.from('knowledge_cards').update({ name: '新名稱' }).eq('id', card.id).select())
      must(await u.db.from('books').delete().eq('id', book.id).select())
      const counts = must(await u.db.rpc('restore_backup', { payload: backup, mode: 'merge' }))
      expect(counts).toMatchObject({ books: 1, captures: 2, knowledge_cards: 0 })
      expect(must(await u.db.from('knowledge_cards').select('name').eq('id', card.id).single()).name).toBe('新名稱')

      expect((await u.db.rpc('restore_backup', { payload: { hello: 1 } })).error?.message).toContain('不是深讀的備份檔')

      // 搬到新帳號：同名分類已存在時對應過去，不會失敗
      await deleteTempUser(u)
      const own = must(await v.db.from('categories').insert({ name: '策略管理' }).select().single())
      must(await v.db.rpc('restore_backup', { payload: backup, mode: 'merge' }))
      const moved = must(await v.db.rpc('export_backup'))
      expect(moved.tables.books[0].category_id).toBe(own.id)
      expect(moved.tables.captures).toEqual(backup.tables.captures)
      expect(moved.tables.card_sources).toEqual(backup.tables.card_sources)
    } finally {
      await admin.auth.admin.deleteUser(u.id).catch(() => {})
      await deleteTempUser(v)
    }
  })

  test('永久刪除書籍後，知識卡還在，出處保留成文字', async ({ expect }) => {
    const u = await createTempUser()
    try {
      const { book, source, card } = await seed(u)
      must(await u.db.from('books').delete().eq('id', book.id).select())
      const left = must(await u.db.from('card_sources').select('*').eq('id', source.id).single())
      expect(left).toMatchObject({ card_id: card.id, book_id: null, capture_id: null, label: '《好策略，壞策略》Richard Rumelt · 第一章 · p.12' })
      expect(must(await u.db.from('captures').select('id'))).toEqual([])
    } finally { await deleteTempUser(u) }
  })
})
