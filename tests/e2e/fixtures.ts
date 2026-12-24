import { createServerClient } from '@supabase/ssr'
import { test as base, expect, type Page } from '@playwright/test'
import { createTempUser, deleteTempUser, type TempUser } from '../helpers'

/** 直接放入臨時帳號的授權 */
export async function authorize(page: Page, user: TempUser) {
  const jar = new Map<string, string>()
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => { for (const c of list) jar.set(c.name, c.value) } },
  })
  // 沿用建立帳號時的授權，不再登入一次：Supabase 對同一網路的登入次數有上限
  const { data: { session } } = await user.db.auth.getSession()
  const { error } = await client.auth.setSession(session!)
  if (error) throw error
  await page.context().addCookies([...jar].map(([name, value]) => ({ name, value, domain: 'localhost', path: '/' })))
}

export async function login(page: Page, user: TempUser) {
  // /open 會取得你本人的授權。測試一律擋下，確保不可能寫進你的資料
  await page.context().route('**/open', (r) => r.abort())
  await authorize(page, user)
  await page.goto('/library')
  await expect(page.getByRole('heading', { name: '書庫' })).toBeVisible()
}

/** 等所有內容都送達資料庫 */
export const synced = (page: Page) => expect(page.locator('[data-sync]:visible').first()).toHaveAttribute('data-sync', 'saved', { timeout: 20_000 })

export async function addBook(page: Page, title: string) {
  await page.goto('/library')
  await page.getByLabel('書名').fill(title)
  await page.getByLabel('書名').press('Enter')
  await page.waitForURL('**/books/*')
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
  return page.url().split('/').pop()!
}

export async function note(page: Page, content: string, opts: { type?: string; chapter?: string; page?: string } = {}) {
  const box = page.getByLabel('筆記內容')
  await box.fill(content)
  if (opts.type) await page.locator('form').filter({ has: box }).getByRole('button', { name: opts.type }).click()
  if (opts.chapter !== undefined) await page.getByLabel('章節', { exact: true }).fill(opts.chapter)
  if (opts.page) await page.getByLabel('頁碼').fill(opts.page)
  await box.press('Control+Enter')
  await expect(box).toHaveValue('')
}

export const test = base.extend<{ user: TempUser; problems: string[] }>({
  user: async ({}, use) => { const user = await createTempUser(); await use(user); await deleteTempUser(user) },
  // 任何未處理的例外或主控台錯誤都算失敗（斷線測試產生的網路錯誤除外）
  problems: [async ({ page }, use) => {
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(m.text()) })
    await use(problems)
    expect(problems).toEqual([])
  }, { auto: true }],
})
export { expect }
