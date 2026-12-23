import { expect, test } from 'vitest'
import { SyncEngine, type Row, type Transport } from '@/lib/sync'
test('亂數情境：最後寫的內容一定存進資料庫，且外鍵順序正確', async () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  for (let run = 0; run < 3000; run++) {
    const db = new Map<string, any>(); const map = new Map<string, string>()
    const store = { get length() { return map.size }, key: (i: number) => [...map.keys()][i] ?? null, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) }
    let flaky = true; const down = { data: null, error: { message: '斷線', transient: true } } as const
    const gate = async (fn: () => any) => { await null; const x = flaky ? rnd() : 1; if (x < 0.25) return down; const d = fn(); if (d instanceof Error) return { data: null, error: { message: d.message, transient: false } }; return x < 0.5 ? down : { data: d, error: null } }
    const t: Transport = {
      insert: (_t, rows) => gate(() => { for (const r of rows as any[]) if (r.category_id && !db.has(r.category_id)) return new Error('外鍵'); return rows.filter((r) => !db.has(r.id)).map((r) => { const x = { ...r, version: 1 }; db.set(r.id, x); return x }) }),
      update: (_t, id, v, p: any) => gate(() => { if (p.category_id && !db.has(p.category_id)) return new Error('外鍵'); const c = db.get(id); if (!c || c.version !== v) return null; const x = { ...c, ...p, version: v + 1 }; db.set(id, x); return x }),
      fetch: (_t, ids) => gate(() => ids.flatMap((i) => db.get(i) ?? [])),
      saveRevision: () => gate(() => null),
    }
    let e = new SyncEngine(t, store); const want: Record<string, any> = {}; let n = 0
    for (let step = 0; step < 12; step++) {
      const x = rnd(), ids = Object.keys(want); const id = ids[Math.floor(rnd() * ids.length)]
      const row = () => e.overlay('books', [...db.values()].filter((r) => r.id.startsWith('b')) as any, (r) => r.id === id)[0]!
      if (x < 0.25 || !id) { const b = 'b' + ++n; want[b] = { title: 't' + n, author: '', category_id: null }; e.insert('books', { id: b, version: 1, ...want[b] } as any) }
      else if (x < 0.55) { const v = 'w' + step; want[id].author = v; e.patch('books', row() as any, { author: v }) }
      else if (x < 0.7) { const c = 'c' + ++n; e.insert('categories', { id: c, name: c, version: 1 } as any); want[id].category_id = c; e.patch('books', row() as any, { category_id: c }) }
      else if (x < 0.9) await e.flush()
      else e = new SyncEngine(t, store)
    }
    flaky = false; for (let i = 0; i < 4 && !(await e.flush()); i++);
    expect(e.status(), `第 ${run} 輪`).toEqual({ state: 'saved', pending: 0 })
    for (const [k, v] of Object.entries(want)) expect(db.get(k), `第 ${run} 輪 ${k}`).toMatchObject(v)
  }
}, 40_000)
