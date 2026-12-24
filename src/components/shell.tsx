'use client'
import { useQueryClient } from '@tanstack/react-query'
import { Dialog } from 'radix-ui'
import { BookOpen, Bookmark, Inbox, Layers, PenLine, Search, Settings, X } from 'lucide-react'
import Link from 'next/link'
import { useParams, usePathname } from 'next/navigation'
import { createContext, use, useEffect, useMemo, useState } from 'react'
import { prefetchBook, useBooks, useInbox, useSyncRevision } from '@/lib/data'
import { engine } from '@/lib/engine'
import type { Book } from '@/lib/types'
import { Composer } from './composer'
import { SearchDialog } from './search'
import { cx, Empty, isTyping, Kbd, Select } from './ui'

const ShellContext = createContext({ openCapture: () => {}, openSearch: () => {} })
export const useShell = () => use(ShellContext)

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  const [dialog, setDialog] = useState<'capture' | 'search' | null>(null)
  const actions = useMemo(() => ({ openCapture: () => { if (!focusComposer()) setDialog('capture') }, openSearch: () => setDialog('search') }), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return
      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'k') { e.preventDefault(); setDialog('search'); return }
      if (key !== 'n' || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.altKey || !(isTyping(e.target) || document.querySelector('[role=dialog]'))) { e.preventDefault(); actions.openCapture() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [actions])

  return (
    <ShellContext value={actions}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-60 focus:bg-field focus:px-3 focus:py-2">跳到主要內容</a>
      <div className="md:grid md:min-h-dvh md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Sidebar />
        <div className="min-w-0">
          <MobileTop />
          <main id="main" className={cx('reading-page mx-auto w-full px-5 pt-8 pb-28 md:px-10 md:pt-14 md:pb-20 lg:px-12', path === '/library' ? 'max-w-5xl' : 'max-w-[52rem]')}>{children}</main>
        </div>
      </div>
      <MobileBar />
      <CaptureDialog open={dialog === 'capture'} onClose={() => setDialog(null)} />
      <SearchDialog open={dialog === 'search'} onClose={() => setDialog(null)} />
    </ShellContext>
  )
}

/** 頁面上已經有輸入框（書籍總覽）就直接用它；再疊一個視窗會共用同一份草稿，容易重複儲存 */
function focusComposer() {
  const area = document.querySelector<HTMLTextAreaElement>('#main textarea[data-composer]')
  area?.scrollIntoView({ block: 'center' })
  area?.focus({ preventScroll: true })
  return Boolean(area)
}

/** 畫面閒下來之後，依序把正在讀的書先讀進本機 */
function usePrefetchReading(books: Book[]) {
  const client = useQueryClient()
  const ids = books.filter((b) => b.status === 'reading').slice(0, 6).map((b) => b.id).sort().join(',')
  useEffect(() => {
    if (!ids) return
    let stopped = false
    const timer = setTimeout(async () => { for (const id of ids.split(',')) { if (stopped) return; await prefetchBook(client, id) } }, 1200)
    return () => { stopped = true; clearTimeout(timer) }
  }, [client, ids])
}

const NAV = [
  { href: '/library', label: '書庫', icon: BookOpen, match: ['/library', '/books'] },
  { href: '/inbox', label: '待整理', icon: Inbox, match: ['/inbox'] },
  { href: '/knowledge', label: '知識庫', icon: Layers, match: ['/knowledge'] },
]
const isActive = (path: string, match: string[]) => match.some((m) => path === m || path.startsWith(`${m}/`))

