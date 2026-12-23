'use client'
import { Dialog } from 'radix-ui'
import { useRouter } from 'next/navigation'
import { Fragment, useEffect, useState } from 'react'
import { useBooks, useCategories, useSearch, type SearchHit, type SearchKind } from '@/lib/data'
import { BOOK_STATUS, CAPTURE_TYPE, CARD_TYPE } from '@/lib/schema'
import type { BookStatus, CaptureType, CardType } from '@/lib/types'
import { overlayClass } from './shell'
import { Chip, cx, Empty, Select } from './ui'

const KINDS: Record<SearchKind, string> = { card: '知識卡', capture: '筆記', reflection: '章節理解', synthesis: '全書整合', book: '書籍' }

function hrefOf(h: SearchHit) {
  switch (h.kind) {
    case 'book': return `/books/${h.id}`
    case 'card': return `/knowledge/${h.id}`
    case 'synthesis': return `/books/${h.id}/synthesis`
    case 'reflection': return `/books/${h.book_id}/chapters/${h.id}`
    case 'capture': return `/books/${h.book_id}/notes?note=${h.id}`
  }
}
function subtypeOf(h: SearchHit) {
  if (!h.subtype) return null
  if (h.kind === 'book') return BOOK_STATUS[h.subtype as BookStatus]
  if (h.kind === 'card') return CARD_TYPE[h.subtype as CardType]
  return CAPTURE_TYPE[h.subtype as CaptureType]?.label
}

function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return text
  const pattern = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return text.split(pattern).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>))
}

export function SearchDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<SearchKind | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const { rows: categories } = useCategories()
  const { rows: books } = useBooks()
  const titles = new Map(books.map((b) => [b.id, b.title]))

  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(t) }, [text])
  useEffect(() => { setActive(0) }, [q, kind, category])
  const { data, isFetching, error } = useSearch(q, kind, category)
  const hits = q ? data ?? [] : []
  const terms = q.split(/\s+/).filter(Boolean)
  const go = (h?: SearchHit) => { if (h) { onClose(); router.push(hrefOf(h)) } }

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content aria-describedby={undefined} className="rise fixed inset-0 z-50 mx-auto flex w-full max-w-2xl flex-col bg-bg shadow-xl sm:inset-x-0 sm:top-[10vh] sm:bottom-auto sm:max-h-[76vh] sm:rounded-xl sm:border">
          <Dialog.Title className="sr-only">搜尋</Dialog.Title>
          <div className="flex items-center border-b pr-3">
            <input
              autoFocus type="search" role="combobox" aria-expanded={hits.length > 0} aria-controls="search-results"
              aria-activedescendant={hits[active] ? `hit-${active}` : undefined}
              aria-label="搜尋書籍、筆記與知識" placeholder="搜尋書籍、筆記與知識，空格分隔多個關鍵字"
              value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, hits.length - 1)) }
                if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
                if (e.key === 'Enter') { e.preventDefault(); go(hits[active]) }
              }}
              className="min-h-13 min-w-0 flex-1 bg-transparent px-5 text-base outline-none"
            />
            <Dialog.Close className="px-2 text-sm text-mute hover:text-pen">關閉</Dialog.Close>
          </div>
          <div className="flex flex-wrap items-center gap-1 border-b px-3 py-2">
            <Chip active={!kind} onClick={() => setKind(null)}>全部</Chip>
            {(Object.keys(KINDS) as SearchKind[]).map((k) => <Chip key={k} active={kind === k} onClick={() => setKind(kind === k ? null : k)}>{KINDS[k]}</Chip>)}
            <Select aria-label="依分類篩選" value={category ?? ''} onChange={(e) => setCategory(e.target.value || null)} className="ml-auto max-w-40 text-[13px]">
              <option value="">所有分類</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div id="search-results" role="listbox" aria-label="搜尋結果" aria-busy={isFetching} className="overflow-y-auto p-2">
            {error && <div className="px-3"><Empty>搜尋需要連線，目前連不上資料庫。</Empty></div>}
            {!error && q && !hits.length && <div className="px-3"><Empty>{isFetching ? '搜尋中…' : `找不到「${q}」。試試較短的關鍵字，或清除篩選。`}</Empty></div>}
            {hits.map((h, i) => (
              <div
                key={`${h.kind}-${h.id}`} id={`hit-${i}`} role="option" aria-selected={i === active}
                ref={i === active ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                onMouseMove={() => setActive(i)} onClick={() => go(h)}
                className={cx('cursor-pointer rounded-md px-3 py-2', i === active && 'bg-wash')}
              >
                <div className="flex items-baseline gap-2">
                  <span className={cx('min-w-0 truncate text-[15px] font-medium', h.kind !== 'card' && 'voice-book')}>
                    <Highlight terms={terms} text={h.kind === 'capture' || h.kind === 'reflection' ? titles.get(h.book_id ?? '') ?? '' : h.title} />
                  </span>
                  <span className="ml-auto text-xs whitespace-nowrap text-mute">{[KINDS[h.kind], subtypeOf(h)].filter(Boolean).join(' · ')}</span>
                </div>
                {(h.kind === 'capture' || h.kind === 'reflection') && h.title && <div className="text-xs text-mute">{h.title}</div>}
                {h.snippet && <p className="line-clamp-2 text-[13px] leading-relaxed text-mute"><Highlight terms={terms} text={h.snippet} /></p>}
              </div>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
