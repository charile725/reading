'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addCapture } from '@/lib/actions'
import { useBookCaptures } from '@/lib/data'
import { CAPTURE_TYPE, CAPTURE_TYPES } from '@/lib/schema'
import { toast } from '@/lib/toast'
import type { Book, CaptureType } from '@/lib/types'
import { Button, Chip, cx, Kbd } from './ui'

type Draft = { content: string; type: CaptureType | null; chapter: string; page: string }
const EMPTY: Draft = { content: '', type: null, chapter: '', page: '' }
const draftKey = (bookId: string) => `dr:draft:${bookId}`

function readDraft(bookId: string): Draft {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(draftKey(bookId)) ?? '{}') } } catch { return EMPTY }
}

/** 快速筆記。只有內容必填；章節沿用上一則，還沒存的字會留在本機草稿。 */
export function Composer({ book, autoFocus, onSaved }: { book: Book; autoFocus?: boolean; onSaved?: () => void }) {
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const area = useRef<HTMLTextAreaElement>(null)
  const { rows } = useBookCaptures(book.id)
  const chapters = useMemo(() => [...new Set(rows.map((c) => c.chapter).filter(Boolean))], [rows])

  useEffect(() => { setDraft(readDraft(book.id)) }, [book.id])
  useEffect(() => { if (autoFocus) area.current?.focus() }, [autoFocus, book.id])

  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    localStorage.setItem(draftKey(book.id), JSON.stringify(next))
  }
  const save = () => {
    if (!draft.content.trim()) { area.current?.focus(); return }
    addCapture(book, draft)
    update({ content: '', type: null, page: '' })
    toast(`已記到《${book.title}》`)
    if (onSaved) onSaved(); else area.current?.focus()
  }

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); save() }}
      onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save() } }}
    >
      <textarea
        ref={area} data-composer rows={3} aria-label="筆記內容" placeholder="寫下摘錄或想法"
        value={draft.content} onChange={(e) => update({ content: e.target.value })}
        className={cx('block max-h-[45vh] min-h-36 w-full overflow-y-auto rounded-lg border border-line bg-field px-4 py-3 text-base leading-loose outline-none focus:border-pen focus:ring-2 focus:ring-pen/10', draft.type === 'excerpt' ? 'voice-book' : 'voice-mine')}
      />
      <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-2">
        {CAPTURE_TYPES.map((t) => (
          <Chip key={t} active={draft.type === t} title={CAPTURE_TYPE[t].hint} onClick={() => update({ type: draft.type === t ? null : t })}>
            {CAPTURE_TYPE[t].label}
          </Chip>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          aria-label="章節" placeholder="章節（選填）" list={`chapters-${book.id}`} value={draft.chapter} onChange={(e) => update({ chapter: e.target.value })}
          className="min-h-9 w-40 rounded-md border border-line bg-field px-2.5 text-sm outline-none focus:border-pen"
        />
        <datalist id={`chapters-${book.id}`}>{chapters.map((c) => <option key={c} value={c} />)}</datalist>
        <input
          aria-label="頁碼" placeholder="頁碼" inputMode="numeric" value={draft.page} onChange={(e) => update({ page: e.target.value })}
          className="min-h-9 w-20 rounded-md border border-line bg-field px-2.5 text-sm outline-none focus:border-pen"
        />
        <span className="ml-auto hidden items-center gap-1 text-xs text-mute sm:flex"><Kbd>Ctrl</Kbd><Kbd>Enter</Kbd></span>
        <Button kind="solid" type="submit" disabled={!draft.content.trim()} className="ml-auto sm:ml-0">儲存</Button>
      </div>
    </form>
  )
}
