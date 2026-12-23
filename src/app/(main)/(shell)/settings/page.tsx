'use client'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { clearLocalCache } from '@/components/providers'
import { Button, Chip, inputClass, Kbd, PageTitle, Section } from '@/components/ui'
import { addCategory } from '@/lib/actions'
import { downloadBackup, downloadMarkdown, readBackup, restoreBackup, summarize } from '@/lib/backup'
import { useCategories } from '@/lib/data'
import { engine } from '@/lib/engine'
import { supabase } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import type { Backup, Category } from '@/lib/types'

export default function SettingsPage() {
  return (
    <>
      <PageTitle>設定</PageTitle>
      <Export />
      <Restore />
      <Categories />
      <Appearance />
      <Section title="回收區"><Link href="/settings/trash" className="text-sm text-pen underline underline-offset-4">查看已刪除的書籍、筆記與知識卡</Link></Section>
      <Section title="鍵盤快捷鍵">
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5 text-sm">
          <dt><Kbd>N</Kbd></dt><dd>記筆記（輸入文字時用 <Kbd>Alt</Kbd> <Kbd>N</Kbd>）</dd>
          <dt><Kbd>Ctrl</Kbd> <Kbd>K</Kbd></dt><dd>搜尋</dd>
          <dt><Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd></dt><dd>儲存筆記或知識卡</dd>
          <dt><Kbd>J</Kbd> <Kbd>K</Kbd></dt><dd>在待整理中移動</dd>
          <dt><Kbd>Enter</Kbd> <Kbd>S</Kbd> <Kbd>X</Kbd> <Kbd>E</Kbd></dt><dd>做成知識卡、保留、封存、編輯</dd>
        </dl>
      </Section>
      <Section title="功能進度">
        <dl className="grid grid-cols-[8rem_1fr] gap-y-1.5 text-sm">
          <dt>可以使用</dt><dd>書籍、快速筆記、待整理、閉卷回憶、知識卡、全書整合、搜尋、備份與匯出</dd>
          <dt className="text-mute">第二階段</dt><dd className="text-mute">AI 閱讀導師、論點分析、測驗與間隔複習、知識之間的關聯、認知更新理由、書籍評價</dd>
          <dt className="text-mute">第三階段</dt><dd className="text-mute">商業問題、經營決策、假設驗證、語意搜尋、知識庫問答、學派比較</dd>
        </dl>
      </Section>
    </>
  )
}

/** 執行一段工作並管理按鈕狀態與錯誤訊息 */
function useTask() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return { busy, error, run }
}
const Problem = ({ text }: { text: string }) => (text ? <p role="alert" className="mt-2 text-sm text-cinnabar">{text}</p> : null)

function Export() {
  const { busy, error, run } = useTask()
  const [last, setLast] = useState<string | null>(null)
  useEffect(() => setLast(localStorage.getItem('dr:last-backup')), [])
  return (
    <Section title="備份與匯出">
      <p className="mb-3 text-sm text-mute">完整備份包含來源、關聯與修改歷史，可以還原。Markdown 給人閱讀，也能放進 Obsidian。</p>
      <div className="flex flex-wrap gap-2">
        <Button kind="solid" disabled={busy} onClick={() => run(async () => { await downloadBackup(); setLast(new Date().toISOString()) })}>下載完整備份</Button>
        <Button disabled={busy} onClick={() => run(downloadMarkdown)}>匯出 Markdown</Button>
      </div>
      <p className="mt-2 text-xs text-mute">{last ? `這台裝置上次備份：${new Date(last).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })}` : '這台裝置還沒有下載過備份'}</p>
      <Problem text={error} />
    </Section>
  )
}

