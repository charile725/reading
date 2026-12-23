'use client'
import type { PostgrestError } from '@supabase/supabase-js'
import { reauthorize } from './reauthorize'
import { supabase } from './supabase'
import { SyncEngine, type Row, type SyncError, type Transport } from './sync'
import type { TableName } from './types'

function toError(error: PostgrestError | { message: string; code?: string }, status: number): SyncError {
  // 授權過期是 401；授權對應的使用者已經不存在時，會變成 user_id 外鍵錯誤
  const auth = status === 401 || (error.code === '23503' && error.message.includes('_user_id_fkey'))
  const transient = auth || status === 0 || status === 408 || status === 429 || status >= 500
  return { message: auth ? '資料庫授權已過期' : error.message, code: error.code, transient, auth }
}

const timeout = () => AbortSignal.timeout(20_000)

type Reply = { error: PostgrestError | null; status: number }
/** 因授權失效而失敗時，重新取得授權後再試一次 */
async function send<T extends Reply>(request: () => PromiseLike<T>): Promise<T> {
  const first = await request()
  if (!first.error || !toError(first.error, first.status).auth || !(await reauthorize())) return first
  engine.onExternalSync?.() // 先前讀到的內容可能不完整，一併重讀
  return request()
}

const transport: Transport = {
  async insert(table, rows) {
    const { data, error, status } = await send(() => supabase.from(table)
      .upsert(rows, { onConflict: 'id', ignoreDuplicates: true, defaultToNull: false }).select().abortSignal(timeout()))
    return error ? { data: null, error: toError(error, status) } : { data: data as Row[], error: null }
  },
  async update(table, id, version, patch) {
    const { data, error, status } = await send(() => supabase.from(table)
      .update(patch).eq('id', id).eq('version', version).select().abortSignal(timeout()))
    return error ? { data: null, error: toError(error, status) } : { data: (data[0] as Row | undefined) ?? null, error: null }
  },
  async fetch(table, ids) {
    const { data, error, status } = await send(() => supabase.from(table).select('*').in('id', ids).abortSignal(timeout()))
    return error ? { data: null, error: toError(error, status) } : { data: data as Row[], error: null }
  },
  async saveRevision(table: TableName, id, snapshot, reason) {
    const { error, status } = await send(() => supabase.from('revisions')
      .insert({ entity_type: table, entity_id: id, snapshot, reason }).abortSignal(timeout()))
    return error ? { data: null, error: toError(error, status) } : { data: null, error: null }
  },
}

export const engine = new SyncEngine(transport, typeof window === 'undefined' ? null : window.localStorage)
