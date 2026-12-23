'use client'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog } from 'radix-ui'
import Link from 'next/link'
import { useParams, usePathname, useRouter } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { moveToTrash, setBookStatus } from '@/lib/actions'
import { prefetchBook, useBook } from '@/lib/data'
import { engine } from '@/lib/engine'
import { BOOK_STATUS } from '@/lib/schema'
import type { BookStatus } from '@/lib/types'
import { AutoText } from './auto-text'
import { CategorySelect } from './category-select'
import { overlayClass } from './shell'
import { Button, cx, Empty, Menu, Select } from './ui'

const TABS = [
  { slug: '', label: '總覽' },
  { slug: '/notes', label: '閱讀筆記' },
  { slug: '/chapters', label: '章節理解' },
  { slug: '/synthesis', label: '全書整合' },
  { slug: '/cards', label: '核心知識' },
]

export function BookFrame({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>()
  const path = usePathname()
  const router = useRouter()
  const { book, loading } = useBook(id)
  const [editing, setEditing] = useState(false)
  const root = `/books/${id}`
  const client = useQueryClient()
  useEffect(() => { void prefetchBook(client, id) }, [client, id])

  useEffect(() => { if (book) document.title = `${book.title}｜深讀` }, [book?.title, path]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!book) {
    return loading ? <Empty>讀取中…</Empty> : <Empty>找不到這本書，可能已移到回收區。<Link href="/library" className="ml-2 text-pen underline underline-offset-4">回書庫</Link></Empty>
  }
  return (
    <>
      <header className="flex items-start gap-4 sm:gap-6">
        {book.cover_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={book.cover_url} alt="" referrerPolicy="no-referrer" className="h-24 w-16 shrink-0 rounded-sm border object-cover grayscale" onError={(e) => { e.currentTarget.hidden = true }} onLoad={(e) => { e.currentTarget.hidden = false }} />
        )}
        <div className="min-w-0 flex-1">
          <p className="eyebrow mb-2">閱讀與思考</p>
          <h1 className="voice-book text-[28px] leading-relaxed font-semibold [overflow-wrap:anywhere] sm:text-3xl">{book.title}</h1>
        </div>
        <Menu
          label="書籍操作"
          items={() => [
            { label: '編輯書名與封面', onSelect: () => setEditing(true) },
            { label: '刪除這本書', danger: true, onSelect: () => { moveToTrash('books', book, '書籍'); router.push('/library') } },
          ]}
        />
      </header>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-44"><AutoText table="books" row={book} field="author" label="作者" placeholder="作者（選填）" single bare className="py-1 text-sm" /></div>
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1 sm:basis-64">
          <div className="min-w-0 flex-1">
            <CategorySelect value={book.category_id} onChange={(category_id) => engine.patch('books', book, { category_id })} className="w-full min-w-0" />
          </div>
          <Select aria-label="閱讀狀態" value={book.status} onChange={(e) => setBookStatus(book, e.target.value as BookStatus)} className="shrink-0">
            {(Object.keys(BOOK_STATUS) as BookStatus[]).map((s) => <option key={s} value={s}>{BOOK_STATUS[s]}</option>)}
          </Select>
        </div>
      </div>

      <nav aria-label="書籍工作空間" className="mt-7 mb-8 flex gap-6 overflow-x-auto border-b [scrollbar-width:none]">
        {TABS.map((t) => {
          const active = t.slug ? path.startsWith(root + t.slug) : path === root
          return (
            <Link key={t.slug} prefetch href={root + t.slug} aria-current={active ? 'page' : undefined} className={cx('border-b-2 py-3 text-sm whitespace-nowrap', active ? 'border-b-pen font-semibold text-pen' : 'border-b-transparent text-mute hover:text-pen')}>
              {t.label}
            </Link>
          )
        })}
      </nav>
      <Suspense>{children}</Suspense>

      <Dialog.Root open={editing} onOpenChange={setEditing}>
        <Dialog.Portal>
          <Dialog.Overlay className={overlayClass} />
          <Dialog.Content aria-describedby={undefined} className="rise fixed inset-x-4 top-[14vh] z-50 mx-auto max-w-md space-y-3 rounded-xl border bg-bg p-5 shadow-xl">
            <Dialog.Title className="font-semibold">書籍資料</Dialog.Title>
            <label className="block text-sm">書名<AutoText table="books" row={book} field="title" label="書名" required single className="mt-1" /></label>
            <label className="block text-sm">封面圖片網址（選填）<AutoText table="books" row={book} field="cover_url" label="封面圖片網址" placeholder="https://" single className="mt-1" /></label>
            <div className="text-right"><Dialog.Close asChild><Button>完成</Button></Dialog.Close></div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
