'use client'
import { useParams, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { CaptureList } from '@/components/capture-list'
import { Composer } from '@/components/composer'
import { Chip, Empty, Select } from '@/components/ui'
import { useBook, useBookCaptures } from '@/lib/data'
import { CAPTURE_TYPE, CAPTURE_TYPES } from '@/lib/schema'
import type { CaptureStatus, CaptureType } from '@/lib/types'

const FILTERS: [CaptureStatus | 'all', string][] = [['all', '全部'], ['inbox', '待整理'], ['kept', '已整理'], ['archived', '已封存']]

export default function NotesPage() {
  const { id } = useParams<{ id: string }>()
  const wanted = useSearchParams().get('note')
  const { book } = useBook(id)
  const { rows, loading } = useBookCaptures(id)
  const [status, setStatus] = useState<CaptureStatus | 'all'>('all')
  const [type, setType] = useState<CaptureType | ''>('')
  const books = useMemo(() => new Map(book ? [[book.id, book]] : []), [book])

  // 從搜尋結果進來：合併過的筆記定位到主筆記，封存的也要顯示出來
  const found = rows.find((c) => c.id === wanted)
  const focusId = found?.merged_into_id ?? found?.id ?? null
  useEffect(() => {
    if (!focusId) return
    setStatus('all'); setType('')
    requestAnimationFrame(() => document.getElementById(`note-${focusId}`)?.scrollIntoView({ block: 'center' }))
  }, [focusId])

  if (!book) return null
  const shown = rows.filter((c) => !c.merged_into_id
    && (status === 'all' ? c.status !== 'archived' || c.id === focusId : c.status === status)
    && (!type || c.type === type))

  return (
    <>
      <Composer book={book} autoFocus={!wanted} />
      <div className="mt-8 mb-1 flex flex-wrap items-center gap-1 border-b pb-2">
        {FILTERS.map(([k, label]) => <Chip key={k} active={status === k} onClick={() => setStatus(k)}>{label}</Chip>)}
        <Select aria-label="依筆記類型篩選" value={type} onChange={(e) => setType(e.target.value as CaptureType | '')} className="ml-auto text-[13px]">
          <option value="">所有類型</option>
          {CAPTURE_TYPES.map((t) => <option key={t} value={t}>{CAPTURE_TYPE[t].label}</option>)}
        </Select>
      </div>
      {shown.length
        ? <CaptureList captures={shown} all={rows} books={books} highlight={focusId} />
        : <Empty>{loading ? '讀取中…' : rows.length ? '沒有符合篩選的筆記。' : '還沒有筆記。只填內容就能儲存，分類之後再說。'}</Empty>}
    </>
  )
}
