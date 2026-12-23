# 深讀

個人深度閱讀與知識管理。設計理由與範圍見 [docs/設計.md](docs/設計.md)。

## 開始使用

```bash
npm install
npm run db:migrate   # 建立資料表，已套用過會自動略過
npm run build
npm start            # http://localhost:3000
```

打開就能用，沒有登入。

## 線上版

App 部署在 Vercel，手機和其他裝置打開網址就能用。更新線上版本：`npx vercel deploy --prod`。

線上網址不要寫進這個儲存庫，並定期備份。

## 設定

需要 Node.js 22 以上。金鑰放在 `.env.local`，格式見 `.env.example`；這個檔案不進版控。

## 備份

- App 內：設定 → 下載完整備份（JSON，可還原）或匯出 Markdown（給人讀，可放進 Obsidian）。
- 命令列：`npm run backup` 會存到 `backups/`，格式相同，可交給 Windows 工作排程器定期執行。

還原在設定頁操作，分成「補回缺少的資料」與「完整回到備份當時」兩種。

## 開發

```bash
npm run dev
npm run typecheck
npm test             # 單元測試與資料庫測試
npm run build && npm run test:e2e   # 用 Chrome 走完整流程
```

測試會打真實的 Supabase，但使用臨時帳號，跑完即刪，不會碰到你的資料。

| 位置 | 內容 |
|---|---|
| `supabase/migrations/` | 資料表、權限、搜尋、備份還原。改結構請新增檔案，不要改已套用的 |
| `src/lib/sync.ts` | 先存本機、背景同步的寫入佇列 |
| `src/lib/data.ts` | 所有讀取 |
| `src/lib/schema.ts` | 筆記類型、知識卡欄位、全書整合欄位的定義 |
| `src/lib/export-md.ts` | Markdown 匯出 |

## 已知限制

- 沒有網路時，已開啟的頁面可以繼續寫，內容會存在本機並於恢復後補送；但無法在離線狀態下重新開啟 App，搜尋也需要連線。
- 沒有 AI、測驗、間隔複習與決策紀錄，屬於第二、三階段。