function Sidebar() {
  const path = usePathname()
  const { openSearch, openCapture } = useShell()
  const { rows: books } = useBooks()
  const { inbox } = useInbox()
  usePrefetchReading(books)
  const reading = books.filter((b) => b.status === 'reading').slice(0, 6)
  const item = 'flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm transition-colors'

  return (
    <nav aria-label="主導覽" className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r bg-side px-5 py-9 md:flex">
      <Link href="/library" className="mb-9 flex items-center gap-3 px-2">
        <span className="flex size-10 items-center justify-center rounded-xl border border-pen/20 bg-field text-pen"><BookOpen size={22} strokeWidth={1.4} /></span>
        <span><span className="voice-book block text-2xl font-semibold tracking-[0.2em]">深讀</span><span className="eyebrow block mt-0.5">A LITTLE DEEPER</span></span>
      </Link>
      <button type="button" onClick={openCapture} className={cx(item, 'bg-pen-solid text-white hover:opacity-90')}>
        <PenLine size={16} /> 記筆記 <span className="ml-auto text-[11px] opacity-70">N</span>
      </button>
      <button type="button" onClick={openSearch} className={cx(item, 'mt-2 mb-6 text-mute hover:bg-field hover:text-pen')}>
        <Search size={16} /> 搜尋 <span className="ml-auto"><Kbd>Ctrl K</Kbd></span>
      </button>

      <p className="eyebrow mb-2 px-3">我的閱讀空間</p>
      {NAV.map(({ href, label, icon: Icon, match }) => {
        const active = isActive(path, match)
        return (
          <div key={href}>
            <Link href={href} aria-current={active ? 'page' : undefined} className={cx(item, active ? 'bg-wash font-semibold text-pen' : 'text-mute hover:bg-field hover:text-pen')}>
              <Icon size={16} /> {label}
              {href === '/inbox' && inbox.length > 0 && <span className="ml-auto text-xs text-mute tabular-nums">{inbox.length}</span>}
            </Link>
            {href === '/library' && reading.length > 0 && (
              <ul className="mt-2 mb-4 ml-[1.2rem] border-l pl-2.5">
                {reading.map((b) => (
                  <li key={b.id}>
                    <Link
                      prefetch href={`/books/${b.id}`} aria-current={path.startsWith(`/books/${b.id}`) ? 'page' : undefined}
                      className={cx('voice-book block truncate rounded-md px-2 py-2 text-[13px]', path.startsWith(`/books/${b.id}`) ? 'bg-wash' : 'text-mute hover:bg-wash')}
                    >{b.title}</Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}

      <div className="mt-auto pt-10">
        <div className="mb-6 border-t px-3 pt-5 text-mute">
          <Bookmark size={16} strokeWidth={1.4} className="mb-3 text-pen" />
          <p className="voice-book text-[13px] leading-loose">慢慢讀，深深想。<br />讓讀過的，成為自己的。</p>
        </div>
        <SyncStatus />
        <Link href="/settings" aria-current={path.startsWith('/settings') ? 'page' : undefined} className={cx(item, path.startsWith('/settings') ? 'bg-wash font-semibold text-pen' : 'text-mute hover:bg-field hover:text-pen')}><Settings size={16} /> 設定</Link>
      </div>
    </nav>
  )
}

export function SyncStatus() {
  if (useSyncRevision() < 0) return null
  const s = engine.status()
  const text = {
    saved: '已儲存',
    saving: '儲存中…',
    offline: `連不上資料庫，${s.pending} 筆已存在本機`,
    auth: `資料庫授權已過期，${s.pending} 筆已存在本機`,
    error: `${s.pending} 筆無法儲存：${s.message}`,
  }[s.state]
  const trouble = s.state !== 'saved' && s.state !== 'saving'
  return (
    <div role="status" data-sync={s.state} className={cx('px-2.5 py-1.5 text-xs leading-relaxed', trouble ? 'text-cinnabar' : 'text-mute')}>
      <span aria-hidden className={cx('mr-2 inline-block size-1.5 rounded-full align-middle', trouble ? 'bg-cinnabar' : 'bg-pen/70')} />{text}
      {s.state === 'auth' && <a href="/open" className="ml-2 underline underline-offset-4">重新連線</a>}
      {(s.state === 'offline' || s.state === 'error') && <button type="button" onClick={engine.retry} className="ml-2 underline underline-offset-4">重試</button>}
    </div>
  )
}

function MobileTop() {
  return (
    <div className="flex items-center justify-between border-b bg-side px-5 py-3 md:hidden">
      <Link href="/library" className="voice-book flex items-center gap-2 text-lg font-semibold tracking-[0.2em]"><BookOpen size={20} strokeWidth={1.4} className="text-pen" />深讀</Link>
      <div className="flex items-center">
        <SyncStatus />
        <Link href="/settings" aria-label="設定" className="flex size-10 items-center justify-center text-mute"><Settings size={18} /></Link>
      </div>
    </div>
  )
}

function MobileBar() {
  const path = usePathname()
  const { openCapture, openSearch } = useShell()
  const { inbox } = useInbox()
  const cell = 'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px]'
  const link = ({ href, label, icon: Icon, match }: (typeof NAV)[number]) => (
    <Link key={href} href={href} aria-current={isActive(path, match) ? 'page' : undefined} className={cx(cell, isActive(path, match) ? 'bg-wash font-semibold text-pen' : 'text-mute')}>
      <Icon size={19} />
      <span>{label}{href === '/inbox' && inbox.length > 0 && ` ${inbox.length}`}</span>
    </Link>
  )
  return (
    <nav aria-label="主導覽" className="fixed inset-x-0 bottom-0 z-40 flex border-t bg-side pb-[env(safe-area-inset-bottom)] md:hidden">
      {link(NAV[0]!)}
      {link(NAV[1]!)}
      <button type="button" onClick={openCapture} className={cx(cell, 'text-pen')}>
        <span className="flex h-7 w-11 items-center justify-center rounded-md bg-pen-solid text-white"><PenLine size={17} /></span>
        <span>記筆記</span>
      </button>
      {link(NAV[2]!)}
      <button type="button" onClick={openSearch} className={cx(cell, 'text-mute')}><Search size={19} /><span>搜尋</span></button>
    </nav>
  )
}

export const overlayClass = 'fixed inset-0 z-50 bg-ink/30 backdrop-blur-[3px]'

/** 書籍自動帶入：正在看的書，否則是最近在讀的那本 */
function CaptureDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { rows: books } = useBooks()
  const params = useParams<{ id?: string }>()
  const path = usePathname()
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => { if (open) setPicked(null) }, [open])
  const current = path.startsWith('/books/') ? params.id : undefined
  const choices = [...books].sort((a, b) => Number(b.status === 'reading') - Number(a.status === 'reading'))
  const book = books.find((b) => b.id === (picked ?? current)) ?? choices[0]

  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayClass} />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => { e.preventDefault(); document.querySelector<HTMLTextAreaElement>('[role=dialog] textarea')?.focus() }}
          className="rise fixed inset-x-0 top-0 z-50 mx-auto max-h-dvh w-full max-w-xl overflow-y-auto border-b bg-bg p-4 shadow-xl sm:top-[14vh] sm:rounded-xl sm:border sm:p-5"
        >
          <div className="mb-3 flex items-center gap-2">
            <Dialog.Title className="text-sm font-semibold whitespace-nowrap">記到</Dialog.Title>
            {book && (
              <Select aria-label="書籍" value={book.id} onChange={(e) => setPicked(e.target.value)} className="voice-book min-w-0 flex-1">
                {choices.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
              </Select>
            )}
            <Dialog.Close aria-label="關閉" className="ml-auto flex size-9 items-center justify-center rounded-md text-mute hover:bg-wash"><X size={17} /></Dialog.Close>
          </div>
          {book ? <Composer book={book} autoFocus onSaved={onClose} /> : <Empty>先到書庫新增一本書，就可以開始記筆記。</Empty>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
