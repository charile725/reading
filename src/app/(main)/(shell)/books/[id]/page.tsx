'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { AutoText } from '@/components/auto-text'
import { CaptureText } from '@/components/capture-item'
import { useShell } from '@/components/shell'
import { Button, Disclosure, Empty, Kbd, Section, shortDate } from '@/components/ui'
import { useBook, useBookCaptures, useBookCards, useCaptureCards } from '@/lib/data'
import { positionOf } from '@/lib/position'
import { CARD_TYPE, isOpenQuestion, PRE_READING } from '@/lib/schema'

const more = 'text-[13px] text-pen underline-offset-4 hover:underline'

export default function BookOverview() {
  const { id } = useParams<{ id: string }>()
  const { book } = useBook(id)
  const { rows: captures, loading } = useBookCaptures(id)
  const { cards } = useBookCards(id)
  const converted = useCaptureCards()
  const { openCapture } = useShell()
  // 只在第一次讀完時決定要不要展開；之後的背景更新不可以重新掛載，否則會打斷輸入
  const [ready, setReady] = useState(!loading)
  useEffect(() => { if (!loading) setReady(true) }, [loading])
  if (!book) return null

  const visible = captures.filter((c) => !c.merged_into_id && c.status !== 'archived')
  const waiting = visible.filter((c) => c.status === 'inbox').length
  const questionCards = cards.filter(isOpenQuestion)
  // 已經轉成研究問題卡的疑問，以卡片為準，不重複列出
  const questions = visible.filter((c) => c.type === 'question' && !converted.get(c.id)?.some((k) => k.type === 'question'))
  const root = `/books/${id}`
  const written = PRE_READING.some((p) => book[p.key].trim())
  const finished = book.status === 'finished'

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Button kind="solid" onClick={openCapture}>記筆記 <span className="hidden opacity-70 md:inline">N</span></Button>
        <label className="flex min-w-56 flex-1 items-center gap-2 text-sm text-mute">
          <span className="shrink-0">讀到</span>
          <AutoText table="books" row={book} field="last_position" label="上次閱讀位置" placeholder="記筆記時會自動更新" single bare className="py-1 text-ink" />
        </label>
      </div>

      {/* 閱讀前的想法：開始讀之前展開，之後收合；讀完即唯讀，留作對照 */}
      {(!finished || written) && (
        <Disclosure
          key={String(ready)} defaultOpen={ready && !visible.length && !finished}
          summary={<><h2 className="text-[13px] font-semibold tracking-wider text-mute">閱讀前的想法</h2><span className="text-[13px] text-mute">{finished ? '已鎖定，供讀完後對照' : written ? '' : '可以跳過'}</span></>}
        >
          <div className="mt-2 space-y-4">
            {PRE_READING.map((p) => (
              <div key={p.key}>
                <p className="mb-1 text-sm">{p.label}</p>
                {finished
                  ? <p className="voice-mine whitespace-pre-wrap">{book[p.key] || '（未填）'}</p>
                  : <AutoText table="books" row={book} field={p.key} label={p.label} rows={2} className="voice-mine" />}
              </div>
            ))}
          </div>
        </Disclosure>
      )}

      <Section
        title="最近筆記"
        aside={visible.length > 0 && (
          <span className="space-x-4">
            {waiting > 0 && <Link href="/inbox" className={more}>{waiting} 則待整理</Link>}
            <Link href={`${root}/notes`} className={more}>全部筆記</Link>
          </span>
        )}
      >
        {!visible.length ? <Empty>{loading ? '讀取中…' : <>還沒有筆記。閱讀時按 <Kbd>N</Kbd> 隨時記下。</>}</Empty> : (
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
        )}
      </Section>

      {cards.length > 0 && (
        <Section title="核心知識" aside={<Link href={`${root}/cards`} className={more}>全部 {cards.length} 張</Link>}>
          <ul>
            {cards.slice(0, 6).map((c) => (
              <li key={c.id}><Link prefetch href={`/knowledge/${c.id}`} className="flex items-baseline justify-between gap-3 py-1.5 hover:text-pen"><span className="min-w-0 truncate">{c.name}</span><span className="text-xs text-mute">{CARD_TYPE[c.type]}</span></Link></li>
            ))}
          </ul>
        </Section>
      )}

      {questionCards.length + questions.length > 0 && (
        <Section title="待解決問題">
          <ul className="space-y-1.5">
            {questionCards.map((c) => <li key={c.id}><Link href={`/knowledge/${c.id}`} className="voice-mine hover:underline">{c.name}</Link></li>)}
            {questions.map((c) => <li key={c.id}><Link href={`${root}/notes?note=${c.id}`} className="voice-mine line-clamp-2 hover:underline">{c.content}</Link></li>)}
          </ul>
        </Section>
      )}

      {finished && <p className="mt-9 text-sm">讀完了。<Link href={`${root}/synthesis`} className="ml-1 text-pen underline underline-offset-4">整理全書整合筆記</Link></p>}
    </>
  )
}
