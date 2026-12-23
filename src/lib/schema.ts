// 所有「欄位長什麼樣」的定義集中在這裡，畫面、匯出共用同一份。
import type { BookStatus, Capture, CaptureType, Card, CardType, Reflection } from './types'

export const BOOK_STATUS: Record<BookStatus, string> = {
  reading: '閱讀中', unread: '未讀', paused: '暫停', finished: '已閱讀',
}

export const CAPTURE_TYPE: Record<CaptureType, { label: string; hint: string }> = {
  excerpt: { label: '原文摘錄', hint: '作者的重要論述' },
  core: { label: '核心知識', hint: '重要概念、理論與模型' },
  insight: { label: '個人洞察', hint: '自己產生的想法' },
  question: { label: '疑問', hint: '尚未理解或需要研究' },
  critique: { label: '批判反駁', hint: '漏洞、反例與不同觀點' },
  application: { label: '實務應用', hint: '與事業或決策的連結' },
}
export const CAPTURE_TYPES = Object.keys(CAPTURE_TYPE) as CaptureType[]

export const CARD_TYPE: Record<CardType, string> = {
  concept: '概念', theory: '理論', model: '思考模型', principle: '決策原則',
  evidence: '研究證據', case: '案例', counterexample: '反例', question: '研究問題',
}
export const CARD_TYPES = Object.keys(CARD_TYPE) as CardType[]

export const PRE_READING = [
  { key: 'pre_reason', label: '為什麼我要閱讀這本書？' },
  { key: 'pre_understanding', label: '我目前對這個主題有什麼理解？' },
  { key: 'pre_questions', label: '我希望解決哪些問題？' },
] as const

export const RECALL = [
  { key: 'recall_problem', label: '這個章節主要在解決什麼問題？' },
  { key: 'recall_ideas', label: '我記得哪些重要思想或概念？' },
  { key: 'recall_reasons', label: '這些思想為什麼成立？' },
] as const

export const DEEP_QUESTIONS: Record<string, string> = {
  mechanism: '背後的因果機制是什麼？',
  conditions: '需要哪些成立條件？',
  counterexamples: '是否存在反例？',
  relations: '與其他知識有什麼關係？',
  applications: '可以應用在哪些情境？',
}

export const DEPTH_FIELDS: Record<string, string> = {
  definition: '定義',
  principle: '核心原理',
  mechanism: '因果機制',
  conditions: '成立條件',
  scenarios: '適用情境',
  failure: '失效條件',
  evidence: '支持證據',
  counterexamples: '反例',
  application: '實務應用',
  open_questions: '待研究問題',
  method: '研究方法與樣本',
  finding: '主要發現',
  limits: '證據限制',
  background: '背景',
  events: '經過與結果',
  alternatives: '其他可能解釋',
  lesson: '可以學到什麼',
  target: '反駁的主張',
  why_matters: '為什麼重要',
  hypothesis: '目前的假設',
  needed: '需要哪些證據',
  conclusion: '目前的結論',
}

/** 各類型建議的深度欄位。已經填過的欄位即使改了類型也會照常顯示。 */
export const DEPTH_BY_TYPE: Record<CardType, string[]> = {
  concept: ['definition', 'principle', 'conditions', 'scenarios', 'counterexamples', 'application', 'open_questions'],
  theory: ['definition', 'principle', 'mechanism', 'conditions', 'scenarios', 'failure', 'evidence', 'counterexamples', 'application', 'open_questions'],
  model: ['principle', 'mechanism', 'conditions', 'scenarios', 'failure', 'evidence', 'application', 'open_questions'],
  principle: ['mechanism', 'conditions', 'scenarios', 'failure', 'counterexamples', 'application'],
  evidence: ['method', 'finding', 'limits', 'alternatives', 'open_questions'],
  case: ['background', 'events', 'alternatives', 'lesson'],
  counterexample: ['target', 'events', 'conditions', 'alternatives'],
  question: ['why_matters', 'hypothesis', 'needed', 'conclusion'],
}

type Pools = { captures: Capture[]; cards: Card[]; reflections: Reflection[] }
export type Material = { kind: 'capture' | 'card' | 'reflection'; id: string; text: string; note: string }

const caps = (p: Pools, ...types: CaptureType[]): Material[] =>
  p.captures.filter((c) => c.type && types.includes(c.type))
    .map((c) => ({ kind: 'capture', id: c.id, text: c.content, note: CAPTURE_TYPE[c.type!].label }))
const cards = (p: Pools, ...types: CardType[]): Material[] =>
  p.cards.filter((c) => !types.length || types.includes(c.type))
    .map((c) => ({ kind: 'card', id: c.id, text: c.name, note: CARD_TYPE[c.type] }))
