'use client'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { CardForm } from '@/components/card-form'
import { CardRows } from '@/components/card-rows'
import { Button, Empty } from '@/components/ui'
import { useBook, useBookCards } from '@/lib/data'

export default function BookCardsPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const { book } = useBook(id)
  const { cards, loading } = useBookCards(id)
  const [adding, setAdding] = useState(false)
  if (!book) return null
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-mute">來源包含本書的知識卡。卡片屬於整個知識庫，可以再連結其他書。</p>
        {!adding && <Button className="shrink-0" onClick={() => setAdding(true)}>新增知識卡</Button>}
      </div>
      {adding && <CardForm book={book} onCancel={() => setAdding(false)} onDone={(c) => router.push(`/knowledge/${c.id}`)} />}
      {cards.length ? <CardRows cards={cards} /> : <Empty>{loading ? '讀取中…' : '還沒有知識卡。在筆記上按「做成知識卡」，來源會自動連好。'}</Empty>}
    </>
  )
}
