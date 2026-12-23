import { beforeEach, describe, expect, test, vi } from 'vitest'
import { SyncEngine, type Row, type Transport } from '@/lib/sync'
import type { Card, TableName } from '@/lib/types'

class MemoryStorage {
  map = new Map<string, string>()
  get length() { return this.map.size }
  key(i: number) { return [...this.map.keys()][i] ?? null }
  getItem(k: string) { return this.map.get(k) ?? null }
  setItem(k: string, v: string) { this.map.set(k, v) }
  removeItem(k: string) { this.map.delete(k) }
}

/** 模擬資料庫：有版本檢查、可斷線、可在送出途中插入動作 */
class FakeServer implements Transport {
  rows = new Map<string, Row>()
  revisions: { id: string; snapshot: Record<string, unknown> }[] = []
  online = true
  calls: string[] = []
  during?: () => void
  private async gate<T>(name: string, fn: () => T) {
    this.calls.push(name)
    await Promise.resolve()
    const hook = this.during; this.during = undefined; hook?.()
    if (!this.online) return { data: null, error: { message: '斷線', transient: true } }
    return { data: fn(), error: null }
  }
  insert(t: TableName, rows: Row[]) {
    return this.gate(`insert ${t} ${rows.length}`, () => rows.filter((r) => !this.rows.has(r.id)).map((r) => { const row = { ...r, version: 1 }; this.rows.set(r.id, row); return row }))
  }
  update(t: TableName, id: string, version: number, patch: Record<string, unknown>) {
    return this.gate(`update ${t}`, () => {
      const cur = this.rows.get(id)
      if (!cur || cur.version !== version) return null
      const row = { ...cur, ...patch, version: version + 1 } as Row
      this.rows.set(id, row)
      return row
    })
  }
  fetch(_t: TableName, ids: string[]) { return this.gate('fetch', () => ids.flatMap((id) => this.rows.get(id) ?? [])) }
  saveRevision(_t: TableName, id: string, snapshot: Record<string, unknown>) { return this.gate('revision', () => { this.revisions.push({ id, snapshot }); return null }) }
}

const card = (over: Partial<Card> = {}): Card => ({
  id: 'c1', name: '機會成本', content: '', type: 'concept', category_id: null, depth: {}, deleted_at: null,
  created_at: '', updated_at: '', version: 1, ...over,
})
const view = (e: SyncEngine, rows: Card[] = []) => e.overlay('knowledge_cards', rows, () => true)[0]!

let server: FakeServer, storage: MemoryStorage, engine: SyncEngine
beforeEach(() => {
  vi.useRealTimers()
  server = new FakeServer(); storage = new MemoryStorage(); engine = new SyncEngine(server, storage)
})

