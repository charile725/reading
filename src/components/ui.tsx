'use client'
import { DropdownMenu } from 'radix-ui'
import { ChevronRight, Ellipsis } from 'lucide-react'
import { useRef, useState, type ComponentProps, type ReactNode } from 'react'

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')
export { cx }

export function Button({ kind = 'plain', className, ...props }: ComponentProps<'button'> & { kind?: 'solid' | 'plain' | 'text' | 'danger' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex min-h-10 items-center justify-center gap-2 rounded-lg text-sm transition-colors disabled:opacity-45',
        kind === 'solid' && 'bg-pen-solid px-4 text-white hover:opacity-90',
        kind === 'plain' && 'border border-line bg-field px-3 hover:border-mute',
        kind === 'text' && 'px-2 text-mute hover:bg-wash hover:text-pen',
        kind === 'danger' && 'border border-line bg-field px-3 text-cinnabar hover:border-cinnabar',
        className,
      )}
    />
  )
}

export function Chip({ active, className, ...props }: ComponentProps<'button'> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...props}
      className={cx(
        'min-h-9 rounded-lg px-3 text-[13px] whitespace-nowrap transition-colors',
        active ? 'bg-wash font-semibold text-pen' : 'text-mute hover:bg-wash hover:text-pen',
        className,
      )}
    />
  )
}

export const inputClass =
  'w-full rounded-lg border border-line bg-field px-3.5 py-2.5 text-base outline-none transition-colors focus:border-pen focus:ring-2 focus:ring-pen/10'

export function Select({ className, ...props }: ComponentProps<'select'>) {
  return <select {...props} className={cx('min-h-10 max-w-full rounded-lg border border-line bg-field px-2.5 text-sm outline-none focus:border-pen', className)} />
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b pb-6">
      <h1 className="voice-book text-[28px] font-semibold tracking-wider">{children}</h1>
      {aside}
    </header>
  )
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="reading-section first:mt-0">
      <div className="mb-4 flex min-h-8 items-baseline justify-between gap-3 border-b pb-2">
        <h2 className="voice-book text-[15px] font-semibold tracking-wider">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** 清單裡可收合的一列：標題在左、數量在右，預設收合。放在同一個 paper-panel 裡，樣子才會一致 */
export function FoldRow({ title, count, children }: { title: string; count: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="border-t first:border-t-0">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-14 w-full items-center gap-3 px-5 text-left">
          <ChevronRight aria-hidden size={15} className={cx('shrink-0 text-mute transition-transform', open && 'rotate-90')} />
          <span className="voice-book text-[15px] font-semibold tracking-wider">{title}</span>
          <span className="ml-auto text-[13px] text-mute">{count}</span>
        </button>
      </h2>
      {open && <div className="px-5 pb-5 sm:pl-[47px]">{children}</div>}
    </section>
  )
}

/** 題目：加上底色，和下面的作答分得開 */
export function Question({ children }: { children: ReactNode }) {
  return <p className="mb-2 rounded-md bg-wash px-3 py-1.5 text-sm font-semibold">{children}</p>
}

/** 就地改名：Enter 或離開欄位儲存，Esc 取消；清空視為不改 */
export function RenameInput({ value, label, onDone, className }: { value: string; label: string; onDone: (next: string | null) => void; className?: string }) {
  const cancelled = useRef(false)
  return (
    <input
      autoFocus aria-label={label} defaultValue={value} className={cx(inputClass, className)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={(e) => { const next = e.currentTarget.value.trim(); onDone(cancelled.current || !next || next === value ? null : next) }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') { e.stopPropagation(); cancelled.current = true }
        if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.currentTarget.blur() }
      }}
    />
  )
}

/** 預設狀態只在第一次決定，之後由使用者控制，不會在編輯途中自己收合 */
export function Disclosure({ defaultOpen, summary, className, children }: { defaultOpen: boolean; summary: ReactNode; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className={className}>
      <summary className="flex min-h-9 items-center gap-2 rounded-md hover:text-pen">
        <div className="flex flex-1 items-center gap-2">{summary}</div>
        <ChevronRight aria-hidden size={15} className={cx('shrink-0 text-mute transition-transform', open && 'rotate-90')} />
      </summary>
      {children}
    </details>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg bg-side/60 px-4 py-5 text-sm leading-loose text-mute">{children}</p>
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-line bg-field px-1.5 py-px font-sans text-[11px] text-mute">{children}</kbd>
}

/** movesFocus：選了之後游標會移到別的欄位，選單關閉時不要把它搶回來 */
export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; movesFocus?: boolean } | false | null | undefined

const menuButton = 'inline-flex size-9 items-center justify-center rounded-md text-mute hover:bg-wash hover:text-pen'

/** 清單裡每一列都有選單，所以第一次打開時才掛載真正的選單元件 */
export function Menu({ label, items }: { label: string; items: () => MenuItem[] }) {
  const [used, setUsed] = useState(false)
  const movesFocus = useRef(false)
  if (!used) {
    return <button type="button" aria-label={label} aria-haspopup="menu" aria-expanded={false} onClick={() => setUsed(true)} className={menuButton}><Ellipsis size={17} /></button>
  }
  return (
    <DropdownMenu.Root modal={false} defaultOpen>
      <DropdownMenu.Trigger asChild>
        <button type="button" aria-label={label} className={menuButton}><Ellipsis size={17} /></button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={4} onCloseAutoFocus={(e) => { if (movesFocus.current) e.preventDefault(); movesFocus.current = false }} className="rise z-50 min-w-44 rounded-lg border border-line bg-field p-1 shadow-lg">
          {items().filter((i) => !!i).map((i) => (
            <DropdownMenu.Item
              key={i.label}
              onSelect={() => { movesFocus.current = Boolean(i.movesFocus); i.onSelect() }}
              className={cx('cursor-pointer rounded-md px-3 py-1.5 text-sm outline-none data-highlighted:bg-wash', i.danger ? 'text-cinnabar' : 'data-highlighted:text-pen')}
            >
              {i.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.closest('[role="combobox"],[role="listbox"]') !== null)

export const shortDate = (iso: string) => {
  const d = new Date(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('zh-TW', sameYear ? { month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'numeric', day: 'numeric' })
}
export const fullDate = (iso: string) => new Date(iso).toLocaleString('zh-TW', { dateStyle: 'medium', timeStyle: 'short' })
