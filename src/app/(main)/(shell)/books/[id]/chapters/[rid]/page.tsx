'use client'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { AutoText } from '@/components/auto-text'
import { CaptureList } from '@/components/capture-list'
import { History } from '@/components/history'
import { Button, Chip, Empty, fullDate, Menu, RenameInput, Section } from '@/components/ui'
import { moveToTrash } from '@/lib/actions'
import { useBook, useBookCaptures, useReflections } from '@/lib/data'
import { engine } from '@/lib/engine'
import { DEEP_QUESTIONS, RECALL } from '@/lib/schema'

export default function ChapterPage() {
  const { id, rid } = useParams<{ id: string; rid: string }>()
  const router = useRouter()
  const { book } = useBook(id)
  const { rows, settling } = useReflections(id)
  const { rows: captures } = useBookCaptures(id)
  const [everything, setEverything] = useState(false)
  const [opened, setOpened] = useState<string[]>([])
  const [renaming, setRenaming] = useState(false)
  const r = rows.find((x) => x.id === rid)
  const books = useMemo(() => new Map(book ? [[book.id, book]] : []), [book])

  // 還沒送出就不給看筆記
  const unfinished = r && !r.submitted_at
  useEffect(() => { if (unfinished) router.replace(`/books/${id}/recall/${rid}`) }, [unfinished, id, rid, router])

  if (!book) return null
  if (!r) return <Empty>{settling ? '讀取中…' : '找不到這份章節回憶，可能已移到回收區。'}</Empty>
  if (unfinished) return null

  const notes = captures.filter((c) => !c.merged_into_id && c.status !== 'archived')
  const own = notes.filter((c) => c.chapter.trim() === r.chapter.trim())
  const shown = everything ? notes : own

  return (
    <>
      <div className="mb-6 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {renaming
            ? <RenameInput value={r.chapter} label="章節標題" className="mb-2" onDone={(next) => { setRenaming(false); if (next) engine.patch('reflections', r, { chapter: next }) }} />
            : <h2 className="voice-book text-lg font-semibold [overflow-wrap:anywhere]">{r.chapter}</h2>}
          <p className="text-xs text-mute">{fullDate(r.submitted_at!)} 完成回憶，作答內容已鎖定</p>
        </div>
        <Menu label="章節操作" items={() => [{ label: '編輯標題', movesFocus: true, onSelect: () => setRenaming(true) }, { label: '刪除', danger: true, onSelect: () => { moveToTrash('reflections', r, '章節回憶'); router.push(`/books/${id}/chapters`) } }]} />
      </div>

      <dl className="space-y-4">
        {RECALL.map((q) => (
          <div key={q.key}>
            <dt className="text-sm">{q.label}</dt>
            <dd className="voice-mine mt-0.5 whitespace-pre-wrap">{r[q.key]}</dd>
          </div>
        ))}
      </dl>

      <Section title={everything ? '本書所有筆記' : '這一章的筆記'} aside={notes.length > own.length && <Button kind="text" onClick={() => setEverything(!everything)}>{everything ? '只看這一章' : '看本書所有筆記'}</Button>}>
        {shown.length
          ? <CaptureList captures={shown} all={captures} books={books} mergeable={false} />
          : <Empty>沒有標記為「{r.chapter}」的筆記。</Empty>}
      </Section>

      <Section title="對照筆記後的修正">
        <AutoText table="reflections" row={r} field="correction" label="對照筆記後的修正" placeholder="漏了什麼？誤解了什麼？" rows={3} className="voice-mine" />
      </Section>

      <Section title="深度理解">
        <p className="mb-2 text-sm text-mute">挑值得深入的回答，不必全部寫。</p>
        <div className="mb-3 flex flex-wrap gap-1">
          {Object.entries(DEEP_QUESTIONS).filter(([k]) => !r.deep[k] && !opened.includes(k)).map(([k, label]) => (
            <Chip key={k} active={false} onClick={() => setOpened([...opened, k])}>＋ {label}</Chip>
          ))}
        </div>
        <div className="space-y-4">
          {Object.entries(DEEP_QUESTIONS).filter(([k]) => r.deep[k] || opened.includes(k)).map(([k, label]) => (
            <div key={k}>
              <p className="mb-1 text-sm">{label}</p>
              <AutoText table="reflections" row={r} field={`deep.${k}`} label={label} autoFocus={opened.at(-1) === k && !r.deep[k]} className="voice-mine" />
            </div>
          ))}
        </div>
      </Section>
      <History table="reflections" row={r} labels={{ correction: '修正', ...DEEP_QUESTIONS }} />
    </>
  )
}