function Restore() {
  const client = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const { busy, error, run } = useTask()
  const [backup, setBackup] = useState<Backup | null>(null)
  const [mode, setMode] = useState<'merge' | 'replace'>('merge')

  const start = () => run(async () => {
    if (mode === 'replace') await downloadBackup() // 清空之前先留一份現況
    await restoreBackup(backup!, mode)
    await clearLocalCache(client)
    window.location.href = '/library'
  })
  return (
    <Section title="從備份還原">
      <input
        ref={input} type="file" accept=".json,application/json" aria-label="選擇備份檔" className="block text-sm file:mr-3 file:min-h-9 file:cursor-pointer file:rounded-md file:border file:border-line file:bg-field file:px-3 file:text-sm"
        onChange={(e) => { const f = e.target.files?.[0]; setBackup(null); if (f) void run(async () => setBackup(await readBackup(f))) }}
      />
      {backup && (
        <div className="rise mt-3 space-y-3 rounded-lg border bg-side p-4 text-sm">
          <p>{new Date(backup.exported_at).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })} 的備份：{summarize(backup)}</p>
          <label className="flex gap-2"><input type="radio" name="mode" checked={mode === 'merge'} onChange={() => setMode('merge')} className="accent-pen-solid" /><span>補回缺少的資料<span className="block text-mute">現有內容完全不動，只加回目前沒有的。</span></span></label>
          <label className="flex gap-2"><input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} className="accent-pen-solid" /><span>完整回到備份當時<span className="block text-mute">備份之後新增或修改的內容會消失。開始前會先自動下載一份現況備份。</span></span></label>
          <div className="flex justify-end gap-1">
            <Button kind="text" disabled={busy} onClick={() => { setBackup(null); if (input.current) input.current.value = '' }}>取消</Button>
            <Button kind={mode === 'replace' ? 'danger' : 'solid'} disabled={busy} onClick={start}>{busy ? '還原中…' : mode === 'replace' ? '清空並還原' : '補回資料'}</Button>
          </div>
        </div>
      )}
      <Problem text={error} />
    </Section>
  )
}

function Categories() {
  const client = useQueryClient()
  const { rows } = useCategories()
  const [name, setName] = useState('')
  const { error, run } = useTask()
  const taken = rows.some((c) => c.name === name.trim())
  const rename = (c: Category, value: string) => {
    const next = value.trim()
    if (!next || next === c.name) return false
    if (rows.some((x) => x.id !== c.id && x.name === next)) { toast(`已經有「${next}」這個分類`); return false }
    engine.patch('categories', c, { name: next })
    return true
  }
  const remove = (c: Category) => run(async () => {
    if (!(await engine.flush())) throw new Error('還有內容尚未同步，連線後再刪除分類')
    const { error } = await supabase.from('categories').delete().eq('id', c.id)
    if (error) throw new Error(error.message)
    engine.forget('categories', c.id)
    engine.forgetAll('books'); engine.forgetAll('knowledge_cards') // 資料庫已把它們改為未分類
    await client.invalidateQueries()
    toast(`已刪除分類「${c.name}」，原本的書與知識卡改為未分類`)
  })
  return (
    <Section title="知識分類">
      <ul>
        {rows.map((c) => (
          <li key={c.id} className="flex items-center gap-2">
            <input key={c.name} defaultValue={c.name} aria-label={`分類名稱：${c.name}`} onBlur={(e) => { if (!rename(c, e.target.value)) e.target.value = c.name }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
              className="min-w-0 flex-1 border-b border-transparent bg-transparent py-1.5 text-sm outline-none hover:border-line focus:border-pen" />
            <Button kind="text" onClick={() => remove(c)}>刪除</Button>
          </li>
        ))}
      </ul>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim() && !taken) { addCategory(name); setName('') } }}>
        <input aria-label="新增分類" placeholder="新增分類" value={name} onChange={(e) => setName(e.target.value)} className={`${inputClass} max-w-64 text-sm`} />
        <Button type="submit" disabled={!name.trim() || taken}>新增</Button>
      </form>
      <Problem text={error} />
    </Section>
  )
}

function Appearance() {
  const [theme, setTheme] = useState('')
  useEffect(() => setTheme(localStorage.getItem('dr:theme') ?? ''), [])
  const choose = (t: string) => {
    setTheme(t)
    if (t) { localStorage.setItem('dr:theme', t); document.documentElement.dataset.theme = t }
    else { localStorage.removeItem('dr:theme'); delete document.documentElement.dataset.theme }
  }
  return (
    <Section title="外觀">
      <div className="flex gap-1">{[['', '跟隨系統'], ['light', '淺色'], ['dark', '深色']].map(([k, label]) => <Chip key={k} active={theme === k} onClick={() => choose(k!)}>{label}</Chip>)}</div>
    </Section>
  )
}
