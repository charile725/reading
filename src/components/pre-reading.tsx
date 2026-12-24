'use client'
import { useEffect, useState } from 'react'
import { PRE_READING } from '@/lib/schema'
import type { Book } from '@/lib/types'
import { AutoText } from './auto-text'
import { Disclosure, Question } from './ui'

/** 閱讀前的想法：還沒有筆記時展開，之後收合；讀完即唯讀，留作對照 */
export function PreReading({ book, loading, started }: { book: Book; loading: boolean; started: boolean }) {
  // 只在第一次讀完時決定要不要展開；之後的背景更新不可以重新掛載，否則會打斷輸入
  const [ready, setReady] = useState(!loading)
  useEffect(() => { if (!loading) setReady(true) }, [loading])
  const written = PRE_READING.some((p) => book[p.key].trim())
  const finished = book.status === 'finished'
  if (finished && !written) return null

  return (
    <Disclosure
      key={String(ready)} defaultOpen={ready && !started && !finished} className="mb-8"
      summary={<><h2 className="text-[13px] font-semibold tracking-wider text-mute">閱讀前的想法</h2><span className="text-[13px] text-mute">{finished ? '已鎖定，供讀完後對照' : written ? '' : '可以跳過'}</span></>}
    >
      <div className="mt-2 space-y-6">
        {PRE_READING.map((p) => (
          <div key={p.key}>
            <Question>{p.label}</Question>
            {finished
              ? <p className="voice-mine whitespace-pre-wrap">{book[p.key] || '（未填）'}</p>
              : <AutoText table="books" row={book} field={p.key} label={p.label} rows={2} className="voice-mine" />}
          </div>
        ))}
      </div>
    </Disclosure>
  )
}
