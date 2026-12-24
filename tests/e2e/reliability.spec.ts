import { writeFile } from 'node:fs/promises'
import { admin, createTempUser, deleteTempUser, must } from '../helpers'
import { addBook, authorize, expect, login, note, synced, test } from './fixtures'

test('斷線時記的筆記，關掉分頁再開也會自動補送', async ({ page, user, context }) => {
  await login(page, user)
  const id = await addBook(page, '離線測試')
  await expect(page.getByLabel('筆記內容')).toBeVisible() // 頁面讀完之後才斷線
  await synced(page)

  // 只切斷資料庫，模擬手機收不到訊號但頁面還開著
  await context.route('**/rest/v1/**', (r) => r.abort('internetdisconnected'))
  await note(page, '在捷運上記的')
  await page.getByRole('link', { name: '閱讀筆記' }).click()
  await expect(page.locator('[data-capture]').filter({ hasText: '在捷運上記的' })).toBeVisible()
  await page.getByRole('link', { name: '總覽' }).click()
  await expect(page.getByText(/連不上資料庫，\d 筆已存在本機/).first()).toBeVisible()
  await page.getByLabel('筆記內容').fill('打到一半的草稿')
  expect(must(await user.db.from('captures').select('id'))).toEqual([])
  await page.close()

  await context.unroute('**/rest/v1/**')
  const again = await context.newPage()
  await again.goto(`/books/${id}`)
  await expect(again.getByLabel('筆記內容')).toHaveValue('打到一半的草稿')
  await synced(again)
  expect(must(await user.db.from('captures').select('content'))).toEqual([{ content: '在捷運上記的' }])
})

test('兩台裝置同時編輯同一張卡，兩個版本都留得住', async ({ page, user, browser }) => {
  const card = must(await user.db.from('knowledge_cards').insert({ name: '機會成本', content: '原本的說明' }).select().single())
  const phone = await (await browser.newContext()).newPage()
  await Promise.all([login(page, user), login(phone, user)])
  await Promise.all([page.goto(`/knowledge/${card.id}`), phone.goto(`/knowledge/${card.id}`)])
  await Promise.all([page, phone].map((p) => expect(p.getByLabel('知識內容')).toHaveValue('原本的說明')))

  await phone.getByLabel('知識內容').fill('手機改的說明')
  await synced(phone)
  await expect.poll(async () => must(await user.db.from('knowledge_cards').select('content').single()).content).toBe('手機改的說明')
  await page.getByLabel('知識內容').fill('電腦改的說明')
  await expect(page.getByText('這段內容在其他裝置也改過')).toBeVisible()
  await synced(page)
  expect(must(await user.db.from('knowledge_cards').select('content').single()).content).toBe('電腦改的說明')

  // 從歷史換回手機的版本
  await page.getByText('修改歷史', { exact: true }).click()
  await expect(page.getByText('手機改的說明')).toBeVisible()
  await page.getByRole('listitem').filter({ hasText: '手機改的說明' }).getByRole('button', { name: '換回這個版本' }).click()
  await expect(page.getByLabel('知識內容')).toHaveValue('手機改的說明')
})

test('備份檔可以在畫面上完整還原', async ({ page, user }, info) => {
  const book = must(await user.db.from('books').insert({ title: '還原測試', author: '某人' }).select().single())
  must(await user.db.from('captures').insert({ book_id: book.id, content: '備份裡的筆記' }).select())
  const backup = must(await user.db.rpc('export_backup'))
  must(await user.db.from('books').delete().eq('id', book.id).select())
  must(await user.db.from('books').insert({ title: '備份之後的書' }).select())
  const file = info.outputPath('backup.json')
  await writeFile(file, JSON.stringify(backup))
  const wrong = info.outputPath('wrong.json')
  await writeFile(wrong, '{"a":1}')

  await login(page, user)
  await page.goto('/settings')
  await page.getByLabel('選擇備份檔').setInputFiles(wrong)
  await expect(page.getByText('這不是深讀的備份檔')).toBeVisible()
  await page.getByLabel('選擇備份檔').setInputFiles(file)
  await expect(page.getByText('1 本書、1 則筆記')).toBeVisible()
  await page.getByRole('radio', { name: /完整回到備份當時/ }).check()
  const [safety] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '清空並還原' }).click()])
  expect(safety.suggestedFilename()).toContain('深讀備份')
  await page.waitForURL('**/library')
  await expect(page.getByRole('link', { name: /還原測試/ }).first()).toBeVisible()
  await expect(page.getByText('備份之後的書')).toHaveCount(0)
  expect(must(await user.db.from('captures').select('content'))).toEqual([{ content: '備份裡的筆記' }])
})

test('刪除可復原，回收區可還原與永久刪除', async ({ page, user }) => {
  const book = must(await user.db.from('books').insert({ title: '要刪的書', author: '某人' }).select().single())
  const cap = must(await user.db.from('captures').insert({ book_id: book.id, content: '書裡的筆記', chapter: '第一章' }).select().single())
  const card = must(await user.db.from('knowledge_cards').insert({ name: '留下的卡', content: '內容' }).select().single())
  must(await user.db.from('card_sources').insert({ card_id: card.id, book_id: book.id, capture_id: cap.id }).select())
  await login(page, user)
  await page.goto(`/books/${book.id}`)
  const remove = async () => {
    await page.getByRole('button', { name: '書籍操作' }).click()
    await page.getByRole('menuitem', { name: '刪除這本書' }).click()
    await page.waitForURL('**/library')
  }
  await remove()
  await page.getByRole('button', { name: '復原' }).click()
  await page.getByRole('link', { name: '要刪的書' }).first().click()
  await remove()
  await page.goto('/inbox')
  await expect(page.getByText('都整理完了')).toBeVisible() // 書在回收區時，筆記不出現在收件匣

  await page.goto('/settings/trash')
  await page.getByRole('button', { name: '永久刪除' }).click()
  await page.getByText('無法復原，確定？').getByRole('button', { name: '永久刪除' }).click()
  await expect(page.getByText('回收區是空的')).toBeVisible()
  await page.goto(`/knowledge/${card.id}`)
  await expect(page.getByText('《要刪的書》某人 · 第一章')).toBeVisible()
})

test('授權失效時自動恢復，已輸入的內容照常存進資料庫', async ({ page, user: current }) => {
  const stale = await createTempUser()
  await login(page, stale)
  await synced(page)
  // 由測試扮演 /open，發給另一個臨時帳號的授權
  let opened = 0
  await page.route('**/open', async (r) => { opened++; await authorize(page, current); await r.fulfill({ status: 200, body: '' }) })
  await page.waitForTimeout(1500) // 等開啟時的檢查結束，確定接下來是由寫入觸發恢復
  expect(opened).toBe(0)
  await admin.auth.admin.deleteUser(stale.id)

  await page.getByLabel('書名').fill('授權失效時新增的書')
  await page.getByLabel('書名').press('Enter')
  await page.waitForURL('**/books/*')
  await synced(page)
  expect(opened).toBe(1)
  expect(must(await current.db.from('books').select('title'))).toEqual([{ title: '授權失效時新增的書' }])

  // 帶著失效的授權直接打開：不可以顯示成空的書庫
  const gone = await createTempUser()
  await authorize(page, gone)
  await deleteTempUser(gone)
  await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase('deep-reading') })
  await page.goto('/library')
  await expect(page.getByRole('link', { name: '授權失效時新增的書' }).first()).toBeVisible()
  expect(opened).toBe(2)
})
