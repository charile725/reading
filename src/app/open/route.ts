import { createHmac } from 'node:crypto'
import { DEFAULT_CATEGORIES } from '@/lib/schema'
import { adminClient, serverClient } from '@/lib/supabase-server'

// 唯一的使用者。沒有密碼，也不會寄信；只用來讓資料庫的 RLS 認得資料屬於誰。
const OWNER = 'owner@deep-reading.local'
const NO_STORE = { 'cache-control': 'no-store' }

type Problem = { status: number; title: string; text: string }
const OFFLINE: Problem = { status: 503, title: '連不上資料庫', text: '請確認網路連線。尚未同步的內容都還在這台裝置上。' }

const page = ({ status, title, text }: Problem) => new Response(
  `<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.8 system-ui,sans-serif;max-width:26rem;margin:22vh auto;padding:0 1.5rem}a{color:inherit}</style>
<h1 style="font-size:1.25rem">${title}</h1><p>${text}</p>${status === 503 ? '<p><a href="/library">再試一次</a></p>' : ''}</html>`,
  { status, headers: { ...NO_STORE, 'content-type': 'text/html; charset=utf-8' } },
)

/** 伺服器內部使用，由金鑰算出，不需要保存，也不會出現在任何畫面 */
const ownerPassword = (secret: string) => `Dr1!${createHmac('sha256', secret).update('deep-reading/owner/v1').digest('base64url')}`

/** 第一次使用，或換過 SUPABASE_SECRET_KEY 之後執行一次 */
async function prepareOwner(admin: NonNullable<ReturnType<typeof adminClient>>, password: string) {
  const created = await admin.auth.admin.createUser({ email: OWNER, password, email_confirm: true })
  if (created.data.user) {
    const now = Date.now() // 逐筆錯開一毫秒，清單才會照定義的順序排列
    await admin.from('categories').insert(DEFAULT_CATEGORIES.map((name, i) => (
      { name, user_id: created.data.user!.id, created_at: new Date(now + i).toISOString() }
    )))
  } else if (created.error?.code === 'email_exists') {
    const { data } = await admin.auth.admin.generateLink({ type: 'magiclink', email: OWNER }) // 只用來查出使用者 id
    if (data.user) await admin.auth.admin.updateUserById(data.user.id, { password })
  }
}

/**
 * 取得資料庫授權並寫進 cookie。
 * App 沒有登入步驟，這是使用者的決定。
 * 不用一次性連結（magic link）取得授權：同時打開會互相作廢，而且很快就碰到 Supabase 的次數限制。
 */
async function authorize(): Promise<Problem | null> {
  const admin = adminClient()
  if (!admin) return { status: 500, title: '缺少設定', text: '伺服器沒有設定 SUPABASE_SECRET_KEY。' }
  const password = ownerPassword(process.env.SUPABASE_SECRET_KEY!)
  const client = await serverClient()
  const enter = async () => (await client.auth.signInWithPassword({ email: OWNER, password })).error

  let error = await enter()
  if (error?.code === 'invalid_credentials') {
    await prepareOwner(admin, password)
    error = await enter()
  }
  return error ? OFFLINE : null
}

/** 打開 App 時自動取得授權 */
export async function GET(request: Request) {
  // 只允許回到站內路徑
  const wanted = new URL(request.url).searchParams.get('next') ?? ''
  const next = /^\/(?![/\\])/.test(wanted) ? wanted : '/library'
  const problem = await authorize()
  return problem ? page(problem) : new Response(null, { status: 303, headers: { ...NO_STORE, location: next } })
}

/** 授權失效時，由畫面在背景更新 */
export async function POST() {
  return new Response(null, { status: (await authorize())?.status ?? 204, headers: NO_STORE })
}
