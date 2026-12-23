import { DEFAULT_CATEGORIES } from '@/lib/schema'
import { isLocalRequest } from '@/lib/local-only'
import { adminClient, serverClient } from '@/lib/supabase-server'

// 唯一的使用者。沒有密碼，也不會寄信；只用來讓資料庫的 RLS 認得資料屬於誰。
const OWNER = 'owner@deep-reading.local'

const page = (status: number, title: string, text: string) => new Response(
  `<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>:root{color-scheme:light dark}body{font:16px/1.8 system-ui,sans-serif;max-width:26rem;margin:22vh auto;padding:0 1.5rem}a{color:inherit}</style>
<h1 style="font-size:1.25rem">${title}</h1><p>${text}</p>${status === 503 ? '<p><a href="/library">再試一次</a></p>' : ''}</html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
)

/** 本機打開時自動取得登入狀態，全程不需要使用者輸入任何東西 */
export async function GET(request: Request) {
  if (!isLocalRequest(request.headers)) return page(403, '只能在安裝的電腦上開啟', '深讀沒有設定密碼，為了保護你的筆記，不接受其他裝置或網址的連線。')
  const admin = adminClient()
  if (!admin) return page(500, '缺少設定', '請在 .env.local 填入 SUPABASE_SECRET_KEY，再重新啟動。')

  const created = await admin.auth.admin.createUser({ email: OWNER, email_confirm: true })
  if (created.data.user) {
    const now = Date.now() // 逐筆錯開一毫秒，清單才會照定義的順序排列
    await admin.from('categories').insert(DEFAULT_CATEGORIES.map((name, i) => (
      { name, user_id: created.data.user!.id, created_at: new Date(now + i).toISOString() }
    )))
  } else if (created.error?.code !== 'email_exists') {
    return page(503, '連不上資料庫', '請確認網路連線。尚未同步的內容都還在這台電腦上。')
  }
  const link = await admin.auth.admin.generateLink({ type: 'magiclink', email: OWNER })
  if (link.error) return page(503, '連不上資料庫', '請確認網路連線。尚未同步的內容都還在這台電腦上。')
  const { error } = await (await serverClient()).auth.verifyOtp({ type: 'magiclink', token_hash: link.data.properties.hashed_token })
  if (error) return page(503, '無法開啟', '取得資料庫授權時失敗，請再試一次。')

  // 只允許回到站內路徑
  const next = new URL(request.url).searchParams.get('next') ?? ''
  return new Response(null, { status: 303, headers: { location: /^\/(?![/\\])/.test(next) ? next : '/library', 'cache-control': 'no-store' } })
}
