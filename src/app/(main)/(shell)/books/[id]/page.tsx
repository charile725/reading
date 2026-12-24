'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { AutoText } from '@/components/auto-text'
import { CaptureText } from '@/components/capture-item'
import { Composer } from '@/components/composer'
import { FoldRow, shortDate } from '@/components/ui'
import { useBook, useBookCaptures, useBookCards, useCaptureCards } from '@/lib/data'
import { positionOf } from '@/lib/position'
import { CARD_TYPE, isOpenQuestion } from '@/lib/schema'

const more = 'text-[13px] text-pen underline-offset-4 hover:underline'

export default function BookOverview() {
  const { id } = useParams<{ id: string }>()
  const { book } = useBook(id)
  const { rows: captures } = useBookCaptures(id)
  const { cards } = useBookCards(id)
  const converted = useCaptureCards()
  if (!book) return null

  const visible = captures.filter((c) => !c.merged_into_id && c.status !== 'archived')
  const waiting = visible.filter((c) => c.status === 'inbox').length
  const questionCards = cards.filter(isOpenQuestion)
  // 已經轉成研究問題卡的疑問，以卡片為準，不重複列出
  const questions = visible.filter((c) => c.type === 'question' && !converted.get(c.id)?.some((k) => k.type === 'question'))
  const openQuestions = questionCards.length + questions.length
  const root = `/books/${id}`
  const finished = book.status === 'finished'

  return (
    <>
      <Composer book={book} />
      <label className="mt-4 mb-8 flex items-center gap-2 text-sm text-mute">
        <span className="shrink-0">讀到</span>
        <AutoText table="books" row={book} field="last_position" label="上次閱讀位置" placeholder="記筆記時會自動更新" single bare className="py-1 text-ink" />
      </label>

      {finished && (
        <Link prefetch href={`${root}/synthesis`} className="paper-panel mb-4 flex min-h-14 flex-wrap items-center justify-between gap-x-4 px-5 py-3 text-sm hover:border-pen">
          <span className="text-mute">這本書讀完了</span>
          <span className="font-semibold text-pen">整理全書整合筆記 →</span>
        </Link>
      )}

      {visible.length + cards.length + openQuestions > 0 && (
        <div className="paper-panel">
          {visible.length > 0 && (
            <FoldRow title="最近筆記" count={`共 ${visible.length} 則`}>
              <ul className="divide-y">
                {visible.slice(0, 3).map((c) => (
                  <li key={c.id}>
                    <Link href={`${root}/notes?note=${c.id}`} className="block py-2.5">
                      <CaptureText capture={c} className="line-clamp-2" />
                      <span className="text-xs text-mute">{[positionOf(c), shortDate(c.created_at)].filter(Boolean).join(' · ')}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <p className="mt-3 space-x-5">
                <Link href={`${root}/notes`} className={more}>看全部筆記</Link>
                {waiting > 0 && <Link href="/inbox" className={more}>整理 {waiting} 則待整理</Link>}
              </p>
            </FoldRow>
          )}
          {cards.length > 0 && (
            <FoldRow title="核心知識" count={`共 ${cards.length} 張`}>
              <ul>
                {cards.slice(0, 6).map((c) => (
                  <li key={c.id}><Link prefetch href={`/knowledge/${c.id}`} className="flex items-baseline justify-between gap-3 py-1.5 hover:text-pen"><span className="min-w-0 truncate">{c.name}</span><span className="shrink-0 text-xs text-mute">{CARD_TYPE[c.type]}</span></Link></li>
                ))}
              </ul>
              <p className="mt-3"><Link href={`${root}/cards`} className={more}>看全部知識卡</Link></p>
            </FoldRow>
          )}
          {openQuestions > 0 && (
            <FoldRow title="待解決問題" count={`共 ${openQuestions} 個`}>
              <ul className="space-y-1.5">
                {questionCards.map((c) => <li key={c.id}><Link href={`/knowledge/${c.id}`} className="voice-mine hover:underline">{c.name}</Link></li>)}
                {questions.map((c) => <li key={c.id}><Link href={`${root}/notes?note=${c.id}`} className="voice-mine line-clamp-2 hover:underline">{c.content}</Link></li>)}
              </ul>
            </FoldRow>
          )}
        </div>
      )}
    </>
  )
}
