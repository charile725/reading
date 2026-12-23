'use client'
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { useMemo, useSyncExternalStore } from 'react'
import { engine } from './engine'
import { supabase } from './supabase'
import type { Row } from './sync'
import type { Book, Capture, Card, CardSource, Category, Reflection, Revision, Synthesis, TableName, Tables } from './types'

const PAGE = 1000

/** PostgREST 一次最多回 1000 列，超過就接著讀 */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    out.push(...(data as T[]))
    if (!data || data.length < PAGE) return out
  }
}

type Scope<K extends TableName> = { table: K; include: (row: Tables[K]) => boolean }

/** 每個查詢涵蓋哪張表的哪些列。畫面疊加與快取更新共用這一份，不會各說各話。 */
function scopeOf(key: QueryKey): { [K in TableName]: Scope<K> }[TableName] | null {
  const [name, a, b] = key as string[]
  switch (name) {
    case 'categories': return { table: 'categories', include: () => true }
    case 'books': return { table: 'books', include: (r) => !r.deleted_at }
    case 'cards': return { table: 'knowledge_cards', include: (r) => !r.deleted_at }
    case 'card_sources': return { table: 'card_sources', include: (r) => !r.deleted_at }
    case 'reflections': return { table: 'reflections', include: (r) => r.book_id === a && !r.deleted_at }
    case 'synthesis': return { table: 'book_syntheses', include: (r) => r.id === a }
    case 'captures':
      if (a === 'inbox') return { table: 'captures', include: (r) => !r.deleted_at && (r.status === 'inbox' || Boolean(r.merged_into_id)) }
      if (a === 'book') return { table: 'captures', include: (r) => r.book_id === b && !r.deleted_at }
      return { table: 'captures', include: (r) => (b ?? '').split(',').includes(r.id) }
    default: return null
  }
}

/** 一列資料存進資料庫後，更新所有相關的讀取快取 */
export function writeBack(client: QueryClient, table: TableName, row: Row) {
  for (const query of client.getQueryCache().getAll()) {
    const scope = scopeOf(query.queryKey)
    const rows = query.state.data as Row[] | undefined
    if (scope?.table !== table || !rows) continue
    const at = rows.findIndex((r) => r.id === row.id)
    if (at >= 0 && rows[at]!.version > row.version) continue
    const keep = (scope.include as (r: unknown) => boolean)(row)
    if (at < 0 && !keep) continue
    const next = at < 0 ? [...rows, row] : keep ? rows.with(at, row) : rows.toSpliced(at, 1)
    client.setQueryData(query.queryKey, next, { updatedAt: query.state.dataUpdatedAt })
  }
}

const HYDRATING = -1
/** 首次載入比對伺服器畫面時回傳 -1，此時不能顯示本機內容 */
export function useSyncRevision() {
  return useSyncExternalStore(engine.subscribe, engine.getRevision, () => HYDRATING)
}

function useRows<K extends TableName>(
  queryKey: string[],
  load: () => Promise<Tables[K][]>,
  sort: (a: Tables[K], b: Tables[K]) => number,
  enabled = true,
  placeholder?: () => Tables[K][] | undefined,
) {
  const query = useQuery<Tables[K][]>({ queryKey, queryFn: load, enabled, placeholderData: placeholder as undefined })
  const revision = useSyncRevision()
  const key = queryKey.join('|')
  const rows = useMemo(() => {
    if (revision === HYDRATING) return []
    const { table, include } = scopeOf(queryKey) as unknown as Scope<K>
    return engine.overlay(table, query.data ?? [], include).sort(sort)
    // queryKey 與 sort 的內容由 key 代表
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.data, revision, key])
  // 清單可能還不是最新的，此時不要下「找不到」或「沒有資料」的結論
  const settling = revision === HYDRATING || (enabled && query.fetchStatus !== 'paused' && (query.isPending || query.isFetching))
  return { rows, settling, loading: settling && !rows.length }
}

const newest = (a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at)
const oldest = (a: { created_at: string }, b: { created_at: string }) => a.created_at.localeCompare(b.created_at)

export function useCategories() {
  return useRows<'categories'>(['categories'],
    () => readAll<Category>((f, t) => supabase.from('categories').select('*').order('id').range(f, t)), oldest)
}

export function useBooks() {
  return useRows<'books'>(['books'],
    () => readAll<Book>((f, t) => supabase.from('books').select('*').is('deleted_at', null).order('id').range(f, t)),
    (a, b) => b.last_activity_at.localeCompare(a.last_activity_at))
}

export function useBook(id: string) {
  const { rows, settling } = useBooks()
  return { book: rows.find((b) => b.id === id), loading: settling }
}

/** 收件匣。已合併的筆記一起讀回，才能顯示在主筆記底下。 */
export function useInbox() {
  const { rows: books, settling: booksSettling } = useBooks()
  const q = useRows<'captures'>(['captures', 'inbox'],
    () => readAll<Capture>((f, t) => supabase.from('captures').select('*').is('deleted_at', null)
      .or('status.eq.inbox,merged_into_id.not.is.null').order('id').range(f, t)), newest)
  const byId = useMemo(() => new Map(books.map((b) => [b.id, b])), [books])
  const rows = useMemo(() => q.rows.filter((c) => byId.has(c.book_id)), [q.rows, byId])
  const inbox = useMemo(() => rows.filter((c) => !c.merged_into_id && c.status === 'inbox'), [rows])
  return { inbox, all: rows, books: byId, loading: !inbox.length && (q.settling || booksSettling) }
}

