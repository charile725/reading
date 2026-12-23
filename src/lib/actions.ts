'use client'
import { engine } from './engine'
import { positionOf } from './position'
import { toast } from './toast'
import type { Book, BookStatus, Capture, CaptureStatus, CaptureType, Card, CardSource, CardType, Category, Reflection, Revision, TableName, Tables } from './types'

const base = () => {
  const now = new Date().toISOString()
  return { id: crypto.randomUUID(), created_at: now, updated_at: now, version: 1 }
}
const now = () => new Date().toISOString()

export function addCategory(name: string): Category {
  const row = { ...base(), name: name.trim() }
  engine.insert('categories', row)
  return row
}

export function addBook(title: string): Book {
  const row: Book = {
    ...base(), title: title.trim(), author: '', category_id: null, status: 'reading', cover_url: '',
    last_position: '', last_activity_at: now(), pre_reason: '', pre_understanding: '', pre_questions: '', deleted_at: null,
  }
  engine.insert('books', row)
  return row
}

export function setBookStatus(book: Book, status: BookStatus) {
  engine.patch('books', book, { status, last_activity_at: now() })
}

export function addCapture(book: Book, input: { content: string; type: CaptureType | null; chapter: string; page: string }): Capture {
  const row: Capture = {
    ...base(), book_id: book.id, content: input.content.trim(), elaboration: '', type: input.type,
    chapter: input.chapter.trim(), page: input.page.trim(), status: 'inbox', merged_into_id: null, deleted_at: null,
  }
  engine.insert('captures', row)
  const position = positionOf(row)
  engine.patch('books', book, { last_activity_at: now(), ...(position && { last_position: position }) })
  return row
}

const STATUS_DONE: Record<CaptureStatus, string> = { kept: '已保留為閱讀筆記', archived: '已封存', inbox: '已移回待整理' }

export function setCaptureStatus(capture: Capture, status: CaptureStatus) {
  const before = capture.status
  engine.patch('captures', capture, { status })
  toast(STATUS_DONE[status], () => engine.patch('captures', { ...capture, status }, { status: before }))
}

/** 只建立從屬關係，兩邊的文字都不改，可以隨時拆開 */
export function mergeCaptures(target: Capture, sources: Capture[], all: Capture[]) {
  const ids = new Set(sources.map((s) => s.id))
  const moved = [...sources, ...all.filter((c) => c.merged_into_id && ids.has(c.merged_into_id))]
  for (const c of moved) engine.patch('captures', c, { merged_into_id: target.id, status: 'kept' })
  toast(`已合併 ${sources.length} 則，原文都保留`, () => {
    for (const c of moved) engine.patch('captures', { ...c, merged_into_id: target.id, status: 'kept' }, { merged_into_id: c.merged_into_id, status: c.status })
  })
}

export function splitCapture(capture: Capture) {
  engine.patch('captures', capture, { merged_into_id: null, status: 'inbox' })
  toast('已拆開，移回待整理')
}

export function addCard(input: { name: string; content: string; type: CardType; category_id: string | null }): Card {
  const row: Card = { ...base(), ...input, name: input.name.trim(), content: input.content.trim(), depth: {}, deleted_at: null }
  engine.insert('knowledge_cards', row)
  return row
}

export function linkSource(cardId: string, from: { capture?: Capture; book_id: string; locator?: string }) {
  const row: CardSource = {
    ...base(), card_id: cardId, book_id: from.book_id, capture_id: from.capture?.id ?? null,
    locator: from.locator?.trim() ?? '', label: '', deleted_at: null,
  }
  engine.insert('card_sources', row)
  // 已經整理成知識卡，就離開收件匣
  if (from.capture?.status === 'inbox') engine.patch('captures', from.capture, { status: 'kept' })
}

export function addReflection(book: Book, chapter: string): Reflection {
  const row: Reflection = {
    ...base(), book_id: book.id, chapter: chapter.trim(), recall_problem: '', recall_ideas: '', recall_reasons: '',
    submitted_at: null, correction: '', deep: {}, deleted_at: null,
  }
  engine.insert('reflections', row)
  engine.patch('books', book, { last_activity_at: now(), ...(row.chapter && { last_position: row.chapter }) })
  return row
}

export type Trashable = 'books' | 'captures' | 'reflections' | 'knowledge_cards'
export function moveToTrash<K extends Trashable>(table: K, row: Tables[K], label: string) {
  engine.patch(table, row, { deleted_at: now() })
  toast(`${label}已移到回收區`, () => restoreFromTrash(table, row))
}
export function restoreFromTrash<K extends Trashable>(table: K, row: Tables[K]) {
  engine.patch(table, { ...row, deleted_at: 'x' } as Tables[K], { deleted_at: null })
}

export function restoreRevision<K extends TableName>(table: K, row: Tables[K], revision: Revision) {
  const before = Object.fromEntries(Object.keys(revision.snapshot).map((k) => [k, (row as Record<string, unknown>)[k]]))
  engine.patch(table, row, revision.snapshot)
  toast('已換回這個版本', () => engine.patch(table, { ...row, ...revision.snapshot }, before))
}
