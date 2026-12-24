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
  await page.getByRole('link', { name: '閱讀筆記' }).click()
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

test('章節標題可以修改，沒答完的也能改名或刪除，同名的不會多建一份', async ({ page, user }, info) => {
  const book = must(await user.db.from('books').insert({ title: '章節測試' }).select().single())
  const [draft, done] = must(await user.db.from('reflections').insert([
    { book_id: book.id, chapter: '第一章', recall_problem: '', recall_ideas: '', recall_reasons: '', submitted_at: null },
    { book_id: book.id, chapter: '第一章', recall_problem: '已答', recall_ideas: '已答', recall_reasons: '已答', submitted_at: new Date().toISOString() },
  ]).select()) as { id: string }[]
  await login(page, user)
  await page.goto(`/books/${book.id}/chapters`)
  const rows = page.locator('#main li')
  await expect(rows).toHaveCount(2)
  const answered = rows.filter({ hasNotText: '繼續作答' }), unanswered = rows.filter({ hasText: '繼續作答' })

  // Esc 取消；Enter 儲存
  const title = page.getByLabel('章節標題')
  await answered.getByRole('button', { name: /的操作/ }).click()
  await page.getByRole('menuitem', { name: '編輯標題' }).click()
  await expect(title).toBeFocused()
  await title.fill('不要這個'); await title.press('Escape')
  await expect(rows.getByText('第一章')).toHaveCount(2)
  await answered.getByRole('button', { name: /的操作/ }).click()
  await page.getByRole('menuitem', { name: '編輯標題' }).click()
  await title.fill('第二章'); await title.press('Enter')
  await expect(rows.getByText('第二章')).toBeVisible()
  await page.screenshot({ path: info.outputPath('chapters.png') })

  // 再輸入同名的章節：接著寫還沒答完的那一份
  await page.getByLabel('章節名稱').fill('第一章')
  await page.getByRole('button', { name: '開始閉卷回憶' }).click()
  await page.waitForURL(`**/recall/${draft!.id}`)
  await page.goBack()
  await unanswered.getByRole('button', { name: /的操作/ }).click()
  await page.getByRole('menuitem', { name: '刪除' }).click()
  await expect(rows).toHaveCount(1)

  // 章節頁裡也能改
  await rows.getByRole('link').click()
  await page.getByRole('button', { name: '章節操作' }).click()
  await page.getByRole('menuitem', { name: '編輯標題' }).click()
  await title.fill('第二章：好策略'); await title.press('Enter')
  await expect(page.getByRole('heading', { name: '第二章：好策略' })).toBeVisible()
  await synced(page)
  expect(must(await user.db.from('reflections').select('id, chapter').is('deleted_at', null))).toEqual([{ id: done!.id, chapter: '第二章：好策略' }])
})

test('總覽：最近筆記、核心知識、待解決問題同一種樣式，預設收合', async ({ page, user }, info) => {
  const book = must(await user.db.from('books').insert({ title: '總覽測試', status: 'finished' }).select().single())
  must(await user.db.from('captures').insert([{ book_id: book.id, content: '一則筆記' }, { book_id: book.id, content: '一個疑問', type: 'question' }]).select())
  const card = must(await user.db.from('knowledge_cards').insert({ name: '整體最佳化決策模型', type: 'model' }).select().single())
  must(await user.db.from('card_sources').insert({ book_id: book.id, card_id: card.id }).select())
  await login(page, user)
  await page.goto(`/books/${book.id}`)
  const main = page.locator('#main')
  const rows = main.locator('section button[aria-expanded]')
  await expect(rows).toHaveText([/最近筆記.*共 2 則/, /核心知識.*共 1 張/, /待解決問題.*共 1 個/])
  await expect(main.locator('section button[aria-expanded=true]')).toHaveCount(0)
  await expect(main.getByText('一則筆記')).toHaveCount(0)
  await expect(main.getByText('整體最佳化決策模型')).toHaveCount(0)
  await expect(page.getByText('閱讀前的想法')).toHaveCount(0) // 移到閱讀筆記
  await page.screenshot({ path: info.outputPath('overview.png'), fullPage: true })
  await rows.nth(0).click()
  await expect(main.getByText('一則筆記')).toBeVisible()
  await expect(rows.nth(1)).toHaveAttribute('aria-expanded', 'false')
  await rows.nth(1).click()
  await expect(main.getByRole('link', { name: /整體最佳化決策模型/ })).toBeVisible()
  await rows.nth(2).click()
  await expect(main.getByText('一個疑問')).toHaveCount(2)
  await page.screenshot({ path: info.outputPath('overview-open.png'), fullPage: true })
  await page.setViewportSize({ width: 375, height: 812 })
  await page.screenshot({ path: info.outputPath('overview-mobile.png'), fullPage: true })
  await main.getByRole('link', { name: /整理全書整合筆記/ }).click()
  await page.waitForURL('**/synthesis')
})

