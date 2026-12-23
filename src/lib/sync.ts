// 本機優先的寫入佇列。
// 每次編輯先寫進 localStorage 並立即反映在畫面上，再於背景送到資料庫。
// 斷線、重新整理、關閉分頁都不會遺失；version 欄位防止舊畫面蓋掉新內容。
import type { TableName, Tables } from './types'

type Data = Record<string, unknown>
export type Row = Data & { id: string; version: number }
export type SyncError = { message: string; transient: boolean; code?: string; auth?: boolean }
type Result<T> = { data: T; error: null } | { data: null; error: SyncError }

export interface Transport {
  /** 已存在的 id 直接略過，只回傳真正新增的列 */
  insert(table: TableName, rows: Row[]): Promise<Result<Row[]>>
  /** 版本不符時回傳 null */
  update(table: TableName, id: string, version: number, patch: Data): Promise<Result<Row | null>>
  fetch(table: TableName, ids: string[]): Promise<Result<Row[]>>
  saveRevision(table: TableName, id: string, snapshot: Data, reason: string): Promise<Result<null>>
}

type Op = {
  table: TableName
  id: string
  kind: 'insert' | 'patch'
  seq: number
  due: number
  /** insert 是整列；patch 的鍵可以是 'content' 或 jsonb 內的 'depth.mechanism' */
  data: Data
  /** 使用者動手修改前看到的值，用來判斷是否真的衝突 */
  base: Data
  version: number
  /** 新增第一次送出時的內容。沒收到回應時資料庫可能已經存了這一版，重送時用來找出之後又寫了什麼 */
  tried?: Data
  error?: string
}

export type SyncStatus = { state: 'saved' | 'saving' | 'offline' | 'auth' | 'error'; pending: number; message?: string }
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

const PREFIX = 'dr:op:'
const BACKOFF = [2_000, 5_000, 15_000, 30_000]
/** 這些欄位被覆蓋時不需要留下歷史 */
const NO_HISTORY = new Set(['status', 'last_position', 'last_activity_at', 'deleted_at', 'merged_into_id', 'category_id', 'cover_url', 'type', 'chapter', 'page'])

/** 外鍵順序：前面的表要先建立，後面的才能指向它 */
const INSERT_ORDER: TableName[] = ['categories', 'books', 'book_syntheses', 'captures', 'reflections', 'knowledge_cards', 'card_sources']
/** 分類名稱不可重複，改名與新增要照使用者的順序；其餘一律先新增，再修改 */
const rankOf = (o: Op) => (o.table === 'categories' ? 0 : o.kind === 'insert' ? INSERT_ORDER.indexOf(o.table) : INSERT_ORDER.length)
/** 由系統維護，不是使用者寫的內容 */
const SYSTEM = new Set(['id', 'user_id', 'version', 'created_at', 'updated_at'])

/** 資料庫傳回的日期格式與 jsonb 欄位順序會不同，比較前先統一 */
function canonical(v: unknown): unknown {
  if (typeof v === 'string') return /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v)) ? Date.parse(v) : v
  if (Array.isArray(v)) return v.map(canonical)
  if (v && typeof v === 'object') return Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)])
  return v
}
const equivalent = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
const keyOf = (table: TableName, id: string) => `${table}:${id}`

function read(row: Data | undefined, path: string): unknown {
  const dot = path.indexOf('.')
  if (dot < 0) return row?.[path]
  return (row?.[path.slice(0, dot)] as Data | undefined)?.[path.slice(dot + 1)]
}

function apply<T extends Data>(row: T, patch: Data): T {
  const out: Data = { ...row }
  for (const [path, value] of Object.entries(patch)) {
    const dot = path.indexOf('.')
    if (dot < 0) { out[path] = value; continue }
    const column = path.slice(0, dot)
    const inner = { ...(out[column] as Data | undefined) }
    if (value === '' || value === undefined) delete inner[path.slice(dot + 1)]
    else inner[path.slice(dot + 1)] = value
    out[column] = inner
  }
  return out as T
}

const columnsOf = (patch: Data) => [...new Set(Object.keys(patch).map((k) => k.split('.')[0]!))]
const pick = (row: Data, columns: string[]) => Object.fromEntries(columns.map((c) => [c, row[c]]))

