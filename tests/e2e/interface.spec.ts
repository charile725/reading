import { must } from '../helpers'
import { addBook, expect, login, synced, test } from './fixtures'

test('長分類名稱完整換行，手機與閱讀狀態保持同一排', async ({ page, user }, info) => {
  const name = '文學與人文思考／閱讀方法與日常生活中的觀察筆記'
  const category = must(await user.db.from('categories').insert({ name }).select().single())
  const book = must(await user.db.from('books').insert({ title: '閱讀與思考', category_id: category.id, cover_url: '/icon.png' }).select().single())
  await login(page, user)
  await page.goto(`/books/${book.id}`)
  const control = page.getByRole('combobox', { name: '知識分類' })
  await expect(control).toHaveText(name)
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 812 })
    const bounds = await control.boundingBox()
    const status = await page.getByLabel('閱讀狀態').boundingBox()
    expect(bounds).not.toBeNull()
    expect(status).not.toBeNull()
    expect(Math.abs(bounds!.y + bounds!.height / 2 - status!.y - status!.height / 2)).toBeLessThan(1)
    const text = control.getByText(name, { exact: true })
    expect(await text.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
    expect(await text.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({ path: info.outputPath('mobile-long-category.png') })
  await control.click()
  await expect(page.getByRole('option', { name, exact: true })).toBeVisible()
  await page.keyboard.press('n')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('option', { name: '未分類', exact: true }).click()
  await expect(control).toHaveText('未分類')
  await control.click()
  await page.getByRole('option', { name: '＋ 新增分類…', exact: true }).click()
  const input = page.getByLabel('新分類名稱')
  await expect(input).toBeFocused()
  await input.fill('新的閱讀分類')
  await input.press('Enter')
  await expect(control).toHaveText('新的閱讀分類')
  await synced(page)
})

test('鍵盤：N 記筆記、J/K 移動、S 保留、X 封存、復原', async ({ page, user }) => {
  const book = must(await user.db.from('books').insert({ title: '鍵盤測試' }).select().single())
  must(await user.db.from('captures').insert(['甲', '乙', '丙'].map((content, i) => ({ book_id: book.id, content, created_at: new Date(Date.now() - i * 1000).toISOString() }))).select())
  await login(page, user)
  await page.goto('/inbox')
  const items = page.locator('[data-capture]')
  await expect(items).toHaveText([/甲/, /乙/, /丙/])
  await page.keyboard.press('j'); await page.keyboard.press('j'); await page.keyboard.press('s')
  await expect(items).toHaveText([/甲/, /丙/])
  await page.keyboard.press('x')
  await expect(items).toHaveText([/甲/])
  await page.getByRole('button', { name: '復原' }).last().click()
  await expect(items).toHaveText([/甲/, /丙/])

  // 全域快速筆記自動帶入最近在讀的書；在輸入框裡打 n 不會跳出視窗
  await page.keyboard.press('n')
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('書籍')).toHaveValue(book.id)
  await dialog.getByLabel('筆記內容').pressSequentially('nnn 快速筆記')
  await page.keyboard.press('Control+Enter')
  await expect(dialog).toHaveCount(0)
  await expect(items.first()).toContainText('nnn 快速筆記')
  await synced(page)
})

test('寫閱讀前想法時，背景更新不會搶走游標', async ({ page, user }) => {
  await login(page, user)
  await addBook(page, '游標測試')
  await synced(page)
  const box = page.getByLabel('為什麼我要閱讀這本書？')
  await expect(box).toBeVisible()
  await box.pressSequentially('想弄懂')
  await page.reload() // 還在儲存途中就重新整理
  await expect(box).toBeVisible()
  await expect(box).toHaveValue('想弄懂')
  await box.focus()
  await page.keyboard.press('End')
  // 讓快取過期後模擬切回視窗
  await page.clock.install(); await page.clock.fastForward(120_000)
  const again = page.waitForResponse((r) => r.url().includes('/rest/v1/captures') && r.request().method() === 'GET', { timeout: 15_000 })
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })))
  await page.keyboard.type('策略')
  await again
  await page.clock.fastForward(2_000)
  await page.keyboard.type('是什麼')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('想弄懂策略是什麼')
})

