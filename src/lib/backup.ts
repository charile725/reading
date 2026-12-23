'use client'
import { strToU8, zipSync } from 'fflate'
import { engine } from './engine'
import { toMarkdown } from './export-md'
import { supabase } from './supabase'
import type { Backup } from './types'

async function fetchBackup(): Promise<Backup> {
  if (!(await engine.flush())) throw new Error('還有內容尚未同步到資料庫，請確認連線後再試，否則備份會不完整')
  const { data, error } = await supabase.rpc('export_backup')
  if (error) throw new Error(`無法匯出：${error.message}`)
  return data as Backup
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const stamp = () => {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

export async function downloadBackup() {
  const backup = await fetchBackup()
  download(new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' }), `深讀備份-${stamp()}.json`)
  localStorage.setItem('dr:last-backup', new Date().toISOString())
}

export async function downloadMarkdown() {
  const files = toMarkdown(await fetchBackup())
  if (!Object.keys(files).length) throw new Error('目前沒有可以匯出的內容')
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])))
  download(new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `深讀Markdown-${stamp()}.zip`)
}

export async function readBackup(file: File): Promise<Backup> {
  let data: unknown
  try { data = JSON.parse(await file.text()) } catch { throw new Error('讀不懂這個檔案，請選擇深讀下載的 .json 備份檔') }
  const b = data as Backup
  if (b?.format !== 'deep-reading-backup' || !b.tables) throw new Error('這不是深讀的備份檔')
  return b
}

export function summarize(b: Backup) {
  const t = b.tables
  return `${t.books.length} 本書、${t.captures.length} 則筆記、${t.knowledge_cards.length} 張知識卡、${t.reflections.length} 份章節回憶`
}

export async function restoreBackup(backup: Backup, mode: 'merge' | 'replace') {
  if (!(await engine.flush())) throw new Error('還有內容尚未同步，請連線後再還原')
  const { error } = await supabase.rpc('restore_backup', { payload: backup, mode })
  if (error) throw new Error(`還原失敗，資料沒有變動：${error.message}`)
}