export class SyncEngine {
  private ops = new Map<string, Op>()
  private known = new Map<string, Row>()
  private listeners = new Set<() => void>()
  private revision = 0
  private seq = 0
  private running = false
  private failures = 0
  private lastError?: SyncError
  private storageFull = false
  private timer?: ReturnType<typeof setTimeout>
  /** 兩台裝置改到同一欄、較早的版本已移入歷史時通知畫面 */
  onConflict?: () => void
  /** 一列資料確定存進資料庫後呼叫，讓讀取快取跟上，重新開啟時才不會看到舊清單 */
  onSaved?: (table: TableName, row: Row) => void
  /** 另一個分頁完成同步時通知畫面重新讀取 */
  onExternalSync?: () => void

  constructor(private transport: Transport, private store: Store | null) {
    if (!store) return
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (k?.startsWith(PREFIX)) this.load(k.slice(PREFIX.length))
    }
    for (const op of this.ops.values()) { op.due = 0; delete op.error; this.seq = Math.max(this.seq, op.seq) }
    this.schedule()
  }

  // ---------- 給畫面用 ----------

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getRevision = () => this.revision

  status(): SyncStatus {
    const pending = this.ops.size
    const failed = [...this.ops.values()].find((o) => o.error)
    if (this.storageFull) return { state: 'error', pending, message: '瀏覽器儲存空間不足，新內容可能無法保留，請先匯出備份' }
    if (failed) return { state: 'error', pending, message: failed.error }
    if (!pending) return { state: 'saved', pending }
    if (this.failures) return { state: this.lastError?.auth ? 'auth' : 'offline', pending, message: this.lastError?.message }
    return { state: 'saving', pending }
  }

  /** 把資料庫讀到的清單，疊上尚未同步或剛同步完的本機變更 */
  overlay<K extends TableName>(table: K, rows: Tables[K][], include: (row: Tables[K]) => boolean): Tables[K][] {
    const seen = new Set<string>()
    const out: Tables[K][] = []
    const push = (id: string, row?: Tables[K]) => {
      if (seen.has(id)) return
      seen.add(id)
      const r = this.resolve(table, id, row)
      if (r && include(r)) out.push(r)
    }
    for (const row of rows) push(row.id, row)
    const mine = `${table}:`
    for (const k of this.ops.keys()) if (k.startsWith(mine)) push(k.slice(mine.length))
    for (const k of this.known.keys()) if (k.startsWith(mine)) push(k.slice(mine.length))
    return out
  }

  private resolve<K extends TableName>(table: K, id: string, row?: Tables[K]): Tables[K] | undefined {
    const known = this.known.get(keyOf(table, id))
    let r: Data | undefined = row
    if (known && (!row || known.version >= row.version)) r = known
    const op = this.ops.get(keyOf(table, id))
    if (op?.kind === 'insert') r = op.data
    else if (op && r) r = apply(r, op.data)
    return r as Tables[K] | undefined
  }

  // ---------- 寫入 ----------

  insert<K extends TableName>(table: K, row: Tables[K]) {
    this.put({ table, id: row.id, kind: 'insert', seq: ++this.seq, due: Date.now(), data: { ...row }, base: {}, version: row.version })
  }

  /** row 是畫面上目前顯示的那一列；delay 用於打字時合併多次輸入 */
  patch<K extends TableName>(table: K, row: Tables[K], patch: Data, delay = 0) {
    const existing = this.ops.get(keyOf(table, row.id))
    const due = Date.now() + delay
    if (existing?.kind === 'insert') {
      this.put({ ...existing, data: apply(existing.data, patch), error: undefined })
      return
    }
    const op: Op = existing
      ? { ...existing, data: { ...existing.data }, base: { ...existing.base }, due, error: undefined }
      : { table, id: row.id, kind: 'patch', seq: ++this.seq, due, data: {}, base: {}, version: row.version }
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in op.base)) op.base[k] = read(row as Data, k)
      op.data[k] = v
    }
    this.put(op)
  }

  /** 永久刪除之後，忘掉本機記得的內容 */
  forget(table: TableName, id: string) {
    this.known.delete(keyOf(table, id))
    this.drop(keyOf(table, id))
    this.emit()
  }

  /** 資料庫自己改動了整張表（例如刪除分類），丟掉本機記得的版本，以重新讀取的為準 */
  forgetAll(table: TableName) {
    for (const k of this.known.keys()) if (k.startsWith(`${table}:`)) this.known.delete(k)
    this.emit()
  }

  /** 立刻送出所有待同步內容；全部完成時回傳 true */
  async flush(): Promise<boolean> {
    this.failures = 0
    for (const op of this.ops.values()) { op.due = 0; delete op.error }
    while (this.running) await new Promise((r) => setTimeout(r, 50))
    await this.pump()
    return this.ops.size === 0
  }

  retry = () => { void this.flush() }

  /** 其他分頁改動了 localStorage */
  handleStorage = (key: string | null) => {
    if (!key?.startsWith(PREFIX)) return
    const k = key.slice(PREFIX.length)
    if (this.store?.getItem(key) == null) {
      if (this.ops.delete(k)) this.onExternalSync?.()
    } else {
      this.load(k)
      const op = this.ops.get(k)
      if (op) op.due = Date.now() + 15_000 // 由對方送出；對方若關閉了，這裡接手
      this.schedule()
    }
    this.emit()
  }

  // ---------- 內部 ----------

  private load(k: string) {
    try {
      const op = JSON.parse(this.store!.getItem(PREFIX + k) ?? 'null') as Op | null
      if (op?.table && op.id) this.ops.set(k, op)
    } catch { /* 內容損毀時略過，不影響其他筆 */ }
  }

  private put(op: Op) {
    const k = keyOf(op.table, op.id)
    this.ops.set(k, op)
    this.save(k, op)
    this.emit()
    this.schedule()
  }

  private save(k: string, op: Op) {
    try { this.store?.setItem(PREFIX + k, JSON.stringify(op)); this.storageFull = false } catch { this.storageFull = true }
  }

  private drop(k: string) {
    this.ops.delete(k)
    this.store?.removeItem(PREFIX + k)
  }

  private emit() { this.revision++; for (const fn of this.listeners) fn() }

  private schedule() {
    clearTimeout(this.timer)
    if (this.running) return
    const waiting = [...this.ops.values()].filter((o) => !o.error)
    if (!waiting.length) return
    const wait = this.failures
      ? BACKOFF[Math.min(this.failures, BACKOFF.length) - 1]!
      : Math.max(0, Math.min(...waiting.map((o) => o.due)) - Date.now())
    this.timer = setTimeout(() => void this.pump(), wait)
  }

  private nextBatch(): Op[] {
    const now = Date.now()
    // 不能只照動作的先後：先前還沒送出的修改，可能後來才指向新建立的資料
    const ready = [...this.ops.values()].filter((o) => !o.error && o.due <= now).sort((a, b) => rankOf(a) - rankOf(b) || a.seq - b.seq)
    const first = ready[0]
    if (!first) return []
    // 同一張表相鄰的新增可以合併；修改彼此獨立，可以並行
    const stop = ready.findIndex((o) => o.kind !== first.kind || rankOf(o) !== rankOf(first))
    return ready.slice(0, Math.min(stop < 0 ? ready.length : stop, first.kind === 'insert' ? 100 : 6))
  }

  private async pump() {
    if (this.running) return
    this.running = true
    clearTimeout(this.timer)
    try {
      for (let batch = this.nextBatch(); batch.length; batch = this.nextBatch()) {
        const ok = batch[0]!.kind === 'insert'
          ? await this.sendInserts(batch)
          : (await Promise.all(batch.map((op) => this.sendPatch(op)))).every(Boolean)
        this.failures = ok ? 0 : this.failures + 1
        this.emit()
        if (!ok) break
      }
    } finally {
      this.running = false
      this.schedule()
    }
  }

  /** 暫時性錯誤回傳 false（稍後重試）；永久性錯誤標在該筆上並回傳 true（不擋其他筆） */
  private fail(op: Op, error: SyncError): boolean {
    if (error.transient) { this.lastError = error; return false }
    const current = this.ops.get(keyOf(op.table, op.id))
    if (current) { current.error = error.message; this.save(keyOf(op.table, op.id), current) }
    return true
  }

  private async sendInserts(batch: Op[]): Promise<boolean> {
    const table = batch[0]!.table
    const sent = batch.map((op) => structuredClone(op.data) as Row)
    for (const op of batch) if (!op.tried) { op.tried = structuredClone(op.data); this.save(keyOf(table, op.id), op) }
    const res = await this.transport.insert(table, sent)
    if (res.error) {
      if (res.error.transient) return this.fail(batch[0]!, res.error)
      if (batch.length > 1) {
        for (const op of batch) if (!(await this.sendInserts([op]))) return false
        return true
      }
      // 同一則筆記已經連結過這張卡，不必再連一次
      if (table === 'card_sources' && res.error.code === '23505') { this.drop(keyOf(table, batch[0]!.id)); return true }
      return this.fail(batch[0]!, res.error)
    }
    const rows = new Map(res.data.map((r) => [r.id, r]))
    const missing = new Set(sent.filter((r) => !rows.has(r.id)).map((r) => r.id))
    if (missing.size) {
      const existing = await this.transport.fetch(table, [...missing])
      if (existing.error) return this.fail(batch[0]!, existing.error)
      for (const r of existing.data) rows.set(r.id, r)
    }
    batch.forEach((op, i) => {
      const row = sent[i]!, server = rows.get(row.id)
      if (server && missing.has(row.id)) this.settle(table, row.id, this.arrived(op, row, server), server, 1)
      else this.settle(table, row.id, row, server)
    })
    return true
  }

  /** 先前的新增其實已經送達：找出當時存進去的版本，之後寫的內容才會接著補送，不會被當成已送達 */
  private arrived(op: Op, sent: Row, server: Row): Data {
    const then = server.version === 1 || !op.tried ? server : op.tried // 沒有人改過，資料庫裡的就是當時那一版
    return Object.fromEntries(Object.keys(sent).map((k) => [k, SYSTEM.has(k) || equivalent(sent[k], then[k]) ? sent[k] : then[k]]))
  }

  private async sendPatch(op: Op): Promise<boolean> {
    const k = keyOf(op.table, op.id)
    // 另一個分頁可能已經送出了
    if (this.store && this.store.getItem(PREFIX + k) == null) { this.ops.delete(k); this.onExternalSync?.(); return true }

    const sent = structuredClone(op.data)
    const base = { ...op.base }
    let server = this.known.get(k)
    if (server && server.version < op.version) server = undefined
    const nested = Object.keys(sent).some((p) => p.includes('.'))

    // 這次修改所根據的版本比已知的舊：期間有別的裝置改過，先檢查衝突再送
    let behind = !!server && server.version > op.version

    for (let attempt = 0; attempt < 5; attempt++) {
      if (!behind && (server || !nested)) {
        const body = server ? pick(apply(server, sent), columnsOf(sent)) : sent
        const res = await this.transport.update(op.table, op.id, server?.version ?? op.version, body)
        if (res.error) return this.fail(op, res.error)
        if (res.data) { this.settle(op.table, op.id, sent, res.data); return true }
      }
      behind = false
      const fresh = await this.transport.fetch(op.table, [op.id])
      if (fresh.error) return this.fail(op, fresh.error)
      server = fresh.data[0]
      if (!server) return this.fail(op, { message: '有一筆修改的對象已被永久刪除，無法儲存', transient: false })

      const clashes = Object.keys(sent).filter((p) => {
        const theirs = read(server, p) ?? ''
        return !NO_HISTORY.has(p) && theirs !== '' && !same(theirs, base[p] ?? '') && !same(theirs, sent[p])
      })
      if (clashes.length) {
        const res = await this.transport.saveRevision(op.table, op.id, pick(server, columnsOf(pick(sent, clashes))), '另一台裝置的版本，已被較晚的編輯取代')
        if (res.error) return this.fail(op, res.error)
        for (const p of clashes) base[p] = read(server, p)
        this.onConflict?.()
      }
    }
    return this.fail(op, { message: '這筆資料一直被其他裝置修改，稍後再試', transient: true })
  }

  /** 送出成功：移除已送達的部分，保留送出期間又打的字。based 是剩下的修改所根據的版本 */
  private settle(table: TableName, id: string, sent: Data, server?: Row, based = server?.version) {
    const k = keyOf(table, id)
    if (server) { this.known.set(k, server); this.onSaved?.(table, server) }
    const op = this.ops.get(k)
    if (!op) return
    const rest = Object.keys(op.data).filter((p) => !same(op.data[p], sent[p]))
    if (!rest.length) { this.drop(k); return }
    const next: Op = {
      ...op, kind: 'patch', tried: undefined, data: pick(op.data, rest), base: pick(sent, rest),
      version: based ?? op.version, due: Math.max(op.due, Date.now()),
    }
    this.ops.set(k, next)
    this.save(k, next)
  }
}