test('閱讀筆記：用按的依章節與類型篩選；舊備份裡已移除的類型仍看得到內容', async ({ page, user }, info) => {
  const book = must(await user.db.from('books').insert({ title: '篩選測試' }).select().single())
  must(await user.db.from('captures').insert(([
    ['甲', '第一章', 'excerpt'], ['乙', '第一章', 'question'], ['丙', '第二章', 'excerpt'], ['丁', '', null], ['戊', '第二章', 'critique'],
  ] as const).map(([content, chapter, type], i) => ({ book_id: book.id, content, chapter, type, created_at: new Date(Date.now() - 60_000 + i * 1000).toISOString() }))).select())
  await login(page, user)
  await page.goto(`/books/${book.id}/notes`)
  const notes = page.locator('[data-capture]')
  await expect(notes).toHaveCount(5)
  await expect(page.locator('#main').getByRole('textbox', { name: '筆記內容' })).toHaveCount(0) // 這一頁只存放
  const chapters = page.getByRole('group', { name: '依章節篩選' }), types = page.getByRole('group', { name: '依類型篩選' })
  await expect(chapters.getByRole('button')).toHaveText(['全部', '第一章', '第二章', '未填章節'])
  await expect(types.getByRole('button')).toHaveText(['全部', '原文摘錄', '核心知識', '個人洞察', '疑問', '實務應用'])
  await chapters.getByRole('button', { name: '第一章' }).click()
  await expect(notes).toHaveCount(2)
  await types.getByRole('button', { name: '原文摘錄' }).click()
  await expect(notes).toHaveText([/甲/])
  await page.screenshot({ path: info.outputPath('notes.png') })
  await chapters.getByRole('button', { name: '第一章' }).click() // 再按一次取消
  await expect(notes).toHaveText([/丙/, /甲/])
  await types.getByRole('button', { name: '全部' }).click()
  await chapters.getByRole('button', { name: '未填章節' }).click()
  await expect(notes).toHaveText([/丁/])
  await chapters.getByRole('button', { name: '全部' }).click()
  const old = notes.filter({ hasText: '戊' })
  await old.getByRole('button', { name: '更多操作' }).click()
  await expect(page.getByRole('menuitem', { name: '標記為實務應用' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: /批判/ })).toHaveCount(0)
})