const recalls = (p: Pools, pick: (r: Reflection) => string): Material[] =>
  p.reflections.filter((r) => r.submitted_at && pick(r).trim())
    .map((r) => ({ kind: 'reflection', id: r.id, text: pick(r), note: `章節回憶 ${r.chapter}` }))

export type SynthesisField = {
  key: string
  label: string
  /** 可引用的既有素材 */
  from?: (p: Pools) => Material[]
  /** 章節回憶被引用時，要顯示哪一段文字 */
  reflectionText?: (r: Reflection) => string
}

const field = (key: string, label: string, from?: SynthesisField['from'], reflectionText?: SynthesisField['reflectionText']): SynthesisField =>
  ({ key, label, from, reflectionText })

const problem = (r: Reflection) => r.recall_problem
const ideas = (r: Reflection) => r.recall_ideas
const correction = (r: Reflection) => r.correction
const conditions = (r: Reflection) => r.deep.conditions ?? ''
const deepApplications = (r: Reflection) => r.deep.applications ?? ''

export const SYNTHESIS: { title: string; fields: SynthesisField[] }[] = [
  {
    title: '核心內容',
    fields: [
      field('problem', '本書試圖解決的核心問題', (p) => recalls(p, problem), problem),
      field('one_liner', '一句話總結'),
      field('arguments', '最重要的三至五項論點', (p) => [...recalls(p, ideas), ...caps(p, 'core', 'excerpt')], ideas),
      field('structure', '全書的邏輯與知識架構', (p) => recalls(p, problem), problem),
      field('models', '最重要的理論與思考模型', (p) => [...cards(p, 'theory', 'model', 'concept', 'principle'), ...caps(p, 'core')]),
    ],
  },
  {
    title: '理論價值',
    fields: [
      field('originality', '原創性思想', (p) => caps(p, 'core', 'insight')),
      field('standing', '歷史及學術地位'),
      field('contribution', '對相關領域的理論貢獻', (p) => cards(p, 'theory', 'model')),
      field('business_value', '對商業實務的價值', (p) => caps(p, 'application')),
    ],
  },
  {
    title: '批判性評估',
    fields: [
      field('evidence_quality', '證據品質', (p) => [...cards(p, 'evidence', 'case'), ...caps(p, 'critique')]),
      field('flaws', '理論缺陷', (p) => caps(p, 'critique')),
      field('assumptions', '隱含假設', (p) => caps(p, 'critique')),
      field('era_limits', '時代限制', (p) => caps(p, 'critique')),
      field('boundaries', '適用邊界', (p) => [...recalls(p, conditions), ...caps(p, 'critique')], conditions),
      field('counterviews', '反方觀點', (p) => [...cards(p, 'counterexample'), ...caps(p, 'critique')]),
      field('unresolved', '尚未解決的問題', (p) => [...cards(p, 'question'), ...caps(p, 'question')]),
    ],
  },
  {
    title: '認知更新',
    fields: [
      field('before', '閱讀前相信什麼？'),
      field('after', '閱讀後如何理解？', (p) => recalls(p, correction), correction),
      field('changed', '哪些認知被改變？', (p) => [...recalls(p, correction), ...caps(p, 'insight')], correction),
      field('reinforced', '哪些既有認知獲得強化？', (p) => caps(p, 'insight')),
      field('uncertain', '哪些問題仍然不確定？', (p) => [...cards(p, 'question'), ...caps(p, 'question')]),
    ],
  },
  {
    title: '實務價值',
    fields: [
      field('keep', '最值得長期保留的知識', (p) => cards(p)),
      field('decisions', '可以改善的決策', (p) => [...recalls(p, deepApplications), ...caps(p, 'application')], deepApplications),
      field('actions', '應該開始、停止或調整的行動', (p) => caps(p, 'application')),
      field('hypotheses', '需要進一步驗證的假設', (p) => [...caps(p, 'application', 'question'), ...cards(p, 'question')]),
    ],
  },
]

/** 研究問題在填寫「目前的結論」之前都算待解決 */
export const isOpenQuestion = (c: Pick<Card, 'type' | 'depth'>) => c.type === 'question' && !c.depth.conclusion?.trim()

export const DEFAULT_CATEGORIES = [
  '策略管理', '管理經濟學', '財務管理', '營運管理', '行銷管理', '決策科學', '行為經濟學',
  '賽局理論與商業談判', '商業模式與競爭優勢', '產業分析與市場研究', '哲學、邏輯與批判性思考',
]
