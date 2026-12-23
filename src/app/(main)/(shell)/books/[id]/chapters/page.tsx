'use client'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Button, Empty, inputClass, shortDate } from '@/components/ui'
import { addReflection } from '@/lib/actions'
import { useBook, useBookCaptures, useReflections } from '@/lib/data'

export default function ChaptersPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { book } = useBook(id)
  const { rows, loading } = useReflections(id)
  const { rows: captures } = useBookCaptures(id)
  const [chapter, setChapter] = useState('')
  const known = useMemo(() => [...new Set(captures.map((c) => c.chapter).filter(Boolean))], [captures])
  if (!book) return null

  return (
    <>
      <p className="mb-3 text-sm text-mute">讀完一章或一個完整段落，先闔上書回想，再對照筆記。</p>
      <form className="mb-7 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (chapter.trim()) router.push(`/books/${id}/recall/${addReflection(book, chapter).id}`) }}>
        <input aria-label="章節名稱" placeholder="章節或段落，例如：第一章" list="recall-chapters" value={chapter} onChange={(e) => setChapter(e.target.value)} className={inputClass} />
        <datalist id="recall-chapters">{known.map((c) => <option key={c} value={c} />)}</datalist>
        <Button kind="solid" type="submit" disabled={!chapter.trim()} className="shrink-0">開始閉卷回憶</Button>
      </form>
      {!rows.length && <Empty>{loading ? '讀取中…' : '還沒有章節回憶。'}</Empty>}
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id}>
            <Link prefetch href={r.submitted_at ? `/books/${id}/chapters/${r.id}` : `/books/${id}/recall/${r.id}`} className="group block py-3">
              <span className="flex items-baseline justify-between gap-3">
                <span className="voice-book font-semibold group-hover:text-pen">{r.chapter}</span>
                <span className="text-xs whitespace-nowrap text-mute">{r.submitted_at ? shortDate(r.submitted_at) : <span className="text-pen">繼續作答</span>}</span>
              </span>
              {r.submitted_at && <span className="line-clamp-1 text-sm text-mute">{r.recall_problem}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </>
  )
}
