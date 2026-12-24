'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { mergeCaptures } from '@/lib/actions'
import { useCaptureCards } from '@/lib/data'
import type { Book, Capture } from '@/lib/types'
import { CaptureItem, type Panel } from './capture-item'
import { Button, cx } from './ui'

/** 筆記清單，含合併模式。收件匣、書籍筆記、章節對照共用。 */
export function CaptureList({ captures, all, books, showBook, highlight, open, onOpen, mergeable = true, paging }: {
  captures: Capture[]
  /** 含已合併筆記的完整清單，用來顯示從屬關係 */
  all: Capture[]
  books: Map<string, Book>
  showBook?: boolean
  highlight?: string | null
  open?: { id: string; panel: Panel } | null
  onOpen?: (o: { id: string; panel: Panel } | null) => void
  mergeable?: boolean
  /** 分頁顯示。筆記已經在本機，翻頁不會再向資料庫讀取 */
  paging?: { page: number; size: number; onPage: (page: number) => void }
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

  const top = useRef<HTMLUListElement>(null)
  const pages = paging ? Math.max(1, Math.ceil(captures.length / paging.size)) : 1
  const page = paging ? Math.min(paging.page, pages - 1) : 0
  const shown = paging ? captures.slice(page * paging.size, (page + 1) * paging.size) : captures
  const turn = (to: number) => { paging?.onPage(to); top.current?.scrollIntoView({ block: 'start' }) }

  // 從搜尋結果進來：先翻到那一則所在的頁，再捲過去。只做一次，之後翻頁由使用者決定
  const arrived = useRef<string | null>(null)
  const at = highlight ? captures.findIndex((c) => c.id === highlight) : -1
  const home = paging && at >= 0 ? Math.floor(at / paging.size) : 0
  const onPage = paging?.onPage
  useEffect(() => {
    if (!onPage || !highlight || at < 0 || arrived.current === highlight) return
    if (home !== page) { onPage(home); return }
    arrived.current = highlight
    requestAnimationFrame(() => document.getElementById(`note-${highlight}`)?.scrollIntoView({ block: 'center' }))
  }, [highlight, at, home, page, onPage])

  return (
    <>
      <ul ref={top} className="divide-y">
        {shown.map((c) => {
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
      {pages > 1 && (
        <nav aria-label="筆記分頁" className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button disabled={page === 0} onClick={() => turn(page - 1)}>上一頁</Button>
          <span className="text-mute">第 {page + 1}／{pages} 頁，共 {captures.length} 則</span>
          <Button disabled={page === pages - 1} onClick={() => turn(page + 1)}>下一頁</Button>
        </nav>
      )}
      {target && (
        <div role="region" aria-label="合併筆記" className="rise sticky bottom-18 z-30 mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-field px-4 py-3 text-sm shadow-lg md:bottom-5">
          <span className="min-w-0">勾選同一本書裡重複的筆記，併入「{target.content.slice(0, 16)}{target.content.length > 16 && '…'}」。{pages > 1 && '可以翻頁勾選，'}原文都會保留。</span>
          <span className="ml-auto flex gap-1">
            <Button kind="text" onClick={stop}>取消</Button>
            <Button kind="solid" disabled={!picked.size} onClick={() => { mergeCaptures(target, all.filter((c) => picked.has(c.id)), all); stop() }}>併入 {picked.size} 則</Button>
          </span>
        </div>
      )}
    </>
  )
}
