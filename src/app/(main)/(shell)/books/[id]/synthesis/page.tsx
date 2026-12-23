'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { AutoText } from '@/components/auto-text'
import { History } from '@/components/history'
import { cx, Disclosure, Empty } from '@/components/ui'
import { useBook, useBookCaptures, useBookCards, useCaptureCards, useReflections, useSynthesis } from '@/lib/data'
import { engine } from '@/lib/engine'
import { SYNTHESIS, type Material, type SynthesisField } from '@/lib/schema'
import type { Ref, Synthesis } from '@/lib/types'

const LABELS = Object.fromEntries(SYNTHESIS.flatMap((g) => g.fields.map((f) => [f.key, f.label])))

export default function SynthesisPage() {
  const { id } = useParams<{ id: string }>()
  const { book } = useBook(id)
  const { synthesis, loading } = useSynthesis(id)
  const { rows: captures } = useBookCaptures(id)
  const { rows: reflections } = useReflections(id)
  const { cards } = useBookCards(id)
  const converted = useCaptureCards()
  const pools = useMemo(() => ({
    captures: captures.filter((c) => c.status !== 'archived' && !c.merged_into_id
      && !(c.type === 'question' && converted.get(c.id)?.some((k) => k.type === 'question'))),
    cards, reflections,
  }), [captures, cards, reflections, converted])
  // 已引用的素材即使後來封存或合併，仍要顯示得出來
  const everything = useMemo(() => ({ captures, cards, reflections }), [captures, cards, reflections])
  if (!book) return null
  if (loading) return <Empty>讀取中…</Empty>

  const filled = (f: SynthesisField) => Boolean(synthesis.sections[f.key]?.trim() || synthesis.refs[f.key]?.length || (f.key === 'before' && book.pre_understanding.trim()))

  return (
    <>
      <p className="mb-6 text-sm text-mute">引用已有的素材，再用自己的話收束。每一欄都可以留空。</p>
      {SYNTHESIS.map((g, i) => {
        const count = g.fields.filter(filled).length
        return (
          <Disclosure key={g.title} defaultOpen={i === 0 || count > 0} className="border-t py-4"
            summary={<><h2 className="font-semibold">{g.title}</h2><span className="ml-auto text-xs text-mute">{count ? `已寫 ${count} 欄` : `${g.fields.length} 欄`}</span></>}>
            <div className="mt-3 space-y-7">
              {g.fields.map((f) => (
                <Field key={f.key} field={f} synthesis={synthesis} materials={f.from?.(pools) ?? []} everything={everything}
                  fixed={f.key === 'before' && book.pre_understanding.trim() ? { text: book.pre_understanding, note: '閱讀前寫下的理解' } : undefined} />
              ))}
            </div>
          </Disclosure>
        )
      })}
      <History table="book_syntheses" row={synthesis} labels={LABELS} />
    </>
  )
}

function Field({ field, synthesis, materials, everything, fixed }: {
  field: SynthesisField
  synthesis: Synthesis
  materials: Material[]
  everything: Parameters<NonNullable<SynthesisField['from']>>[0]
  fixed?: { text: string; note: string }
}) {
  const [open, setOpen] = useState(false)
  const refs = synthesis.refs[field.key] ?? []
  const has = (m: Ref) => refs.some((r) => r.kind === m.kind && r.id === m.id)
  const save = (next: Ref[]) => engine.patch('book_syntheses', synthesis, { [`refs.${field.key}`]: next })
  const toggle = (m: Ref) => save(has(m) ? refs.filter((r) => !(r.kind === m.kind && r.id === m.id)) : [...refs, { kind: m.kind, id: m.id }])

  const cited = refs.flatMap((r): (Ref & { text: string; href: string | null; book: boolean })[] => {
    if (r.kind === 'card') { const c = everything.cards.find((x) => x.id === r.id); return c ? [{ ...r, text: c.name, href: `/knowledge/${c.id}`, book: false }] : [] }
    if (r.kind === 'capture') { const c = everything.captures.find((x) => x.id === r.id); return c ? [{ ...r, text: c.content, href: null, book: c.type === 'excerpt' }] : [] }
    const x = everything.reflections.find((y) => y.id === r.id)
    return x ? [{ ...r, text: field.reflectionText?.(x) ?? x.recall_ideas, href: null, book: false }] : []
  })
  const available = materials.filter((m) => !has(m))

  return (
    <div data-field={field.key}>
      <h3 className="mb-1 text-sm">{field.label}</h3>
      {fixed && <p className="voice-mine mb-2 border-l-2 pl-3 whitespace-pre-wrap">{fixed.text}<span className="block text-xs text-mute">{fixed.note}</span></p>}
      {cited.length > 0 && (
        <ul className="mb-2 space-y-1.5 border-l-2 pl-3">
          {cited.map((c) => (
            <li key={`${c.kind}-${c.id}`} className="flex items-start justify-between gap-3">
              {c.href
                ? <Link href={c.href} className="voice-mine font-medium underline-offset-4 hover:underline">{c.text}</Link>
                : <p className={cx('whitespace-pre-wrap', c.book ? 'voice-book' : 'voice-mine')}>{c.text}</p>}
              <button type="button" aria-label={`移除引用：${c.text.slice(0, 20)}`} onClick={() => toggle(c)} className="shrink-0 px-1 text-xs text-mute hover:text-cinnabar">移除</button>
            </li>
          ))}
        </ul>
      )}
      <AutoText table="book_syntheses" row={synthesis} field={`sections.${field.key}`} label={field.label} rows={1} className="voice-mine" placeholder={cited.length ? '補上自己的結語（選填）' : undefined} />
      {available.length > 0 && (
        <div className="mt-1.5">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="text-xs text-pen underline-offset-4 hover:underline">{open ? '收起素材' : `引用素材（${available.length}）`}</button>
          {open && (
            <ul className="mt-1.5 max-h-72 divide-y overflow-y-auto rounded-md border bg-side px-3">
              {available.map((m) => (
                <li key={`${m.kind}-${m.id}`}>
                  <button type="button" onClick={() => toggle(m)} className="block w-full py-2 text-left hover:text-pen">
                    <span className="line-clamp-2 text-sm">{m.text}</span><span className="text-xs text-mute">{m.note}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
