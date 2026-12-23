export const positionOf = (c: { chapter: string; page: string }) =>
  [c.chapter, c.page && `p.${c.page}`].filter(Boolean).join(' · ')
