import type { WorldData } from '../../../../core/data.ts';

export function dropClearedWalls<P extends { id: string }>(data: Pick<WorldData, 'props'>, pieces: readonly P[], cleared: (p: P) => boolean) {
  const gone = new Set<string>(), kept = new Set<string>();
  for (const p of pieces) (cleared(p) ? gone : kept).add(p.id);
  for (const id of kept) gone.delete(id);
  if (gone.size && Array.isArray(data.props)) data.props = data.props.filter((q) => !(q?.points && gone.has(q.id)));
}
