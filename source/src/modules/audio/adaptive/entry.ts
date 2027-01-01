
interface Entry { category?: string; subcategory?: string; tags?: string[]; extra?: Record<string, unknown> | null }

export const isScoreEntry = (e: Entry) =>
  (e.category === undefined || e.category === 'audio') && ((!!e.extra?.score && typeof e.extra.score === 'object') || e.subcategory === 'score' || (Array.isArray(e.tags) && e.tags.includes('score')));