test('手機版：版面不溢出，底部可記筆記', async ({ browser, user }, info) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, baseURL: info.project.use.baseURL })).newPage()
  await login(page, user)
  const id = await addBook(page, '一本書名非常非常長而且完全沒有標點符號用來測試換行是否正常的管理學經典著作')
  await page.getByRole('button', { name: '記筆記' }).last().click()
  await page.getByRole('dialog').getByLabel('筆記內容').fill('手機上記的 https://example.com/a-very-long-url-without-any-break-opportunity-at-all-to-test-overflow')
  await page.getByRole('dialog').getByRole('button', { name: '儲存' }).click()
  for (const path of ['/library', '/inbox', '/knowledge', '/settings', `/books/${id}`, `/books/${id}/notes`, `/books/${id}/chapters`, `/books/${id}/synthesis`, `/books/${id}/cards`]) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
    await page.waitForTimeout(300)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow, path).toBeLessThanOrEqual(0)
    await page.screenshot({ path: info.outputPath(`mobile${path.replaceAll('/', '-').replace(id, 'book')}.png`) })
  }
})

test('任何裝置打開網址就直接進入，沒有登入畫面', async ({ request }) => {
  // 只檢查回應，不開啟畫面，也不寫入任何資料
  const first = await request.get('/inbox?x=1', { maxRedirects: 0 })
  expect(first.status()).toBe(307)
  expect(first.headers()['location']).toMatch(/^(http:\/\/localhost:3217)?\/open\?next=%2Finbox%3Fx%3D1$/)
  const open = await request.get('/open?next=/inbox', { headers: { 'x-forwarded-for': '203.0.113.7' }, maxRedirects: 0 })
  expect(open.status()).toBe(303)
  expect(open.headers()['location']).toBe('/inbox')
  expect(open.headers()['set-cookie']).toContain('auth-token')
  // 同時打開好幾個分頁，每一個都進得去
  const together = await Promise.all(Array.from({ length: 5 }, () => request.get('/open', { maxRedirects: 0 })))
  expect(together.map((r) => r.status())).toEqual([303, 303, 303, 303, 303])
  // 不會被利用來轉去別的網站
  const away = await request.get('/open?next=//evil.example.com', { maxRedirects: 0 })
  expect(away.headers()['location']).toBe('/library')
})

test('換頁不靠網路：書開啟後斷線，各分頁仍立即顯示內容', async ({ page, user }) => {
  const book = must(await user.db.from('books').insert({ title: '換頁測試' }).select().single())
  must(await user.db.from('captures').insert({ book_id: book.id, content: '換頁時要看得到的筆記' }).select())
  await login(page, user)
  let last = Date.now()
  page.on('response', () => { last = Date.now() })
  await page.goto(`/books/${book.id}`)
  await expect(page.locator('#main').getByText('換頁時要看得到的筆記').first()).toBeVisible()
  await expect.poll(() => Date.now() - last, { timeout: 30_000 }).toBeGreaterThan(2000) // 外殼與資料在這段時間預先載好
  await page.context().setOffline(true)

  const tabs = page.getByRole('navigation', { name: '書籍工作空間' })
  await tabs.getByRole('link', { name: '閱讀筆記' }).click()
  await expect(page.locator('#main [data-capture]')).toHaveCount(1, { timeout: 1000 })
  await tabs.getByRole('link', { name: '全書整合' }).click()
  await expect(page.locator('#main [data-field=one_liner]')).toBeVisible({ timeout: 1000 })
  await page.getByRole('navigation', { name: '主導覽' }).getByRole('link', { name: '待整理' }).click()
  await expect(page.locator('#main [data-capture]')).toHaveCount(1, { timeout: 1000 })
  await page.context().setOffline(false)
})
