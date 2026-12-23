'use client'
import { useMemo, useState } from 'react'
import { mergeCaptures } from '@/lib/actions'
import { useCaptureCards } from '@/lib/data'
import type { Book, Capture } from '@/lib/types'
import { CaptureItem, type Panel } from './capture-item'
import { Button, cx } from './ui'

/** 筆記清單，含合併模式。收件匣、書籍筆記、章節對照共用。 */
export function CaptureList({ captures, all, books, showBook, highlight, open, onOpen, mergeable = true }: {
  captures: Capture[]
  /** 含已合併筆記的完整清單，用來顯示從屬關係 */
  all: Capture[]
  books: Map<string, Book>
  showBook?: boolean
  highlight?: string | null
  open?: { id: string; panel: Panel } | null
  onOpen?: (o: { id: string; panel: Panel } | null) => void
  mergeable?: boolean
}) {
  const cards = useCaptureCards()
  const [ownOpen, setOwnOpen] = useState<{ id: string; panel: Panel } | null>(null)
  const current = open === undefined ? ownOpen : open
  const setCurrent = onOpen ?? setOwnOpen
  const [target, setTarget] = useState<Capture | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const merged = useMemo(() => {
    const m = new Map<string, Capture[]>()
    for (const c of all) if (c.merged_into_id) m.set(c.merged_into_id, [...(m.get(c.merged_into_id) ?? []), c])
    return m
  }, [all])
  const stop = () => { setTarget(null); setPicked(new Set()) }

  return (
    <>
      <ul className="divide-y">
        {captures.map((c) => {
          const book = books.get(c.book_id)
          if (!book) return null
          const choosable = target && target.id !== c.id && target.book_id === c.book_id
          return (
            <li key={c.id} className={cx('flex items-start gap-2', target && !choosable && target.id !== c.id && 'opacity-40')}>
              {choosable && (
                <input
                  type="checkbox" aria-label={`併入：${c.content.slice(0, 30)}`} className="mt-6 size-4 accent-pen-solid" checked={picked.has(c.id)}
                  onChange={(e) => { const next = new Set(picked); if (e.target.checked) next.add(c.id); else next.delete(c.id); setPicked(next) }}
                />
              )}
              <div className="min-w-0 flex-1">
                <CaptureItem
                  capture={c} book={book} showBook={showBook} cards={cards.get(c.id) ?? []} merged={merged.get(c.id) ?? []}
                  highlighted={highlight === c.id || target?.id === c.id}
                  panel={current?.id === c.id ? current.panel : null}
                  onPanel={(panel) => setCurrent(panel ? { id: c.id, panel } : null)}
                  onMerge={mergeable ? () => { setCurrent(null); setPicked(new Set()); setTarget(c) } : undefined}
                />
              </div>
            </li>
          )
        })}
      </ul>
      {target && (
        <div role="region" aria-label="合併筆記" className="rise sticky bottom-18 z-30 mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-field px-4 py-3 text-sm shadow-lg md:bottom-5">
          <span>勾選同一本書裡重複的筆記，併入標示的那一則。原文都會保留。</span>
          <span className="ml-auto flex gap-1">
            <Button kind="text" onClick={stop}>取消</Button>
            <Button kind="solid" disabled={!picked.size} onClick={() => { mergeCaptures(target, captures.filter((c) => picked.has(c.id)), all); stop() }}>併入 {picked.size} 則</Button>
          </span>
        </div>
      )}
    </>
  )
}
