import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
const opts = { auth: { persistSession: false, autoRefreshToken: false } }

export const admin = createClient(url, process.env.SUPABASE_SECRET_KEY!, opts)
export const anon = createClient(url, publishable, opts)

export type TempUser = { id: string; email: string; password: string; db: SupabaseClient }

/** 建立用完即丟的帳號。資料靠 RLS 與真正的使用者隔離，刪除帳號時一併清除。 */
export async function createTempUser(): Promise<TempUser> {
  const email = `test-${crypto.randomUUID()}@example.com`
  const password = crypto.randomUUID()
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  const db = createClient(url, publishable, opts)
  const signIn = await db.auth.signInWithPassword({ email, password })
  if (signIn.error) { await admin.auth.admin.deleteUser(data.user.id); throw signIn.error } // 不留下沒人清的帳號
  return { id: data.user.id, email, password, db }
}

export async function deleteTempUser(user?: TempUser) {
  if (!user) return
  if (!/^test-.*@example\.com$/.test(user.email)) throw new Error('只能刪除測試帳號')
  const { error } = await admin.auth.admin.deleteUser(user.id)
  if (error) throw error
}

export function must<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message)
  return r.data as NonNullable<T>
}
