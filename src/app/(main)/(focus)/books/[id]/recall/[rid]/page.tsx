'use client'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { AutoText } from '@/components/auto-text'
import { SyncStatus } from '@/components/shell'
import { Button, Empty } from '@/components/ui'
import { useBook, useReflections } from '@/lib/data'
import { engine } from '@/lib/engine'
import { RECALL } from '@/lib/schema'

/** 閉卷回憶：這個畫面刻意沒有導覽、搜尋與筆記。 */
export default function RecallPage() {
  const { id, rid } = useParams<{ id: string; rid: string }>()
  const router = useRouter()
  const { book } = useBook(id)
  const { rows, settling } = useReflections(id)
  const r = rows.find((x) => x.id === rid)
  const done = Boolean(r?.submitted_at)
  useEffect(() => { if (done) router.replace(`/books/${id}/chapters/${rid}`) }, [done, id, rid, router])

  const answered = r ? RECALL.filter((q) => r[q.key].trim()).length : 0
  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 py-8 md:py-14">
      <div className="mb-8 flex items-center justify-between text-sm text-mute">
        <Link href={`/books/${id}/chapters`} className="hover:text-pen">離開，草稿會保留</Link>
        <SyncStatus />
      </div>
      {!r || !book ? <Empty>{settling ? '讀取中…' : '找不到這份章節回憶。'}</Empty> : !done && (
        <>
          <p className="voice-book text-sm text-mute">《{book.title}》</p>
          <h1 className="voice-book mb-2 text-2xl font-semibold">{r.chapter}</h1>
          <p className="mb-9 text-sm text-mute">闔上書，用自己的話回答。送出後才會出現筆記，作答也會鎖定。</p>
          <div className="space-y-8">
            {RECALL.map((q, i) => (
              <div key={q.key}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3">
                  <h2 className="font-semibold">{q.label}</h2>
                  {!r[q.key].trim() && <Button kind="text" onClick={() => engine.patch('reflections', r, { [q.key]: '（想不起來）' })}>想不起來</Button>}
                </div>
                <AutoText table="reflections" row={r} field={q.key} label={q.label} rows={4} autoFocus={i === 0} className="voice-mine text-base" />
              </div>
            ))}
          </div>
          <div className="mt-9 flex flex-wrap items-center justify-end gap-4">
            {answered < RECALL.length && <span className="text-sm text-mute">還有 {RECALL.length - answered} 題。想不起來也是有用的紀錄。</span>}
            <Button kind="solid" disabled={answered < RECALL.length} onClick={() => engine.patch('reflections', r, { submitted_at: new Date().toISOString() })}>完成回憶，對照筆記</Button>
          </div>
        </>
      )}
    </main>
  )
}
