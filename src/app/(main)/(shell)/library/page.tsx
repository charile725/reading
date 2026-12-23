'use client'
import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { ArrowUpRight, BookOpen, Bookmark, Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Button, Chip, Empty, inputClass } from '@/components/ui'
import { addBook } from '@/lib/actions'
import { prefetchBook, useBooks, useCategories, useInbox } from '@/lib/data'
import { BOOK_STATUS } from '@/lib/schema'
import type { BookStatus } from '@/lib/types'

const ORDER: BookStatus[] = ['reading', 'unread', 'paused', 'finished']

export default function LibraryPage() {
  const router = useRouter()
  const client = useQueryClient()
  const { rows: books, loading } = useBooks()
  const { rows: categories } = useCategories()
  const { inbox } = useInbox()
  const [title, setTitle] = useState('')
  const [status, setStatus] = useState<BookStatus | null>(null)

  const waiting = useMemo(() => {
    const m = new Map<string, number>()
    for (const c of inbox) m.set(c.book_id, (m.get(c.book_id) ?? 0) + 1)
    return m
  }, [inbox])
  const categoryName = new Map(categories.map((c) => [c.id, c.name]))
  const existing = books.find((b) => b.title.trim() === title.trim())
  const groups = ORDER.filter((s) => !status || s === status).map((s) => ({ status: s, books: books.filter((b) => b.status === s) })).filter((g) => g.books.length)

  return (
    <>
      <header className="library-intro">
        <div className="mb-5 flex items-center gap-2 text-pen"><span className="h-px w-7 bg-pen/60" /><p className="eyebrow">THE READING ROOM</p></div>
        <div className="flex items-end justify-between gap-5">
          <div>
            <h1 className="voice-book text-3xl font-semibold tracking-[0.12em] sm:text-4xl">書庫</h1>
            <p className="mt-4 text-sm leading-loose text-mute">在書頁之間，留一點時間給自己。<br className="sm:hidden" />從一本書，開始一段思考。</p>
          </div>
          <span aria-hidden className="hidden size-20 shrink-0 items-center justify-center rounded-full border border-line text-pen/60 sm:flex"><BookOpen size={34} strokeWidth={1} /></span>
        </div>
        {books.length > 0 && <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-mute"><span>收藏 <span className="text-ink tabular-nums">{books.length}</span> 本書</span><span>閱讀中 <span className="text-pen tabular-nums">{books.filter((b) => b.status === 'reading').length}</span> 本</span><span>已讀完 <span className="text-ink tabular-nums">{books.filter((b) => b.status === 'finished').length}</span> 本</span></p>}
      </header>
      <form
        className="paper-panel mb-8 p-4 sm:p-5"
        onSubmit={(e) => { e.preventDefault(); if (title.trim()) router.push(`/books/${(existing ?? addBook(title)).id}`) }}
      >
        <label htmlFor="new-book-title" className="mb-3 flex items-center gap-2 text-sm font-medium"><Plus size={16} strokeWidth={1.5} className="text-pen" />為書架添一本書</label>
        <div className="flex gap-2 sm:gap-3">
          <input id="new-book-title" aria-label="書名" placeholder="輸入書名，按 Enter 開始閱讀" value={title} onChange={(e) => setTitle(e.target.value)} className={`${inputClass} min-w-0 flex-1 text-base`} />
          <Button kind="solid" type="submit" disabled={!title.trim()} className="shrink-0">{existing ? '開啟' : '新增'}</Button>
        </div>
        {existing && title.trim() && <p className="mt-1.5 text-xs text-mute">書庫裡已經有這本書了，按 Enter 會直接打開。</p>}
      </form>

      {books.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-1 border-b pb-4" role="group" aria-label="依閱讀狀態篩選">
          <Chip active={!status} onClick={() => setStatus(null)}>全部</Chip>
          {ORDER.map((s) => <Chip key={s} active={status === s} onClick={() => setStatus(status === s ? null : s)}>{BOOK_STATUS[s]}</Chip>)}
        </div>
      )}

      {!books.length && (loading ? <Empty>讀取中…</Empty> : <div className="library-empty"><span aria-hidden className="mx-auto mb-5 flex size-14 items-center justify-center rounded-full bg-wash text-pen"><BookOpen size={25} strokeWidth={1.3} /></span><h2 className="voice-book text-xl font-medium">每一座書房，都從一本書開始</h2><p className="mx-auto mt-3 max-w-xs text-sm leading-loose text-mute">還沒有書。在上方填入想讀的書名。<br />記下觸動你的文字，也留下自己的想法。</p></div>)}
      {books.length > 0 && !groups.length && <Empty>沒有「{BOOK_STATUS[status!]}」的書。</Empty>}
      {groups.map((g) => (
        <section key={g.status} aria-label={BOOK_STATUS[g.status]} className="mb-9">
          <div className="mb-4 flex items-center gap-3"><h2 className="voice-book text-base font-semibold tracking-wider">{BOOK_STATUS[g.status]}</h2><span className="text-xs text-mute tabular-nums">{g.books.length.toString().padStart(2, '0')}</span><span className="h-px flex-1 bg-line" /></div>
          <ul className="grid gap-4 xl:grid-cols-2">
            {g.books.map((b) => (
              <li key={b.id}>
                <Link prefetch href={`/books/${b.id}`} onPointerEnter={() => void prefetchBook(client, b.id)} className="book-tile group">
                  <span className="book-cover" data-tone={b.status} aria-hidden>
                    <span className="book-cover-letter">{Array.from(b.title)[0]}</span>
                    {b.cover_url && <img src={b.cover_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" onError={(e) => { e.currentTarget.hidden = true }} onLoad={(e) => { e.currentTarget.hidden = false }} />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col items-start">
                    <span className="voice-book line-clamp-2 text-lg leading-relaxed font-semibold [overflow-wrap:anywhere] group-hover:text-pen">{b.title}</span>
                    {b.author && <span className="mt-1 line-clamp-1 text-[13px] text-mute">{b.author}</span>}
                    {b.category_id && <span className="mt-2 rounded bg-side px-2 py-0.5 text-[11px] text-mute">{categoryName.get(b.category_id)}</span>}
                    <span className="mt-auto flex w-full items-center gap-2 pt-4 text-xs text-mute">
                      {g.status === 'reading' && <Bookmark size={12} className="shrink-0 text-pen" />}
                      <span className="min-w-0 flex-1 truncate">{g.status === 'reading' ? (b.last_position ? `讀到 ${b.last_position}` : '翻開書，慢慢讀') : BOOK_STATUS[b.status]}</span>
                      <ArrowUpRight size={15} className="shrink-0 text-pen" />
                    </span>
                    {waiting.has(b.id) && <span className="mt-2 text-xs text-pen">{waiting.get(b.id)} 則待整理</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <footer className="mt-12 flex items-center justify-center gap-3 text-xs text-mute"><span className="h-px w-8 bg-line" /><span className="voice-book tracking-wider">閱讀，是與自己好好相處。</span><span className="h-px w-8 bg-line" /></footer>
    </>
  )
}
