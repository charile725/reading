'use client'
// 資料庫授權失效時，在背景向本機伺服器重新取得，畫面不跳走、正在打的字不受影響。
let running: Promise<boolean> | null = null
let succeededAt = 0

export function reauthorize(): Promise<boolean> {
  if (Date.now() - succeededAt < 10_000) return Promise.resolve(true) // 同時失敗的多筆寫入共用同一次結果
  return (running ??= (async () => {
    try {
      const r = await fetch('/open', { redirect: 'manual', cache: 'no-store' })
      const ok = r.ok || r.type === 'opaqueredirect'
      if (ok) succeededAt = Date.now()
      return ok
    } catch {
      return false
    } finally {
      running = null
    }
  })())
}
