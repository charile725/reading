'use client'
import { QueryCache, QueryClient, useQueryClient } from '@tanstack/react-query'
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { createStore, del, get, set, type UseStore } from 'idb-keyval'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { writeBack } from '@/lib/data'
import { engine } from '@/lib/engine'
import { reauthorize } from '@/lib/reauthorize'
import { supabase } from '@/lib/supabase'
import { toast, toastStore } from '@/lib/toast'

// 計時器上限約 24.8 天，超過會溢位成立即觸發
const KEEP = 20 * 24 * 60 * 60 * 1000
let store: UseStore | undefined
const idb = () => (store ??= createStore('deep-reading', 'cache'))

// 讀取快取放 IndexedDB：開啟時先顯示上次的內容，再向資料庫更新
const persister = createAsyncStoragePersister({
  key: 'queries',
  storage: typeof window === 'undefined' ? undefined : {
    getItem: async (k) => (await get<string>(k, idb())) ?? null,
    setItem: (k, v) => set(k, v, idb()),
    removeItem: (k) => del(k, idb()),
  },
})

export async function clearLocalCache(client: QueryClient) {
  client.clear()
  await persister.removeClient()
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({
    queryCache: new QueryCache({
      onError: (_e, query) => { if (query.state.data !== undefined) toast('暫時連不上資料庫，目前顯示的是上次的內容') },
    }),
    defaultOptions: { queries: { staleTime: 60_000, gcTime: KEEP, retry: 2 } },
  }))
  return (
    <PersistQueryClientProvider
      client={client}
      // 快取只用來先有畫面；每次開啟都向資料庫更新，其他裝置的變更才會出現
      onSuccess={() => client.invalidateQueries()}
      persistOptions={{
        persister, maxAge: KEEP, buster: 'v1',
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === 'success' && !['search', 'revisions', 'trash'].includes(String(q.queryKey[0])),
        },
      }}
    >
      <Background />
      {children}
      <Toasts />
    </PersistQueryClientProvider>
  )
}

function Background() {
  const client = useQueryClient()
  useEffect(() => {
    engine.onConflict = () => toast('這段內容在其他裝置也改過。已採用現在的版本，另一版收進修改歷史')
    engine.onSaved = (table, row) => writeBack(client, table, row)
    engine.onExternalSync = () => void client.invalidateQueries()
    const onStorage = (e: StorageEvent) => engine.handleStorage(e.key)
    const onOnline = () => void engine.flush()
    const onVisible = () => { if (document.visibilityState === 'hidden' || engine.status().pending) void engine.flush() }
    window.addEventListener('storage', onStorage)
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    // 授權失效時，讀取不會出錯，只會讀到空的，看起來像資料不見了，所以每次開啟都先確認
    void supabase.auth.getUser().then(async ({ error }) => {
      if (!error || !error.status || error.status >= 500) return // 有效，或只是暫時連不上
      if (await reauthorize()) { await engine.flush(); await client.invalidateQueries() }
    })
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') window.location.reload() })
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      data.subscription.unsubscribe()
    }
  }, [client])
  return null
}

const none: never[] = []
function Toasts() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.get, () => none)
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-60 flex flex-col items-center gap-2 px-4 md:bottom-6">
      {toasts.map((t) => (
        <div key={t.id} className="rise pointer-events-auto flex items-center gap-4 rounded-lg bg-ink px-4 py-2 text-sm text-bg shadow-lg">
          <span>{t.text}</span>
          {t.undo && (
            <button type="button" className="font-semibold underline underline-offset-4" onClick={() => { t.undo?.(); toastStore.dismiss(t.id) }}>復原</button>
          )}
        </div>
      ))}
    </div>
  )
}
