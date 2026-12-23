'use client'
import { useState } from 'react'
import { engine } from '@/lib/engine'
import type { TableName, Tables } from '@/lib/types'
import { cx } from './ui'

/**
 * 會自動儲存的文字欄位。每次輸入立即寫進本機，停筆後送到資料庫。
 * 游標停在欄位內時以本機文字為準，背景更新不會動到正在打的字。
 */
export function AutoText<K extends TableName>({ table, row, field, label, placeholder, single, required, bare, rows = 2, className, autoFocus }: {
  table: K
  row: Tables[K]
  /** 欄位名稱，jsonb 內用點號，例如 depth.mechanism */
  field: string
  label: string
  placeholder?: string
  single?: boolean
  /** 不可為空：清空時不儲存，離開欄位後恢復原值 */
  required?: boolean
  /** 不畫外框，看起來像直接寫在頁面上 */
  bare?: boolean
  rows?: number
  className?: string
  autoFocus?: boolean
}) {
  const [local, setLocal] = useState<string | null>(null)
  const [column, inner] = field.split('.') as [string, string?]
  const cell = (row as Record<string, unknown>)[column]
  const saved = String((inner ? (cell as Record<string, string> | undefined)?.[inner] : cell) ?? '')

  const shared = {
    'aria-label': label,
    placeholder,
    autoFocus,
    value: local ?? saved,
    onBlur: () => setLocal(null),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const value = e.target.value
      setLocal(value)
      if (required && !value.trim()) return
      engine.patch(table, row, { [field]: value }, 800)
    },
    className: cx(
      'block w-full outline-none transition-colors',
      bare
        ? 'rounded-sm border-b border-transparent bg-transparent hover:border-line focus:border-pen'
        : 'rounded-lg border border-line bg-field px-4 py-3 leading-loose focus:border-pen focus:ring-2 focus:ring-pen/10',
      className,
    ),
  }
  return single
    ? <input type="text" {...shared} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
    // 高度隨內容增長，rows 是最小高度
    : <textarea rows={rows} style={{ minHeight: `calc(${rows}lh + ${bare ? '0rem' : '1.125rem'})` }} {...shared} />
}
