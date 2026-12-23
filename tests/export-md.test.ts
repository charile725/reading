import { expect, test } from 'vitest'
import { safeFileName, toMarkdown } from '@/lib/export-md'
import type { Backup } from '@/lib/types'

const at = { created_at: '2026-12-24T01:00:00Z', updated_at: '2026-12-24T01:00:00Z', version: 1, deleted_at: null }

const backup: Backup = {
  format: 'deep-reading-backup', schema: 1, exported_at: at.created_at,
  tables: {
    categories: [{ ...at, id: 'k', name: '策略管理' }],
    books: [
      { ...at, id: 'b', title: '好策略，壞策略', author: 'Rumelt', category_id: 'k', status: 'finished', cover_url: '', last_position: '', last_activity_at: at.created_at, pre_reason: '分辨目標與策略', pre_understanding: '策略就是願景', pre_questions: '' },
      { ...at, id: 'gone', title: '丟掉的書', author: '', category_id: null, status: 'unread', cover_url: '', last_position: '', last_activity_at: at.created_at, pre_reason: '', pre_understanding: '', pre_questions: '', deleted_at: at.created_at },
    ],
    captures: [
      { ...at, id: 'c1', book_id: 'b', content: '第一行\n第二行', elaboration: '重點在取捨', type: 'excerpt', chapter: '第一章', page: '12', status: 'kept', merged_into_id: null },
      { ...at, id: 'c2', book_id: 'b', content: '重複的筆記', elaboration: '', type: null, chapter: '', page: '', status: 'kept', merged_into_id: 'c1' },
    ],
    reflections: [{ ...at, id: 'r', book_id: 'b', chapter: '第一章', recall_problem: '什麼是策略', recall_ideas: '診斷', recall_reasons: '資源有限', submitted_at: at.created_at, correction: '', deep: { mechanism: '集中' } }],
    book_syntheses: [{ ...at, id: 'b', sections: { one_liner: '策略是取捨' }, refs: { problem: [{ kind: 'reflection', id: 'r' }], keep: [{ kind: 'card', id: 'k1' }, { kind: 'capture', id: '不存在' }] } }],
    knowledge_cards: [
      { ...at, id: 'k1', name: '診斷/方針', content: '策略核心', type: 'model', category_id: 'k', depth: { mechanism: '集中資源' } },
      { ...at, id: 'k2', name: '診斷/方針', content: '', type: 'concept', category_id: null, depth: {} },
    ],
    card_sources: [
      { ...at, id: 's1', card_id: 'k1', book_id: 'b', capture_id: 'c1', locator: '', label: '' },
      { ...at, id: 's2', card_id: 'k1', book_id: null, capture_id: null, locator: '', label: '《已刪除的書》某作者 · p.3' },
    ],
    revisions: [{ id: 'v', entity_type: 'knowledge_cards', entity_id: 'k1', snapshot: { content: '舊的理解' }, reason: '', created_at: at.created_at }],
  },
}

test('Markdown 保留來源、關聯、合併筆記與歷史', () => {
  const files = toMarkdown(backup)
  expect(Object.keys(files).sort()).toEqual(['書籍/好策略，壞策略.md', '知識卡/診斷／方針.md', '知識卡/診斷／方針（2）.md'].sort())
  const book = files['書籍/好策略，壞策略.md']!
  for (const s of ['作者: "Rumelt"', '策略就是願景', '策略是取捨', '什麼是策略（章節回憶 第一章）', '- [[診斷／方針]]', '> 第一行\n> 第二行', '我的理解：重點在取捨', '合併的筆記：\n\n重複的筆記', '背後的因果機制是什麼？'])
    expect(book).toContain(s)
  expect(book.match(/重複的筆記/g)).toHaveLength(1)
  const card = files['知識卡/診斷／方針.md']!
  for (const s of ['[[好策略，壞策略]] · 第一章 · p.12', '《已刪除的書》某作者 · p.3', '## 因果機制\n\n集中資源', '舊的理解']) expect(card).toContain(s)
})

test('檔名可用於 Windows 與 Obsidian', () => {
  expect(safeFileName('A/B: "C"?')).toBe('A／B： ＂C＂？')
  expect(safeFileName('結尾有點...')).toBe('結尾有點')
  expect(safeFileName('   ')).toBe('未命名')
})
