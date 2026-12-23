'use client'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { AutoText } from '@/components/auto-text'
import { CaptureText } from '@/components/capture-item'
import { CategorySelect } from '@/components/category-select'
import { History } from '@/components/history'
import { Button, Chip, Empty, Menu, Section, Select } from '@/components/ui'
import { linkSource, moveToTrash } from '@/lib/actions'
import { useBooks, useCapturesById, useCards, useCardSources } from '@/lib/data'
import { engine } from '@/lib/engine'
import { positionOf } from '@/lib/position'
import { CARD_TYPE, CARD_TYPES, DEPTH_BY_TYPE, DEPTH_FIELDS } from '@/lib/schema'
import { toast } from '@/lib/toast'
import type { CardSource, CardType } from '@/lib/types'

export default function CardPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { rows, settling } = useCards()
  const card = rows.find((c) => c.id === id)
  const [opened, setOpened] = useState<string[]>([])
  useEffect(() => { if (card) document.title = `${card.name}｜深讀` }, [card?.name]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!card) {
    return settling ? <Empty>讀取中…</Empty> : <Empty>找不到這張知識卡，可能已移到回收區。<Link href="/knowledge" className="ml-2 text-pen underline underline-offset-4">回知識庫</Link></Empty>
  }
  const suggested = DEPTH_BY_TYPE[card.type]
  const visible = Object.keys(DEPTH_FIELDS).filter((k) => card.depth[k] || opened.includes(k))
  const hidden = suggested.filter((k) => !visible.includes(k))

  return (
    <>
      <div className="flex items-start gap-2">
        <AutoText table="knowledge_cards" row={card} field="name" label="知識名稱" single required bare className="text-2xl leading-snug font-semibold" />
        <Menu label="知識卡操作" items={() => [{ label: '刪除', danger: true, onSelect: () => { moveToTrash('knowledge_cards', card, '知識卡'); router.push('/knowledge') } }]} />
      </div>
      <div className="mt-2 mb-5 flex flex-wrap items-center gap-2">
        <Select aria-label="知識類型" value={card.type} onChange={(e) => engine.patch('knowledge_cards', card, { type: e.target.value as CardType })}>
          {CARD_TYPES.map((t) => <option key={t} value={t}>{CARD_TYPE[t]}</option>)}
        </Select>
        <CategorySelect value={card.category_id} onChange={(category_id) => engine.patch('knowledge_cards', card, { category_id })} />
      </div>
      <AutoText table="knowledge_cards" row={card} field="content" label="知識內容" placeholder="用自己的話說明" rows={3} className="voice-mine text-base" />

      <div className="mt-6 space-y-5">
        {visible.map((k) => (
          <div key={k}>
            <h2 className="mb-1 text-sm">{DEPTH_FIELDS[k]}</h2>
            <AutoText table="knowledge_cards" row={card} field={`depth.${k}`} label={DEPTH_FIELDS[k]!} autoFocus={opened.at(-1) === k && !card.depth[k]} className="voice-mine" />
          </div>
        ))}
      </div>
      {hidden.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1" role="group" aria-label="加入深度欄位">
          {hidden.map((k) => <Chip key={k} active={false} onClick={() => setOpened([...opened, k])}>＋ {DEPTH_FIELDS[k]}</Chip>)}
        </div>
      )}
      <Sources cardId={card.id} />
      <History table="knowledge_cards" row={card} labels={{ name: '名稱', content: '內容', ...DEPTH_FIELDS }} />
    </>
  )
}

function Sources({ cardId }: { cardId: string }) {
  const { rows: all } = useCardSources()
  const { rows: books } = useBooks()
  const sources = useMemo(() => all.filter((s) => s.card_id === cardId), [all, cardId])
  const { rows: captures } = useCapturesById(useMemo(() => sources.flatMap((s) => s.capture_id ?? []), [sources]))
  const [adding, setAdding] = useState(false)
  const [bookId, setBookId] = useState('')
  const [locator, setLocator] = useState('')
  const remove = (s: CardSource) => {
    const deleted_at = new Date().toISOString()
    engine.patch('card_sources', s, { deleted_at })
    toast('已移除這個來源', () => engine.patch('card_sources', { ...s, deleted_at }, { deleted_at: null }))
  }

  return (
    <Section title="來源" aside={!adding && books.length > 0 && <Button kind="text" onClick={() => setAdding(true)}>加入書籍來源</Button>}>
      {adding && (
        <form
          className="mb-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => { e.preventDefault(); if (!bookId) return; linkSource(cardId, { book_id: bookId, locator }); setAdding(false); setBookId(''); setLocator('') }}
        >
          <Select aria-label="來源書籍" value={bookId} onChange={(e) => setBookId(e.target.value)} className="voice-book max-w-60">
            <option value="">選擇書籍</option>
            {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
          </Select>
          <input aria-label="出處位置" placeholder="章節、頁碼或版本（選填）" value={locator} onChange={(e) => setLocator(e.target.value)} className="min-h-9 w-56 rounded-md border border-line bg-field px-2.5 text-sm outline-none focus:border-pen" />
          <Button kind="solid" type="submit" disabled={!bookId}>加入</Button>
          <Button kind="text" onClick={() => setAdding(false)}>取消</Button>
        </form>
      )}
      {!sources.length && <Empty>沒有來源。自己歸納的知識可以不填。</Empty>}
      <ul className="divide-y">
        {sources.map((s) => {
          const book = books.find((b) => b.id === s.book_id)
          const capture = captures.find((c) => c.id === s.capture_id)
          return (
            <li key={s.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                {capture && <CaptureText capture={capture} />}
                <p className="text-xs text-mute">
                  {book ? <Link href={capture ? `/books/${book.id}/notes?note=${capture.id}` : `/books/${book.id}`} className="voice-book text-mute hover:text-pen">《{book.title}》{book.author}</Link> : s.label || '（來源書籍在回收區）'}
                  {[s.locator, capture && positionOf(capture)].filter(Boolean).map((t) => <span key={String(t)} className="ml-2">{t}</span>)}
                  {capture?.deleted_at && <span className="ml-2">（筆記在回收區）</span>}
                </p>
              </div>
              <Button kind="text" onClick={() => remove(s)}>移除</Button>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
