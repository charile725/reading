'use client'
import { Select as CategoryMenu } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { addCategory } from '@/lib/actions'
import { useCategories } from '@/lib/data'
import { cx, inputClass } from './ui'

export function CategorySelect({ value, onChange, className }: { value: string | null; onChange: (id: string | null) => void; className?: string }) {
  const { rows } = useCategories()
  const [adding, setAdding] = useState(false)
  const addingRef = useRef(false)

  if (adding) {
    const finish = (name: string) => {
      addingRef.current = false
      setAdding(false)
      const trimmed = name.trim()
      if (trimmed) onChange((rows.find((c) => c.name === trimmed) ?? addCategory(trimmed)).id)
    }
    return (
      <input
        autoFocus aria-label="新分類名稱" placeholder="新分類名稱，Enter 確認" className={cx(inputClass, 'min-w-0 max-w-full py-1 text-sm', className)}
        onBlur={(e) => finish(e.target.value)}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') { e.preventDefault(); finish(e.currentTarget.value) }
          if (e.key === 'Escape') { e.stopPropagation(); addingRef.current = false; setAdding(false) }
        }}
      />
    )
  }
  return (
    <CategoryMenu.Root
      value={value ?? '__none__'}
      onValueChange={(next) => {
        if (next === '__add__') { addingRef.current = true; setAdding(true) }
        else onChange(next === '__none__' ? null : next)
      }}
    >
      <CategoryMenu.Trigger aria-label="知識分類" className={cx('flex min-h-10 min-w-0 max-w-full items-center justify-between gap-2 rounded-lg border border-line bg-field px-2.5 py-2 text-left text-sm outline-none focus-visible:border-pen', className)}>
        <CategoryMenu.Value asChild><span className="min-w-0 whitespace-normal [overflow-wrap:anywhere]">{rows.find((c) => c.id === value)?.name ?? '未分類'}</span></CategoryMenu.Value>
        <CategoryMenu.Icon asChild><ChevronDown aria-hidden size={14} className="shrink-0 text-mute" /></CategoryMenu.Icon>
      </CategoryMenu.Trigger>
      <CategoryMenu.Portal>
        <CategoryMenu.Content
          position="popper" align="start" sideOffset={4}
          onCloseAutoFocus={(event) => { if (addingRef.current) event.preventDefault() }}
          className="z-50 w-[var(--radix-select-trigger-width)] min-w-[min(14rem,calc(100vw-2rem))] max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-line bg-field shadow-lg"
        >
          <CategoryMenu.Viewport className="max-h-[min(20rem,var(--radix-select-content-available-height))] p-1">
            {[{ id: '__none__', name: '未分類' }, ...rows, { id: '__add__', name: '＋ 新增分類…' }].map((category) => (
              <CategoryMenu.Item key={category.id} value={category.id} className="relative cursor-pointer rounded-md py-2 pr-8 pl-3 text-sm whitespace-normal outline-none data-highlighted:bg-wash [overflow-wrap:anywhere]">
                <CategoryMenu.ItemText>{category.name}</CategoryMenu.ItemText>
                <CategoryMenu.ItemIndicator className="absolute top-3 right-2"><Check aria-hidden size={14} /></CategoryMenu.ItemIndicator>
              </CategoryMenu.Item>
            ))}
          </CategoryMenu.Viewport>
        </CategoryMenu.Content>
      </CategoryMenu.Portal>
    </CategoryMenu.Root>
  )
}
