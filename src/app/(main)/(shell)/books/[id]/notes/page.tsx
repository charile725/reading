'use client'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { CaptureList } from '@/components/capture-list'
import { PreReading } from '@/components/pre-reading'
import { Chip, Empty } from '@/components/ui'
import { useBook, useBookCaptures } from '@/lib/data'
import { CAPTURE_TYPE, CAPTURE_TYPES } from '@/lib/schema'
import type { Capture, CaptureStatus, CaptureType } from '@/lib/types'

const STATUS: [CaptureStatus | 'all', string][] = [['all', '全部'], ['inbox', '待整理'], ['kept', '已整理'], ['archived', '已封存']]
const NO_CHAPTER = ''
const PAGE_SIZE = 10
const chapterOf = (c: Capture) => c.chapter.trim()

export default function NotesPage() {
  const { id } = useParams<{ id: string }>()
  const wanted = useSearchParams().get('note')
  const { book } = useBook(id)
  const { rows, loading } = useBookCaptures(id)
  const [status, setStatus] = useState<CaptureStatus | 'all'>('all')
  const [type, setType] = useState<CaptureType | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const books = useMemo(() => new Map(book ? [[book.id, book]] : []), [book])

  // 從搜尋結果進來：合併過的筆記定位到主筆記，封存的也要顯示出來。翻頁與捲動由清單處理
  const found = rows.find((c) => c.id === wanted)
  const focusId = found?.merged_into_id ?? found?.id ?? null
  useEffect(() => {
    if (!focusId) return
    setStatus('all'); setType(null); setPicked(null)
  }, [focusId])

  // 依第一次記下的先後排列，大致就是閱讀順序；沒填章節的放最後
  const chapters = useMemo(() => {
    const names = [...new Set(rows.filter((c) => !c.merged_into_id).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(chapterOf))]
    return names.some(Boolean) ? [...names.filter(Boolean), ...names.filter((n) => !n)] : []
  }, [rows])

  if (!book) return null
  // 選到的章節如果改名或清空了，就當作沒有選
  const chapter = picked !== null && chapters.includes(picked) ? picked : null
  const shown = rows.filter((c) => !c.merged_into_id
    && (chapter === null || chapterOf(c) === chapter)
    && (status === 'all' ? c.status !== 'archived' || c.id === focusId : c.status === status)
    && (!type || c.type === type))

  // 換了篩選條件就回到第一頁
  const filter = (change: () => void) => () => { change(); setPage(0) }

  return (
    <>
      <PreReading book={book} loading={loading} started={rows.length > 0} />
      <div className="mb-1 space-y-1 border-b pb-3">
        <FilterRow label="狀態">
          {STATUS.map(([k, label]) => <Chip key={k} active={status === k} onClick={filter(() => setStatus(k))}>{label}</Chip>)}
        </FilterRow>
        {chapters.length > 0 && (
          <FilterRow label="章節">
            <Chip active={chapter === null} onClick={filter(() => setPicked(null))}>全部</Chip>
            {chapters.map((name) => (
              <Chip key={name} active={chapter === name} onClick={filter(() => setPicked(chapter === name ? null : name))} className="max-w-full truncate">{name === NO_CHAPTER ? '未填章節' : name}</Chip>
            ))}
          </FilterRow>
        )}
        <FilterRow label="類型">
          <Chip active={type === null} onClick={filter(() => setType(null))}>全部</Chip>
          {CAPTURE_TYPES.map((t) => <Chip key={t} active={type === t} onClick={filter(() => setType(type === t ? null : t))}>{CAPTURE_TYPE[t].label}</Chip>)}
        </FilterRow>
      </div>
      {shown.length
        ? <CaptureList captures={shown} all={rows} books={books} highlight={focusId} paging={{ page, size: PAGE_SIZE, onPage: setPage }} />
        : <Empty>{loading ? '讀取中…' : rows.length ? '沒有符合篩選的筆記。' : <>還沒有筆記。到<Link href={`/books/${id}`} className="mx-1 text-pen underline underline-offset-4">總覽</Link>就能記下來。</>}</Empty>}
    </>
  )
}

function FilterRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={`依${label}篩選`} className="flex items-start gap-2">
      <span aria-hidden className="w-8 shrink-0 text-xs leading-9 text-mute">{label}</span>
      <div className="flex max-h-40 min-w-0 flex-1 flex-wrap gap-1 overflow-y-auto">{children}</div>
    </div>
  )
}
