'use client'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { CardForm } from '@/components/card-form'
import { CardRows } from '@/components/card-rows'
import { Button, Chip, Empty, inputClass, PageTitle, Select } from '@/components/ui'
import { useBooks, useCards, useCardSources, useCategories } from '@/lib/data'
import { CARD_TYPE, CARD_TYPES } from '@/lib/schema'
import type { CardType } from '@/lib/types'

export default function KnowledgePage() {
  const router = useRouter()
  const { rows: cards, loading } = useCards()
  const { rows: sources } = useCardSources()
  const { rows: books } = useBooks()
  const { rows: categories } = useCategories()
  const [text, setText] = useState('')
  const [type, setType] = useState<CardType | null>(null)
  const [category, setCategory] = useState('')
  const [adding, setAdding] = useState(false)

  const titles = useMemo(() => {
    const byId = new Map(books.map((b) => [b.id, b.title]))
    const m = new Map<string, string[]>()
    for (const s of sources) {
      const t = byId.get(s.book_id ?? '')
      if (t && !m.get(s.card_id)?.includes(t)) m.set(s.card_id, [...(m.get(s.card_id) ?? []), t])
    }
    return m
  }, [books, sources])
  const needle = text.trim().toLowerCase()
  const shown = cards.filter((c) => (!type || c.type === type) && (!category || c.category_id === category) && (!needle || `${c.name}\n${c.content}`.toLowerCase().includes(needle)))
  const present = CARD_TYPES.filter((t) => cards.some((c) => c.type === t))

  return (
    <>
      <PageTitle aside={!adding && <Button onClick={() => setAdding(true)}>新增知識卡</Button>}>知識庫</PageTitle>
      {adding && <div className="mb-6"><CardForm onCancel={() => setAdding(false)} onDone={(c) => router.push(`/knowledge/${c.id}`)} /></div>}
      {cards.length > 0 && (
        <>
          <div className="flex gap-2">
            <input type="search" aria-label="篩選知識卡" placeholder="篩選名稱或內容" value={text} onChange={(e) => setText(e.target.value)} className={inputClass} />
            <Select aria-label="依分類篩選" value={category} onChange={(e) => setCategory(e.target.value)} className="max-w-40">
              <option value="">所有分類</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </div>
          <div className="mt-2 mb-2 flex flex-wrap gap-1" role="group" aria-label="依類型篩選">
            <Chip active={!type} onClick={() => setType(null)}>全部</Chip>
            {present.map((t) => <Chip key={t} active={type === t} onClick={() => setType(type === t ? null : t)}>{CARD_TYPE[t]}</Chip>)}
          </div>
        </>
      )}
      {shown.length ? <CardRows cards={shown} books={titles} /> : <Empty>{loading ? '讀取中…' : cards.length ? '沒有符合的知識卡。' : '知識庫還是空的。從閱讀筆記做成第一張知識卡吧。'}</Empty>}
    </>
  )
}
