// 把完整備份轉成人看得懂的 Markdown。純函式，不碰網路與畫面。
import { positionOf } from './position'
import { BOOK_STATUS, CAPTURE_TYPE, CARD_TYPE, DEEP_QUESTIONS, DEPTH_FIELDS, PRE_READING, RECALL, SYNTHESIS } from './schema'
import type { Backup, Capture, Card, Ref } from './types'

const FORBIDDEN: Record<string, string> = { '/': '／', '\\': '＼', ':': '：', '*': '＊', '?': '？', '"': '＂', '<': '＜', '>': '＞', '|': '｜', '#': '＃', '^': '＾', '[': '［', ']': '］' }

export function safeFileName(name: string): string {
  const cleaned = name.replace(/[/\\:*?"<>|#^[\]]/g, (c) => FORBIDDEN[c]!).replace(/[\u0000-\u001f]/g, ' ').trim().replace(/\.+$/, '')
  return [...cleaned].slice(0, 80).join('') || '未命名'
}

function uniqueNames(items: { id: string; name: string }[]): Map<string, string> {
  const used = new Set<string>()
  const out = new Map<string, string>()
  for (const { id, name } of items) {
    const stem = safeFileName(name)
    let candidate = stem
    for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${stem}（${n}）`
    used.add(candidate.toLowerCase())
    out.set(id, candidate)
  }
  return out
}

const quote = (s: string) => s.trim().split('\n').map((l) => `> ${l}`).join('\n')
const yaml = (o: Record<string, string | string[]>) =>
  ['---', ...Object.entries(o).filter(([, v]) => v.length).map(([k, v]) => `${k}: ${JSON.stringify(v)}`), '---'].join('\n')
const day = (iso: string) => iso.slice(0, 10)

export function toMarkdown(backup: Backup): Record<string, string> {
  const t = backup.tables
  const books = t.books.filter((b) => !b.deleted_at)
  const cards = t.knowledge_cards.filter((c) => !c.deleted_at)
  const captures = t.captures.filter((c) => !c.deleted_at)
  const reflections = t.reflections.filter((r) => !r.deleted_at && r.submitted_at)
  const sources = t.card_sources.filter((s) => !s.deleted_at)
  const bookFile = uniqueNames(books.map((b) => ({ id: b.id, name: b.title })))
  const cardFile = uniqueNames(cards.map((c) => ({ id: c.id, name: c.name })))
  const category = new Map(t.categories.map((c) => [c.id, c.name]))
  const captureById = new Map(captures.map((c) => [c.id, c]))
  const cardById = new Map(cards.map((c) => [c.id, c]))
  const reflectionById = new Map(reflections.map((r) => [r.id, r]))
  const cardLink = (c: Card) => `[[${cardFile.get(c.id)}]]`

  const captureBlock = (c: Capture): string => {
    const meta = [c.type && CAPTURE_TYPE[c.type]?.label, positionOf(c), day(c.created_at), c.status === 'archived' && '已封存'].filter(Boolean).join(' · ')
    const linked = sources.filter((s) => s.capture_id === c.id).map((s) => cardById.get(s.card_id)).filter((x) => x !== undefined)
    return [
      c.type === 'excerpt' ? quote(c.content) : c.content.trim(),
      c.elaboration.trim() && `我的理解：${c.elaboration.trim()}`,
      `*${meta}*${linked.length ? ` → ${linked.map(cardLink).join('、')}` : ''}`,
      ...captures.filter((m) => m.merged_into_id === c.id).map((m) => `合併的筆記：\n\n${captureBlock(m)}`),
    ].filter(Boolean).join('\n\n')
  }

  const refLine = (ref: Ref, pick?: (typeof SYNTHESIS)[number]['fields'][number]['reflectionText']): string => {
    if (ref.kind === 'card') { const c = cardById.get(ref.id); return c ? `- ${cardLink(c)}` : '' }
    if (ref.kind === 'capture') {
      const c = captureById.get(ref.id)
      return c ? `- ${c.content.trim().replace(/\n+/g, ' ')}${positionOf(c) ? `（${positionOf(c)}）` : ''}` : ''
    }
    const r = reflectionById.get(ref.id)
    return r ? `- ${(pick?.(r) ?? '').trim().replace(/\n+/g, ' ')}（章節回憶 ${r.chapter}）` : ''
  }

  const files: Record<string, string> = {}

  for (const b of books) {
    const out: string[] = [
      yaml({ id: b.id, 類型: '書籍', 作者: b.author, 分類: category.get(b.category_id ?? '') ?? '', 狀態: BOOK_STATUS[b.status], 建立: day(b.created_at) }),
      `# ${b.title}`,
    ]
    const pre = PRE_READING.filter((p) => b[p.key].trim())
    if (pre.length) out.push('## 閱讀前的想法', ...pre.map((p) => `**${p.label}**\n\n${b[p.key].trim()}`))

    const s = t.book_syntheses.find((x) => x.id === b.id)
    const groups = SYNTHESIS.map((g) => ({
      title: g.title,
      body: g.fields.flatMap((f) => {
        const text = f.key === 'before' ? [b.pre_understanding, s?.sections.before].filter((x) => x?.trim()).join('\n\n') : s?.sections[f.key]?.trim()
        const refs = (s?.refs[f.key] ?? []).map((r) => refLine(r, f.reflectionText)).filter(Boolean).join('\n')
        return text || refs ? [`**${f.label}**`, text, refs].filter((x): x is string => Boolean(x)) : []
      }),
    })).filter((g) => g.body.length)
    if (groups.length) out.push('## 全書整合', ...groups.flatMap((g) => [`### ${g.title}`, ...g.body]))

    const own = new Set(sources.filter((x) => x.book_id === b.id).map((x) => x.card_id))
    const ownCards = cards.filter((c) => own.has(c.id))
    if (ownCards.length) out.push('## 核心知識', ownCards.map((c) => `- ${cardLink(c)}（${CARD_TYPE[c.type]}）`).join('\n'))

    const chapters = reflections.filter((r) => r.book_id === b.id)
    if (chapters.length) out.push('## 章節理解', ...chapters.flatMap((r) => [
      `### ${r.chapter || '未命名段落'}（${day(r.submitted_at!)}）`,
      ...RECALL.map((q) => `**${q.label}**\n\n${r[q.key].trim()}`),
      ...(r.correction.trim() ? [`**對照筆記後的修正**\n\n${r.correction.trim()}`] : []),
      ...Object.entries(r.deep).map(([k, v]) => `**${DEEP_QUESTIONS[k] ?? k}**\n\n${v.trim()}`),
    ]))

    const notes = captures.filter((c) => c.book_id === b.id && !(c.merged_into_id && captureById.has(c.merged_into_id)))
    if (notes.length) out.push('## 閱讀筆記', notes.map(captureBlock).join('\n\n---\n\n'))
    files[`書籍/${bookFile.get(b.id)}.md`] = out.join('\n\n') + '\n'
  }

  for (const c of cards) {
    const mine = sources.filter((s) => s.card_id === c.id)
    const out: string[] = [
      yaml({ id: c.id, 類型: CARD_TYPE[c.type], 分類: category.get(c.category_id ?? '') ?? '', 建立: day(c.created_at), 更新: day(c.updated_at) }),
      `# ${c.name}`,
    ]
    if (c.content.trim()) out.push(c.content.trim())
    for (const [k, v] of Object.entries(c.depth)) if (v.trim()) out.push(`## ${DEPTH_FIELDS[k] ?? k}`, v.trim())
    if (mine.length) out.push('## 來源', ...mine.map((s) => {
      const capture = captureById.get(s.capture_id ?? '')
      const where = s.label || [bookFile.has(s.book_id ?? '') ? `[[${bookFile.get(s.book_id!)}]]` : '（來源在回收區）', s.locator || (capture && positionOf(capture))].filter(Boolean).join(' · ')
      return capture ? `${where}\n\n${quote(capture.content)}` : where
    }))
    const history = t.revisions.filter((r) => r.entity_id === c.id).sort((a, b) => a.created_at.localeCompare(b.created_at))
    if (history.length) out.push('## 修改歷史', ...history.map((r) =>
      `### ${day(r.created_at)} 之前的版本${r.reason ? `（${r.reason}）` : ''}\n\n${quote(String(r.snapshot.content ?? '') || '（空白）')}`))
    files[`知識卡/${cardFile.get(c.id)}.md`] = out.join('\n\n') + '\n'
  }
  return files
}
