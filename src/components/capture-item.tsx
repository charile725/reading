'use client'
import Link from 'next/link'
import { useState } from 'react'
import { moveToTrash, setCaptureStatus, splitCapture } from '@/lib/actions'
import { engine } from '@/lib/engine'
import { positionOf } from '@/lib/position'
import { CAPTURE_TYPE, CAPTURE_TYPES } from '@/lib/schema'
import { toast } from '@/lib/toast'
import type { Book, Capture, CaptureType, Card, CardType } from '@/lib/types'
import { AutoText } from './auto-text'
import { CardForm } from './card-form'
import { History } from './history'
import { Button, Chip, cx, Menu, shortDate } from './ui'

export function CaptureText({ capture, className }: { capture: Capture; className?: string }) {
  return (
    <p className={cx('text-base leading-[2] whitespace-pre-wrap [overflow-wrap:anywhere]', capture.type === 'excerpt' ? 'voice-book' : 'voice-mine', className)}>
      {capture.content}
    </p>
  )
}

export type Panel = 'card' | 'question' | 'edit' | 'elaborate' | 'history' | null

export function CaptureItem({ capture, book, cards, merged, showBook, highlighted, panel, onPanel, onMerge }: {
  capture: Capture
  book: Book
  cards: Card[]
  merged: Capture[]
  showBook?: boolean
  highlighted?: boolean
  panel: Panel
  onPanel: (p: Panel) => void
  /** 沒有提供時不顯示合併功能 */
  onMerge?: () => void
}) {
  const [showMerged, setShowMerged] = useState(false)
  const waiting = capture.status === 'inbox'
  const mark = (type: CaptureType) => {
    engine.patch('captures', capture, { type, status: 'kept' })
    toast(`已標記為${CAPTURE_TYPE[type].label}並保留`, () => engine.patch('captures', { ...capture, type, status: 'kept' }, { type: capture.type, status: capture.status }))
  }

  return (
    <article id={`note-${capture.id}`} data-capture className={cx('note-paper my-3 scroll-mt-6 rounded-lg border border-l-[3px] p-4 sm:p-5', highlighted ? 'border-l-pen bg-wash/50' : 'border-l-line')}>
      {panel === 'edit' ? (
        <div className="space-y-2">
          <AutoText table="captures" row={capture} field="content" label="筆記內容" required autoFocus className={capture.type === 'excerpt' ? 'voice-book' : 'voice-mine'} />
          <div className="flex flex-wrap gap-1">
            {CAPTURE_TYPES.map((t) => (
              <Chip key={t} active={capture.type === t} onClick={() => engine.patch('captures', capture, { type: capture.type === t ? null : t })}>{CAPTURE_TYPE[t].label}</Chip>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="w-40"><AutoText table="captures" row={capture} field="chapter" label="章節" placeholder="章節" single className="text-sm" /></div>
            <div className="w-20"><AutoText table="captures" row={capture} field="page" label="頁碼" placeholder="頁碼" single className="text-sm" /></div>
            <Button className="ml-auto" onClick={() => onPanel(null)}>完成</Button>
          </div>
        </div>
      ) : <CaptureText capture={capture} />}

      {panel === 'elaborate' ? (
        <div className="mt-3 space-y-2">
          <AutoText table="captures" row={capture} field="elaboration" label="我的理解" placeholder="用自己的話說明" autoFocus className="voice-mine" />
          <div className="text-right"><Button onClick={() => onPanel(null)}>完成</Button></div>
        </div>
      ) : capture.elaboration.trim() && <p className="voice-mine mt-2 border-l-2 pl-3 whitespace-pre-wrap">{capture.elaboration}</p>}

      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
        {capture.type && <span className={capture.type === 'critique' ? 'text-cinnabar' : undefined}>{CAPTURE_TYPE[capture.type].label}</span>}
        {showBook && <Link href={`/books/${book.id}/notes`} className="voice-book text-mute hover:text-pen">《{book.title}》</Link>}
        {positionOf(capture) && <span>{positionOf(capture)}</span>}
        <time dateTime={capture.created_at}>{shortDate(capture.created_at)}</time>
        {capture.status === 'archived' && <span>已封存</span>}
        {cards.map((c) => <Link key={c.id} href={`/knowledge/${c.id}`} className="text-pen underline-offset-4 hover:underline">→ {c.name}</Link>)}
        {merged.length > 0 && (
          <button type="button" aria-expanded={showMerged} onClick={() => setShowMerged(!showMerged)} className="underline underline-offset-4 hover:text-pen">
            {showMerged ? '收起' : `另有 ${merged.length} 則合併筆記`}
          </button>
        )}
        {panel !== 'edit' && panel !== 'elaborate' && (
          <span className="ml-auto flex items-center">
            <Button kind="text" onClick={() => onPanel(panel === 'card' ? null : 'card')}>做成知識卡</Button>
            {waiting && <Button kind="text" onClick={() => setCaptureStatus(capture, 'kept')}>保留</Button>}
            {waiting && <Button kind="text" onClick={() => setCaptureStatus(capture, 'archived')}>封存</Button>}
            <Menu
              label="更多操作"
              items={() => [
                { label: '編輯', onSelect: () => onPanel('edit') },
                { label: '補充我的理解', onSelect: () => onPanel('elaborate') },
                { label: '轉為待研究問題', onSelect: () => onPanel('question') },
                capture.type !== 'critique' && { label: '標記為批判反駁', onSelect: () => mark('critique') },
                capture.type !== 'application' && { label: '標記為實務應用', onSelect: () => mark('application') },
                onMerge && { label: '把其他筆記併進來', onSelect: onMerge },
                !waiting && { label: '移回待整理', onSelect: () => setCaptureStatus(capture, 'inbox') },
                capture.status === 'kept' && { label: '封存', onSelect: () => setCaptureStatus(capture, 'archived') },
                { label: '修改歷史', onSelect: () => onPanel('history') },
                { label: '刪除', danger: true, onSelect: () => moveToTrash('captures', capture, '筆記') },
              ]}
            />
          </span>
        )}
      </div>

      {showMerged && (
        <ul className="mt-2 space-y-2 border-l-2 pl-3">
          {merged.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3">
              <CaptureText capture={m} className="text-sm" />
              <Button kind="text" onClick={() => splitCapture(m)}>拆開</Button>
            </li>
          ))}
        </ul>
      )}
      {(panel === 'card' || panel === 'question') && (
        <CardForm key={panel} capture={capture} book={book} type={panel === 'question' ? 'question' as CardType : undefined} onDone={() => onPanel(null)} onCancel={() => onPanel(null)} />
      )}
      {panel === 'history' && <History table="captures" row={capture} startOpen labels={{ content: '內容', elaboration: '我的理解' }} />}
    </article>
  )
}
