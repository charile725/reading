'use client'
import { useState } from 'react'
import { restoreRevision } from '@/lib/actions'
import { useRevisions } from '@/lib/data'
import type { TableName, Tables } from '@/lib/types'
import { Button, Empty, fullDate } from './ui'

function flatten(snapshot: Record<string, unknown>, labels: Record<string, string>): [string, string][] {
  return Object.entries(snapshot).flatMap(([k, v]) => {
    if (typeof v === 'string') return labels[k] && v.trim() ? [[labels[k], v] as [string, string]] : []
    if (v && typeof v === 'object') {
      return Object.entries(v).flatMap(([ik, iv]) => (typeof iv === 'string' && iv.trim() ? [[labels[ik] ?? ik, iv] as [string, string]] : []))
    }
    return []
  })
}

/** 修改歷史由資料庫自動記錄。展開時才讀取。 */
export function History<K extends TableName>({ table, row, labels, startOpen = false }: { table: K; row: Tables[K]; labels: Record<string, string>; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen)
  const { data, isPending, error } = useRevisions(row.id, open)
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="mt-9 text-sm">
      <summary className="inline-block text-[13px] font-semibold tracking-wider text-mute hover:text-pen">{open ? '收起修改歷史' : '修改歷史'}</summary>
      {open && (
        <div className="mt-2">
          {error ? <Empty>讀不到修改歷史，請確認連線。</Empty> : isPending ? <Empty>讀取中…</Empty> : !data?.length && <Empty>還沒有較早的版本。內容修改後會自動保留。</Empty>}
          <ol className="divide-y">
            {data?.map((r) => (
              <li key={r.id} className="py-3">
                <div className="flex items-center justify-between gap-3 text-xs text-mute">
                  <span>{fullDate(r.created_at)} 之前{r.reason && `，${r.reason}`}</span>
                  <Button kind="text" onClick={() => restoreRevision(table, row, r)}>換回這個版本</Button>
                </div>
                {flatten(r.snapshot, labels).map(([label, text]) => (
                  <div key={label} className="mt-1"><span className="text-xs text-mute">{label}</span><p className="whitespace-pre-wrap">{text}</p></div>
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
    </details>
  )
}
