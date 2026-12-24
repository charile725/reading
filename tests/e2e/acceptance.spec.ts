import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { must } from '../helpers'
import { addBook, expect, login, note, synced, test } from './fixtures'

test('《好策略，壞策略》完整閱讀閉環', async ({ page, user, browser }, info) => {
  await login(page, user)
  await expect(page.getByText('還沒有書')).toBeVisible()

  // 新增書籍：只填書名，預設閱讀中
  const bookId = await addBook(page, '好策略，壞策略')
  await expect(page.getByLabel('閱讀狀態')).toHaveValue('reading')
  await page.getByLabel('作者').fill('Richard Rumelt')
  await page.getByRole('link', { name: '閱讀筆記' }).click()
  await page.getByLabel('我目前對這個主題有什麼理解？').fill('策略就是遠大的目標')
  await page.getByRole('navigation', { name: '書籍工作空間' }).getByRole('link', { name: '總覽' }).click()

  // 直接在總覽記筆記：類型、章節、頁碼都選填，章節沿用上一則
  await note(page, '好策略的核心包含診斷、指導方針、協調一致的行動。', { type: '原文摘錄', chapter: '第五章', page: '77' })
  await expect(page.getByLabel('章節', { exact: true })).toHaveValue('第五章')
  await note(page, '診斷是把複雜情況簡化成關鍵障礙', { type: '核心知識' })
  await note(page, '診斷就是找出關鍵障礙')
  await note(page, '小公司資源少，診斷錯了代價更大嗎？', { type: '疑問' })
  await note(page, '只看成功案例，可能有倖存者偏差', { type: '個人洞察' })
  await note(page, '這則只是隨手記的雜訊', { chapter: '' })
  await page.getByRole('link', { name: '閱讀筆記' }).click()
  await expect(page.locator('[data-capture]')).toHaveCount(6)

  // 閉卷回憶：送出前看不到筆記、導覽與搜尋
  await page.getByRole('link', { name: '章節理解' }).click()
  await page.getByLabel('章節名稱').fill('第五章')
  await page.getByRole('button', { name: '開始閉卷回憶' }).click()
  await page.waitForURL('**/recall/*')
  await expect(page.getByRole('heading', { name: '第五章' })).toBeVisible()
  await expect(page.getByText('診斷是把複雜情況簡化')).toHaveCount(0)
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('recall.png') })
  const submit = page.getByRole('button', { name: '完成回憶，對照筆記' })
  await expect(submit).toBeDisabled()
  await page.getByLabel('這個章節主要在解決什麼問題？').fill('什麼才算一個策略')
  await page.getByLabel('我記得哪些重要思想或概念？').fill('策略核心的三個元素')
  await page.getByRole('button', { name: '想不起來' }).click()
  await submit.click()
  await page.waitForURL('**/chapters/*')
  await expect(page.getByText('（想不起來）')).toBeVisible()
  await expect(page.locator('[data-capture]')).toHaveCount(5)
  await expect(page.getByLabel('這個章節主要在解決什麼問題？')).toHaveCount(0) // 已鎖定，沒有輸入框
  await page.getByLabel('對照筆記後的修正').fill('我漏了「協調一致」這個條件')
  await page.getByRole('button', { name: '背後的因果機制是什麼？' }).click()
  await page.getByLabel('背後的因果機制是什麼？').fill('集中資源在關鍵點，才能放大效果')

  // 整理：合併、封存、保留、轉成知識卡
  await page.goto('/inbox')
  await expect(page.locator('[data-capture]')).toHaveCount(6)
  const item = (text: string) => page.locator('[data-capture]').filter({ hasText: text })
  await item('隨手記的雜訊').getByRole('button', { name: '封存', exact: true }).click()
  await item('倖存者偏差').getByRole('button', { name: '保留', exact: true }).click()
  await item('診斷是把複雜情況').getByRole('button', { name: '更多操作' }).click()
  await page.getByRole('menuitem', { name: '把其他筆記併進來' }).click()
  await page.getByRole('checkbox', { name: /診斷就是找出關鍵障礙/ }).check()
  await page.getByRole('button', { name: '併入 1 則' }).click()
  await expect(item('診斷是把複雜情況').getByText('另有 1 則合併筆記')).toBeVisible()
  await expect(page.locator('[data-capture]')).toHaveCount(3)

  await item('診斷、指導方針').getByRole('button', { name: '做成知識卡' }).click()
  const form = page.getByRole('form', { name: '建立知識卡' })
  await expect(form.getByLabel('知識內容')).toHaveValue('') // 原文不自動帶入，要用自己的話寫
  await form.getByLabel('知識名稱').fill('策略核心')
  await form.getByLabel('知識類型').selectOption('model')
  await form.getByLabel('知識內容').fill('診斷問題、訂出方針、讓行動互相配合')
  await form.getByRole('button', { name: '建立知識卡' }).click()
  await expect(page.locator('[data-capture]')).toHaveCount(2)

  // 同一張卡連結第二則筆記，不重複建卡
  await item('診斷是把複雜情況').getByRole('button', { name: '做成知識卡' }).click()
  await form.getByLabel('知識名稱').fill('策略核心')
  await expect(form.getByText('已經有同名的知識卡')).toBeVisible()
  await form.getByRole('button', { name: '連結到既有的卡' }).click()

  await item('小公司資源少').getByRole('button', { name: '更多操作' }).click()
  await page.getByRole('menuitem', { name: '轉為待研究問題' }).click()
  await expect(form.getByLabel('知識名稱')).toHaveValue('小公司資源少，診斷錯了代價更大嗎？')
  await form.getByRole('button', { name: '建立知識卡' }).click()
  await expect(page.getByText('都整理完了')).toBeVisible()

  // 知識卡：深度欄位、來源
  await page.getByRole('link', { name: '知識庫' }).first().click()
  await page.getByRole('link', { name: /策略核心/ }).click()
  await page.getByRole('button', { name: '失效條件' }).click()
  await page.getByLabel('失效條件').fill('環境變動太快，診斷來不及更新')
  await expect(page.getByText('第五章 · p.77')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'Richard Rumelt' })).toHaveCount(2)
  await synced(page)
  await page.screenshot({ path: info.outputPath('card.png'), fullPage: true })

  // 全書整合：引用素材，閱讀前的理解自動帶入
  await page.goto(`/books/${bookId}/synthesis`)
  const field = (key: string) => page.locator(`[data-field=${key}]`)
  await field('one_liner').getByRole('textbox').fill('策略是針對關鍵障礙的取捨與集中')
  await field('models').getByRole('button', { name: /引用素材/ }).click()
  await field('models').getByRole('button', { name: /策略核心/ }).click()
  await expect(field('models').getByRole('link', { name: '策略核心' })).toBeVisible()
  await field('problem').getByRole('button', { name: /引用素材/ }).click()
  await field('problem').getByRole('button', { name: /什麼才算一個策略/ }).click()
  await expect(field('before').getByText('策略就是遠大的目標')).toBeVisible()
  await page.getByText('批判性評估').click()
  await field('flaws').getByRole('textbox').fill('案例都是成功者，可能有倖存者偏差')
  await synced(page)
  await page.screenshot({ path: info.outputPath('synthesis.png'), fullPage: true })

  // 搜尋：五種內容都找得到，並能打開
  await page.keyboard.press('Escape')
  const search = async (q: string, kind: string) => {
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: /搜尋/ }).fill(q)
    const hit = page.getByRole('option').filter({ hasText: kind }).first()
    await expect(hit).toBeVisible()
    return hit
  }
  for (const [q, kind] of [['好策略', '書籍'], ['來不及更新', '知識卡'], ['協調一致 漏了', '章節理解'], ['取捨與集中', '全書整合']] as const) {
    await search(q, kind)
    await page.keyboard.press('Escape')
  }
  const hit = await search('雜訊', '筆記') // 封存的筆記也找得回來
  await page.screenshot({ path: info.outputPath('search.png') })
  await hit.click()
  await expect(page.locator('[data-capture]').filter({ hasText: '雜訊' })).toBeInViewport()

  // 總覽
  await page.goto(`/books/${bookId}`)
  await expect(page.getByLabel('上次閱讀位置')).toHaveValue('第五章')
  const open = page.locator('section').filter({ has: page.getByRole('heading', { name: '待解決問題' }) })
  await open.getByRole('button', { name: /待解決問題/ }).click()
  await expect(open.getByRole('link')).toHaveText(['小公司資源少，診斷錯了代價更大嗎？']) // 筆記與卡片不重複列出
  await page.screenshot({ path: info.outputPath('overview.png'), fullPage: true })

  // 匯出
  await page.goto('/settings')
  const download = async (name: string) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()])
    return readFile(await d.path())
  }
  const backup = JSON.parse((await download('下載完整備份')).toString())
  expect(backup.tables.captures).toHaveLength(6)
  expect(backup.tables.card_sources).toHaveLength(3)
  const files = unzipSync(await download('匯出 Markdown'))
  expect(Object.keys(files).sort()).toEqual(['書籍/好策略，壞策略.md', '知識卡/小公司資源少，診斷錯了代價更大嗎？.md', '知識卡/策略核心.md'].sort())
  expect(strFromU8(files['知識卡/策略核心.md']!)).toContain('[[好策略，壞策略]] · 第五章 · p.77')
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true })

  // 換一個全新的瀏覽器（沒有任何本機快取）登入，資料都在
  const fresh = await (await browser.newContext()).newPage()
  await login(fresh, user)
  await fresh.getByRole('link', { name: /好策略，壞策略/ }).first().click()
  await fresh.getByRole('link', { name: '全書整合' }).click()
  await expect(fresh.locator('[data-field=one_liner]').getByRole('textbox')).toHaveValue('策略是針對關鍵障礙的取捨與集中')
  await expect(fresh.locator('[data-field=models]').getByRole('link', { name: '策略核心' })).toBeVisible()

  // 直接查資料庫確認，不只看畫面
  const [caps, refl] = await Promise.all([
    user.db.from('captures').select('content, status, merged_into_id'),
    user.db.from('reflections').select('recall_reasons, correction, deep').single(),
  ])
  expect(must(caps).filter((c) => c.status === 'inbox')).toEqual([])
  expect(must(caps).filter((c) => c.merged_into_id)).toHaveLength(1)
  expect(must(refl)).toEqual({ recall_reasons: '（想不起來）', correction: '我漏了「協調一致」這個條件', deep: { mechanism: '集中資源在關鍵點，才能放大效果' } })
})