const loadBookCaptures = (bookId: string) => () =>
  readAll<Capture>((f, t) => supabase.from('captures').select('*').eq('book_id', bookId).is('deleted_at', null).order('id').range(f, t))
const loadReflections = (bookId: string) => () =>
  readAll<Reflection>((f, t) => supabase.from('reflections').select('*').eq('book_id', bookId).is('deleted_at', null).order('id').range(f, t))
const loadSynthesis = (bookId: string) => () =>
  readAll<Synthesis>((f, t) => supabase.from('book_syntheses').select('*').eq('id', bookId).range(f, t))

/** 先把一本書各分頁的資料讀好，點進去就有內容，不會先閃一下「讀取中」 */
export function prefetchBook(client: QueryClient, bookId: string) {
  return Promise.all([
    client.prefetchQuery({ queryKey: ['captures', 'book', bookId], queryFn: loadBookCaptures(bookId) }),
    client.prefetchQuery({ queryKey: ['reflections', bookId], queryFn: loadReflections(bookId) }),
    client.prefetchQuery({ queryKey: ['synthesis', bookId], queryFn: loadSynthesis(bookId) }),
  ])
}

export function useBookCaptures(bookId: string) {
  return useRows<'captures'>(['captures', 'book', bookId], loadBookCaptures(bookId), newest)
}

export function useCapturesById(ids: string[]) {
  const client = useQueryClient()
  return useRows<'captures'>(['captures', 'ids', [...ids].sort().join(',')],
    () => readAll<Capture>((f, t) => supabase.from('captures').select('*').in('id', ids).order('id').range(f, t)), oldest, ids.length > 0,
    // 這些筆記多半已經在其他清單裡讀過，先拿來顯示
    () => {
      const wanted = new Set(ids)
      const found = new Map<string, Capture>()
      for (const [, rows] of client.getQueriesData<Capture[]>({ queryKey: ['captures'] })) for (const r of rows ?? []) if (wanted.has(r.id)) found.set(r.id, r)
      return found.size ? [...found.values()] : undefined
    })
}

export function useReflections(bookId: string) {
  return useRows<'reflections'>(['reflections', bookId], loadReflections(bookId), oldest)
}

export function useSynthesis(bookId: string) {
  const { rows, loading } = useRows<'book_syntheses'>(['synthesis', bookId], loadSynthesis(bookId), () => 0)
  // 整合筆記由資料庫隨書建立；書剛新增、還沒同步時先給空白的一份
  const synthesis: Synthesis = rows[0] ?? { id: bookId, version: 0, sections: {}, refs: {}, created_at: '', updated_at: '' }
  return { synthesis, loading }
}

export function useCards() {
  return useRows<'knowledge_cards'>(['cards'],
    () => readAll<Card>((f, t) => supabase.from('knowledge_cards').select('*').is('deleted_at', null).order('id').range(f, t)),
    (a, b) => b.updated_at.localeCompare(a.updated_at))
}

export function useCardSources() {
  return useRows<'card_sources'>(['card_sources'],
    () => readAll<CardSource>((f, t) => supabase.from('card_sources').select('*').is('deleted_at', null).order('id').range(f, t)), oldest)
}

export function useBookCards(bookId: string) {
  const { rows: cards, loading } = useCards()
  const { rows: sources } = useCardSources()
  return useMemo(() => {
    const ids = new Set(sources.filter((s) => s.book_id === bookId).map((s) => s.card_id))
    return { cards: cards.filter((c) => ids.has(c.id)), loading }
  }, [cards, sources, bookId, loading])
}

/** 筆記 id → 由它產生的知識卡 */
export function useCaptureCards() {
  const { rows: cards } = useCards()
  const { rows: sources } = useCardSources()
  return useMemo(() => {
    const byId = new Map(cards.map((c) => [c.id, c]))
    const out = new Map<string, Card[]>()
    for (const s of sources) {
      const card = byId.get(s.card_id)
      if (s.capture_id && card) out.set(s.capture_id, [...(out.get(s.capture_id) ?? []), card])
    }
    return out
  }, [cards, sources])
}

export function useRevisions(entityId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['revisions', entityId],
    enabled,
    staleTime: 0,
    queryFn: () => readAll<Revision>((f, t) => supabase.from('revisions').select('*').eq('entity_id', entityId).order('created_at', { ascending: false }).order('id').range(f, t)),
  })
}

export type SearchKind = 'book' | 'card' | 'synthesis' | 'reflection' | 'capture'
export type SearchHit = {
  kind: SearchKind; id: string; book_id: string | null; title: string; subtype: string | null; snippet: string; updated_at: string
}

export function useSearch(q: string, kind: SearchKind | null, category: string | null) {
  return useQuery<SearchHit[]>({
    queryKey: ['search', q, kind, category],
    enabled: q.trim() !== '',
    staleTime: 0,
    gcTime: 60_000,
    placeholderData: (prev) => prev,
    queryFn: async ({ signal }) => {
      await engine.flush() // 剛寫下的內容也要找得到
      const { data, error } = await supabase.rpc('search_all', { q, kinds: kind ? [kind] : null, cat: category }).abortSignal(signal)
      if (error) throw new Error(error.message)
      return data as SearchHit[]
    },
  })
}