describe('同步引擎', () => {
  test('新增立即可見，送達後清空佇列', async () => {
    engine.insert('knowledge_cards', card())
    expect(view(engine).name).toBe('機會成本')
    expect(engine.status().state).toBe('saving')
    expect(await engine.flush()).toBe(true)
    expect(engine.status()).toEqual({ state: 'saved', pending: 0 })
    expect(storage.length).toBe(0)
    expect(view(engine).name).toBe('機會成本') // 清單尚未重讀也不會閃掉
  })

  test('斷線時重新開啟 App，內容還在，連線後補送', async () => {
    server.online = false
    engine.insert('knowledge_cards', card({ content: '斷線時寫的' }))
    expect(await engine.flush()).toBe(false)
    expect(engine.status().state).toBe('offline')

    const reopened = new SyncEngine(server, storage)
    expect(view(reopened).content).toBe('斷線時寫的')
    server.online = true
    expect(await reopened.flush()).toBe(true)
    expect(server.rows.get('c1')!.content).toBe('斷線時寫的')
  })

  test('送出途中繼續打字，後來的字不會遺失', async () => {
    server.rows.set('c1', card() as unknown as Row)
    engine.patch('knowledge_cards', card(), { content: '前半' })
    server.during = () => engine.patch('knowledge_cards', view(engine, [card()]), { content: '前半加後半' })
    expect(await engine.flush()).toBe(true)
    expect(server.rows.get('c1')!.content).toBe('前半加後半')
    expect(server.revisions).toEqual([])
  })

  test('新增送出途中的修改，會接著補送', async () => {
    engine.insert('knowledge_cards', card())
    server.during = () => engine.patch('knowledge_cards', view(engine), { 'depth.mechanism': '資源有限' })
    expect(await engine.flush()).toBe(true)
    expect(server.rows.get('c1')!.depth).toEqual({ mechanism: '資源有限' })
  })

  test('兩台裝置改不同的深度欄位，兩邊都保留', async () => {
    server.rows.set('c1', card({ version: 5, depth: { conditions: '手機寫的' } }) as unknown as Row)
    engine.patch('knowledge_cards', card(), { 'depth.mechanism': '電腦寫的' })
    expect(await engine.flush()).toBe(true)
    expect(server.rows.get('c1')!.depth).toEqual({ conditions: '手機寫的', mechanism: '電腦寫的' })
    expect(server.revisions).toEqual([])
  })

  test('兩台裝置改同一欄，後寫入者生效，另一版進歷史', async () => {
    const conflict = vi.fn(); engine.onConflict = conflict
    server.rows.set('c1', card({ version: 5, content: '手機的版本' }) as unknown as Row)
    engine.patch('knowledge_cards', card({ content: '原文' }), { content: '電腦的版本' })
    expect(await engine.flush()).toBe(true)
    expect(server.rows.get('c1')!.content).toBe('電腦的版本')
    expect(server.revisions).toEqual([{ id: 'c1', snapshot: { content: '手機的版本' } }])
    expect(conflict).toHaveBeenCalledOnce()
  })

  test('相鄰的新增合併成一次請求，且維持外鍵順序', async () => {
    engine.insert('knowledge_cards', card())
    engine.insert('knowledge_cards', card({ id: 'c2' }))
    engine.insert('card_sources', { id: 's1', card_id: 'c1', book_id: null, capture_id: null, locator: '', label: '', deleted_at: null, created_at: '', updated_at: '', version: 1 })
    await engine.flush()
    expect(server.calls).toEqual(['insert knowledge_cards 2', 'insert card_sources 1'])
  })

  test('重複送出同一筆新增不會產生兩筆', async () => {
    engine.insert('knowledge_cards', card())
    const copy = new Map(storage.map)
    await engine.flush()
    storage.map = copy // 模擬送達後、清除佇列前就被關閉
    const reopened = new SyncEngine(server, storage)
    expect(await reopened.flush()).toBe(true)
    expect(server.rows.size).toBe(1)
  })

  /** 資料庫收到了，但回應在路上遺失（換頁、手機斷訊） */
  const loseNextReply = () => {
    const original = server.insert.bind(server)
    server.insert = async (t, rows) => { server.insert = original; await original(t, rows); return { data: null, error: { message: '斷線', transient: true } } }
  }

  test('新增已送達但沒收到回應，之後寫的內容不會遺失', async () => {
    loseNextReply()
    engine.insert('knowledge_cards', card({ content: '第一句' }))
    expect(await engine.flush()).toBe(false)
    const reopened = new SyncEngine(server, storage) // 重新載入頁面後繼續寫
    reopened.patch('knowledge_cards', view(reopened), { content: '第一句與第二句', 'depth.mechanism': '資源有限' })
    expect(await reopened.flush()).toBe(true)
    expect(server.rows.get('c1')).toMatchObject({ content: '第一句與第二句', depth: { mechanism: '資源有限' } })
    expect(server.revisions).toEqual([])
  })

  test('同上，但期間另一台裝置也改了：不同欄位都保留，同一欄留下歷史', async () => {
    loseNextReply()
    engine.insert('knowledge_cards', card({ content: '原文' }))
    await engine.flush()
    server.rows.set('c1', { ...server.rows.get('c1')!, version: 2, name: '手機改的名稱', content: '手機的內容' } as Row)
    engine.patch('knowledge_cards', view(engine), { content: '電腦的內容' })
    expect(await engine.flush()).toBe(true)
    expect(server.rows.get('c1')).toMatchObject({ name: '手機改的名稱', content: '電腦的內容' })
    expect(server.revisions).toEqual([{ id: 'c1', snapshot: { content: '手機的內容' } }])
  })

  test('重送時內容相同（只有日期格式與欄位順序不同），不會多寫一次', async () => {
    loseNextReply()
    engine.insert('knowledge_cards', card({ deleted_at: '2026-12-24T00:00:00.000Z', depth: { mechanism: '甲', failure: '乙' } }))
    await engine.flush()
    server.rows.set('c1', { ...server.rows.get('c1')!, deleted_at: '2026-12-24T00:00:00+00:00', depth: { failure: '乙', mechanism: '甲' } } as Row)
    expect(await engine.flush()).toBe(true)
    expect(server.calls).not.toContain('update knowledge_cards')
  })

  test('先改過的資料再指向新分類時，分類一定先建立', async () => {
    server.rows.set('c1', card() as unknown as Row)
    engine.patch('knowledge_cards', card(), { name: '先改名稱' })
    engine.insert('categories', { id: 'g1', name: '新分類', created_at: '', updated_at: '', version: 1 })
    engine.patch('knowledge_cards', view(engine, [card()]), { category_id: 'g1' })
    expect(await engine.flush()).toBe(true)
    expect(server.calls).toEqual(['insert categories 1', 'update knowledge_cards'])
  })

  test('尚未送出的新增改指向更晚建立的分類，也會先建立分類', async () => {
    engine.insert('knowledge_cards', card())
    engine.insert('categories', { id: 'g1', name: '新分類', created_at: '', updated_at: '', version: 1 })
    engine.patch('knowledge_cards', view(engine), { category_id: 'g1' })
    expect(await engine.flush()).toBe(true)
    expect(server.calls).toEqual(['insert categories 1', 'insert knowledge_cards 1'])
  })

  test('永久性錯誤不擋住其他資料，且會顯示原因', async () => {
    const original = server.update.bind(server)
    server.update = async (t, id, v, p) => id === 'bad' ? { data: null, error: { message: '名稱不可空白', transient: false } } : original(t, id, v, p)
    server.rows.set('c1', card() as unknown as Row)
    engine.patch('knowledge_cards', card({ id: 'bad' }), { name: '' })
    engine.patch('knowledge_cards', card(), { name: '正常' })
    expect(await engine.flush()).toBe(false)
    expect(server.rows.get('c1')!.name).toBe('正常')
    expect(engine.status()).toMatchObject({ state: 'error', pending: 1, message: '名稱不可空白' })
  })
})
