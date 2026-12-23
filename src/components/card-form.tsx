'use client'
import { useMemo, useState } from 'react'
import { addCard, linkSource } from '@/lib/actions'
import { useCards, useCardSources } from '@/lib/data'
import { CARD_TYPE, CARD_TYPES } from '@/lib/schema'
import { toast } from '@/lib/toast'
import type { Book, Capture, Card, CardType } from '@/lib/types'
import { CategorySelect } from './category-select'
import { Button, inputClass, Select } from './ui'

const fromCapture = (c?: Capture): CardType => (c?.type === 'question' ? 'question' : c?.type === 'critique' ? 'counterexample' : 'concept')

/**
 * 建立知識卡，或把筆記連結到既有的卡。
 * 原文摘錄不會自動帶入內容，因為知識卡應該用自己的話寫；原文會以來源的形式保留。
 */
export function CardForm({ capture, book, type: initialType, onDone, onCancel }: {
  capture?: Capture; book?: Book; type?: CardType; onDone: (card: Card) => void; onCancel: () => void
}) {
  const { rows: cards } = useCards()
  const { rows: sources } = useCardSources()
  const [type, setType] = useState<CardType>(initialType ?? fromCapture(capture))
  const own = capture ? capture.elaboration.trim() || (capture.type === 'excerpt' ? '' : capture.content) : ''
  const [name, setName] = useState(type === 'question' && capture ? capture.content.split('\n')[0]!.slice(0, 80) : '')
  const [content, setContent] = useState(type === 'question' ? capture?.elaboration ?? '' : own)
  const [category, setCategory] = useState<string | null>(book?.category_id ?? null)

  const needle = name.trim().toLowerCase()
  const similar = useMemo(() => {
    if (!needle) return []
    return cards
      .filter((c) => { const n = c.name.toLowerCase(); return n.includes(needle) || (n.length > 1 && needle.includes(n)) })
      .sort((a, b) => Number(b.name.toLowerCase() === needle) - Number(a.name.toLowerCase() === needle))
      .slice(0, 5)
  }, [cards, needle])
  const exact = similar.find((c) => c.name.toLowerCase() === needle)
  const ready = Boolean(needle) && !exact && (Boolean(content.trim()) || type === 'question')

  const link = (card: Card) => {
    if (!book) return onDone(card)
    if (capture && sources.some((s) => s.card_id === card.id && s.capture_id === capture.id)) toast(`這則筆記已經連結到「${card.name}」`)
    else { linkSource(card.id, { capture, book_id: book.id }); toast(`已連結到「${card.name}」`) }
    onDone(card)
  }
  const create = () => {
    if (!ready) return
    const card = addCard({ name, content, type, category_id: category })
    if (book) linkSource(card.id, { capture, book_id: book.id })
    toast(`已建立知識卡「${card.name}」`)
    onDone(card)
  }

  return (
    <form
      aria-label="建立知識卡" className="rise mt-3 space-y-3 rounded-lg border bg-side p-4"
      onSubmit={(e) => { e.preventDefault(); if (exact && book) link(exact); else create() }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); create() }
        if (e.key === 'Escape') { e.stopPropagation(); onCancel() }
      }}
    >
      <input autoFocus aria-label="知識名稱" placeholder={type === 'question' ? '想研究的問題' : '知識名稱，例如：機會成本'} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      {similar.length > 0 && (
        <div className="text-sm">
          <p className="text-xs text-mute">{exact ? '已經有同名的知識卡' : '知識庫裡已有相近的卡'}{book && '，可以直接連結為新來源：'}</p>
          <ul>
            {similar.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-0.5">
                <span className="min-w-0 truncate">{c.name}<span className="ml-2 text-xs text-mute">{CARD_TYPE[c.type]}</span></span>
                {book && <Button kind="text" className="text-pen" onClick={() => link(c)}>連結到這張</Button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <textarea
        rows={3} aria-label="知識內容" value={content} onChange={(e) => setContent(e.target.value)}
        placeholder={type === 'question' ? '補充背景（選填）' : '用自己的話說明，原文會自動保留為來源'}
        className={`${inputClass} voice-mine max-h-80`}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="知識類型" value={type} onChange={(e) => setType(e.target.value as CardType)}>
          {CARD_TYPES.map((t) => <option key={t} value={t}>{CARD_TYPE[t]}</option>)}
        </Select>
        <CategorySelect value={category} onChange={setCategory} />
        <span className="ml-auto flex gap-1">
          <Button kind="text" onClick={onCancel}>取消</Button>
          <Button kind="solid" type="submit" disabled={exact ? !book : !ready}>{exact && book ? '連結到既有的卡' : '建立知識卡'}</Button>
        </span>
      </div>
    </form>
  )
}
