'use client'
import { useEffect, useMemo, useState } from 'react'
import { CaptureList } from '@/components/capture-list'
import type { Panel } from '@/components/capture-item'
import { Empty, isTyping, Kbd, PageTitle, Select } from '@/components/ui'
import { setCaptureStatus } from '@/lib/actions'
import { useInbox } from '@/lib/data'

export default function InboxPage() {
  const { inbox, all, books, loading } = useInbox()
  const [bookId, setBookId] = useState('')
  const [open, setOpen] = useState<{ id: string; panel: Panel } | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const shown = useMemo(() => inbox.filter((c) => !bookId || c.book_id === bookId), [inbox, bookId])
  const withNotes = useMemo(() => [...new Set(inbox.map((c) => c.book_id))].map((id) => books.get(id)!).filter(Boolean), [inbox, books])

  // 鍵盤整理：J/K 移動，Enter 做成知識卡，S 保留，X 封存，E 編輯
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || document.querySelector('[role=dialog],[role=menu]')) return
      const key = e.key.toLowerCase()
      const at = shown.findIndex((c) => c.id === cursor)
      const move = (i: number) => {
        const next = shown[Math.max(0, Math.min(i, shown.length - 1))]
        if (!next) return
        setCursor(next.id)
        document.getElementById(`note-${next.id}`)?.scrollIntoView({ block: 'nearest' })
      }
      if (key === 'j' || key === 'arrowdown') { e.preventDefault(); move(at + 1); return }
      if (key === 'k' || key === 'arrowup') { e.preventDefault(); move(at < 0 ? 0 : at - 1); return }
      const current = shown[at]
      if (!current) return
      if (key === 'enter' && !(e.target instanceof HTMLElement && e.target.closest('button,a,summary'))) { e.preventDefault(); setOpen({ id: current.id, panel: 'card' }) }
      if (key === 'e') { e.preventDefault(); setOpen({ id: current.id, panel: 'edit' }) }
      if (key === 's' || key === 'x') {
        setCursor((shown[at + 1] ?? shown[at - 1])?.id ?? null)
        setCaptureStatus(current, key === 's' ? 'kept' : 'archived')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [shown, cursor])

  return (
    <>
      <PageTitle aside={withNotes.length > 1 && (
        <Select aria-label="依書籍篩選" value={bookId} onChange={(e) => setBookId(e.target.value)} className="voice-book max-w-56">
          <option value="">所有書籍</option>
          {withNotes.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
        </Select>
      )}>
        待整理{inbox.length > 0 && <span className="ml-2 text-base font-normal text-mute tabular-nums">{inbox.length}</span>}
      </PageTitle>
      {shown.length > 0 && (
        <p className="mb-2 hidden flex-wrap items-center gap-x-4 gap-y-1 text-xs text-mute md:flex">
          <span><Kbd>J</Kbd> <Kbd>K</Kbd> 移動</span><span><Kbd>Enter</Kbd> 做成知識卡</span><span><Kbd>S</Kbd> 保留</span><span><Kbd>X</Kbd> 封存</span><span><Kbd>E</Kbd> 編輯</span>
        </p>
      )}
      {shown.length
        ? <CaptureList captures={shown} all={all} books={books} showBook highlight={cursor} open={open} onOpen={(o) => { setOpen(o); if (o) setCursor(o.id) }} />
        : <Empty>{loading ? '讀取中…' : inbox.length ? '這本書沒有待整理的筆記。' : '都整理完了。新的閱讀筆記會先出現在這裡。'}</Empty>}
    </>
  )
}
