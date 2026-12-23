import Link from 'next/link'
import { CARD_TYPE } from '@/lib/schema'
import type { Card } from '@/lib/types'

export function CardRows({ cards, books }: { cards: Card[]; books?: Map<string, string[]> }) {
  return (
    <ul className="space-y-3">
      {cards.map((c) => (
        <li key={c.id}>
          <Link prefetch href={`/knowledge/${c.id}`} className="paper-panel group block p-5 transition-colors hover:border-pen">
            <span className="flex items-baseline justify-between gap-3">
              <span className="voice-book min-w-0 font-semibold [overflow-wrap:anywhere] group-hover:text-pen">{c.name}</span>
              <span className="text-xs whitespace-nowrap text-mute">{CARD_TYPE[c.type]}</span>
            </span>
            {c.content && <span className="mt-2 line-clamp-2 text-sm leading-loose text-mute [overflow-wrap:anywhere]">{c.content}</span>}
            {books?.get(c.id) && <span className="voice-book block truncate text-xs text-mute">{books.get(c.id)!.map((t) => `《${t}》`).join('')}</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
}
