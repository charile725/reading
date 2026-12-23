export type Base = { id: string; created_at: string; updated_at: string; version: number }

export type BookStatus = 'unread' | 'reading' | 'finished' | 'paused'
export type CaptureType = 'excerpt' | 'core' | 'insight' | 'question' | 'critique' | 'application'
export type CaptureStatus = 'inbox' | 'kept' | 'archived'
export type CardType =
  | 'concept' | 'theory' | 'model' | 'principle' | 'evidence' | 'case' | 'counterexample' | 'question'
export type RefKind = 'capture' | 'card' | 'reflection'
export type Ref = { kind: RefKind; id: string }

export type Category = Base & { name: string }

export type Book = Base & {
  title: string
  author: string
  category_id: string | null
  status: BookStatus
  cover_url: string
  last_position: string
  last_activity_at: string
  pre_reason: string
  pre_understanding: string
  pre_questions: string
  deleted_at: string | null
}

export type Capture = Base & {
  book_id: string
  content: string
  elaboration: string
  type: CaptureType | null
  chapter: string
  page: string
  status: CaptureStatus
  merged_into_id: string | null
  deleted_at: string | null
}

export type Reflection = Base & {
  book_id: string
  chapter: string
  recall_problem: string
  recall_ideas: string
  recall_reasons: string
  submitted_at: string | null
  correction: string
  deep: Record<string, string>
  deleted_at: string | null
}

export type Synthesis = Base & {
  sections: Record<string, string>
  refs: Record<string, Ref[]>
}

export type Card = Base & {
  name: string
  content: string
  type: CardType
  category_id: string | null
  depth: Record<string, string>
  deleted_at: string | null
}

export type CardSource = Base & {
  card_id: string
  book_id: string | null
  capture_id: string | null
  locator: string
  label: string
  deleted_at: string | null
}

export type Revision = {
  id: string
  entity_type: string
  entity_id: string
  snapshot: Record<string, unknown>
  reason: string
  created_at: string
}

export type Tables = {
  categories: Category
  books: Book
  captures: Capture
  reflections: Reflection
  book_syntheses: Synthesis
  knowledge_cards: Card
  card_sources: CardSource
}
export type TableName = keyof Tables

export type Backup = {
  format: 'deep-reading-backup'
  schema: number
  exported_at: string
  tables: { [K in TableName]: Tables[K][] } & { revisions: Revision[] }
}