test('閱讀筆記分頁：翻頁與篩選不讀資料庫，可以跨頁合併，搜尋結果會翻到那一頁', async ({ page, user }, info) => {
  const book = must(await user.db.from('books').insert({ title: '分頁測試', pre_reason: '想弄懂策略' }).select().single())
  const rows = must(await user.db.from('captures').insert(Array.from({ length: 23 }, (_, i) => ({
    book_id: book.id, content: `筆記${String(i + 1).padStart(2, '0')}`, chapter: i < 12 ? '第一章' : '第二章', created_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
  }))).select()) as { id: string; content: string }[]
  await login(page, user)
  let last = Date.now(), reads = 0
  page.on('request', (r) => { last = Date.now(); if (r.url().includes('/rest/v1/') && r.method() === 'GET') reads++ })
  await page.goto(`/books/${book.id}/notes`)
  const notes = page.locator('[data-capture]'), pager = page.getByRole('navigation', { name: '筆記分頁' })
  await expect(notes).toHaveCount(10)
  await expect(pager).toContainText('第 1／3 頁，共 23 則')
  await expect(pager.getByRole('button', { name: '上一頁' })).toBeDisabled()

  // 閱讀前的想法在最上面；已經有筆記就先收合
  await expect(page.getByLabel('為什麼我要閱讀這本書？')).toBeHidden()
  await page.getByText('閱讀前的想法').click()
  await expect(page.getByLabel('為什麼我要閱讀這本書？')).toHaveValue('想弄懂策略')
  await page.screenshot({ path: info.outputPath('pre-reading.png'), fullPage: true })
  expect((await page.getByText('閱讀前的想法').boundingBox())!.y).toBeLessThan((await page.getByRole('group', { name: '依狀態篩選' }).boundingBox())!.y)
  await page.getByText('閱讀前的想法').click()

  await expect.poll(() => Date.now() - last, { timeout: 30_000 }).toBeGreaterThan(2000)
  reads = 0
  await pager.getByRole('button', { name: '下一頁' }).click()
  await expect(notes.first()).toContainText('筆記11')
  await pager.getByRole('button', { name: '下一頁' }).click()
  await expect(notes).toHaveCount(3)
  await expect(pager.getByRole('button', { name: '下一頁' })).toBeDisabled()
  await page.getByRole('group', { name: '依章節篩選' }).getByRole('button', { name: '第一章' }).click()
  await expect(pager).toContainText('第 1／2 頁，共 12 則') // 換篩選回到第一頁
  await page.getByRole('group', { name: '依章節篩選' }).getByRole('button', { name: '全部' }).click()
  expect(reads).toBe(0)

  // 跨頁勾選，兩頁的都要併進來
  await notes.filter({ hasText: '筆記01' }).getByRole('button', { name: '更多操作' }).click()
  await page.getByRole('menuitem', { name: '把其他筆記併進來' }).click()
  await page.getByRole('checkbox', { name: /筆記02/ }).check()
  await pager.getByRole('button', { name: '下一頁' }).click()
  await page.getByRole('checkbox', { name: /筆記15/ }).check()
  await page.getByRole('button', { name: '併入 2 則' }).click()
  await expect(pager).toContainText('共 21 則')
  await synced(page)
  const merged = must(await user.db.from('captures').select('content, merged_into_id').not('merged_into_id', 'is', null).order('content')) as { content: string; merged_into_id: string }[]
  expect(merged).toEqual(['筆記02', '筆記15'].map((content) => ({ content, merged_into_id: rows.find((r) => r.content === '筆記01')!.id })))

  await page.goto(`/books/${book.id}/notes?note=${rows.find((r) => r.content === '筆記23')!.id}`)
  await expect(notes.filter({ hasText: '筆記23' })).toBeInViewport()
  await expect(pager).toContainText('第 3／3 頁')
  await pager.getByRole('button', { name: '上一頁' }).click() // 之後可以自由翻頁，不會被拉回去
  await expect(pager).toContainText('第 2／3 頁')
  await page.screenshot({ path: info.outputPath('paged.png') })

  must(await user.db.from('card_sources').insert({ book_id: book.id, card_id: must(await user.db.from('knowledge_cards').insert({ name: '策略核心', content: '診斷、方針、行動' }).select().single()).id }).select())
  await page.goto(`/books/${book.id}/cards`)
  await page.reload()
  await expect(page.getByRole('link', { name: /策略核心/ })).toBeVisible()
  await page.screenshot({ path: info.outputPath('cards.png') })
  await page.getByRole('button', { name: '新增知識卡' }).click()
  await page.screenshot({ path: info.outputPath('cards-form.png') })
})

test('總覽直接記筆記：N 跳到輸入框，不另開視窗，存一次就是一則', async ({ page, user }, info) => {
  const book = must(await user.db.from('books').insert({ title: '總覽記筆記' }).select().single())
  await login(page, user)
  await page.goto(`/books/${book.id}`)
  const box = page.getByLabel('筆記內容')
  await expect(box).toBeVisible()
  await expect(page.locator('#main').getByRole('button', { name: '批判反駁' })).toHaveCount(0)
  await page.keyboard.press('n')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('')
  await box.fill('打到一半')
  await page.getByRole('navigation', { name: '主導覽' }).getByRole('button', { name: /記筆記/ }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(box).toBeFocused()
  await page.screenshot({ path: info.outputPath('overview-composer.png') })
  await box.press('Control+Enter')
  await expect(page.getByText('已記到《總覽記筆記》')).toBeVisible()
  await expect(page.getByRole('button', { name: /最近筆記.*共 1 則/ })).toBeVisible()
  await synced(page)
  expect(must(await user.db.from('captures').select('content'))).toEqual([{ content: '打到一半' }])
})

test('手機版：版面不溢出，底部可記筆記', async ({ browser, user }, info) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true, baseURL: info.project.use.baseURL })).newPage()
  await login(page, user)
  const id = await addBook(page, '一本書名非常非常長而且完全沒有標點符號用來測試換行是否正常的管理學經典著作')
  await page.getByRole('button', { name: '記筆記' }).last().click()
  await expect(page.getByLabel('筆記內容')).toBeFocused() // 總覽上直接用頁面的輸入框
  await page.getByLabel('筆記內容').fill('手機上記的 https://example.com/a-very-long-url-without-any-break-opportunity-at-all-to-test-overflow')
  await page.getByRole('button', { name: '儲存' }).click()
  await synced(page)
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
  await expect(page.getByRole('button', { name: /最近筆記.*共 1 則/ })).toBeVisible()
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
