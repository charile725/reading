'use client'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useState } from 'react'
import { Button, Empty, PageTitle, Section, shortDate } from '@/components/ui'
import { engine } from '@/lib/engine'
import { supabase } from '@/lib/supabase'
import { toast } from '@/lib/toast'
import type { Trashable } from '@/lib/actions'

type Item = { id: string; label: string; deleted_at: string }
const KINDS: { table: Trashable; title: string; label: string; note?: string }[] = [
  { table: 'books', title: '書籍', label: 'title', note: '永久刪除書籍會一併刪除它的筆記、章節回憶與全書整合。知識卡會留下，出處改存成文字。' },
  { table: 'captures', title: '筆記', label: 'content' },
  { table: 'knowledge_cards', title: '知識卡', label: 'name' },
  { table: 'reflections', title: '章節回憶', label: 'chapter' },
]

export default function TrashPage() {
  const client = useQueryClient()
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { data, isPending, error } = useQuery({
    queryKey: ['trash'],
    staleTime: 0,
    queryFn: async () => {
      await engine.flush()
      return Promise.all(KINDS.map(async ({ table, label }) => {
        const { data, error } = await supabase.from(table).select(`id, deleted_at, label:${label}`).not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(200)
        if (error) throw new Error(error.message)
        return data as unknown as Item[]
      }))
    },
  })

  const act = async (table: Trashable, item: Item, purge: boolean) => {
    setBusy(true)
    const q = purge ? supabase.from(table).delete() : supabase.from(table).update({ deleted_at: null })
    const { error } = await q.eq('id', item.id)
    setBusy(false); setConfirming(null)
    if (error) { toast(`沒有成功：${error.message}`); return }
    if (purge && table === 'books') { engine.forgetAll('captures'); engine.forgetAll('reflections'); engine.forgetAll('card_sources') }
    if (purge && table === 'captures') engine.forgetAll('card_sources')
    engine.forget(table, item.id)
    await client.invalidateQueries()
    toast(purge ? '已永久刪除' : '已還原')
  }

  return (
    <>
      <PageTitle aside={<Link href="/settings" className="text-sm text-pen underline underline-offset-4">回設定</Link>}>回收區</PageTitle>
      {error ? <Empty>讀不到回收區，請確認連線。</Empty> : isPending ? <Empty>讀取中…</Empty> : data.every((l) => !l.length) && <Empty>回收區是空的。</Empty>}
      {data?.map((items, i) => {
        const kind = KINDS[i]!
        return items.length > 0 && (
          <Section key={kind.table} title={kind.title}>
            {kind.note && <p className="mb-1 text-xs text-mute">{kind.note}</p>}
            <ul className="divide-y">
              {items.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-3 py-2">
                  <span className="line-clamp-2 min-w-40 flex-1 text-sm">{item.label || '（未命名）'}<span className="ml-2 text-xs text-mute">{shortDate(item.deleted_at)} 刪除</span></span>
                  {confirming === item.id ? (
                    <span className="flex items-center gap-1 text-sm">無法復原，確定？
                      <Button kind="text" disabled={busy} onClick={() => setConfirming(null)}>取消</Button>
                      <Button kind="danger" disabled={busy} onClick={() => act(kind.table, item, true)}>永久刪除</Button>
                    </span>
                  ) : (
                    <span className="flex gap-1">
                      <Button kind="text" className="text-pen" disabled={busy} onClick={() => act(kind.table, item, false)}>還原</Button>
                      <Button kind="text" disabled={busy} onClick={() => setConfirming(item.id)}>永久刪除</Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Section>
        )
      })}
    </>
  )
}
