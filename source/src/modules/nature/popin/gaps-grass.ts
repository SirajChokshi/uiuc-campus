import { Grid } from '../site.ts';

export const KEEP = 800;
export const LEFT = 600;

export function makeRoom(cells: Map<number, unknown>, ci: number, cj: number, span: number) {
  if (cells.size <= KEEP) return;
  const lo = Grid.key(ci, cj), hi = Grid.key(ci + span - 1, cj + span - 1), row = Grid.key(1, 0) - Grid.key(0, 0);
  for (const k of cells.keys()) {
    if (k >= lo && k <= hi && (k - lo) % row < span) continue;
    cells.delete(k);
    if (cells.size <= LEFT) return;
  }
}
