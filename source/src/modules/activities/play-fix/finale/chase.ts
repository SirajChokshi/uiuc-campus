import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';

export function doublesBack(pts: readonly XZ[], q: XZ, gap = 14) {
  let gone = dist(pts[pts.length - 1], q);
  for (let i = pts.length - 1; i > 0; i--) {
    const a = pts[i], b = pts[i - 1], l = dist(a, b);
    for (let d = 0; d <= l; d += 3) {
      if (gone + d < gap * 2.5) continue;
      const k = l ? d / l : 0;
      if (dist([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], q) < gap) return true;
    }
    gone += l;
  }
  return false;
}

export const startOf = (path: Path, me: XZ, quarry: number) => path.project(me, 0, quarry + 5).s;

export class Wavering<K> {
  private heard = new Set<K>();
  private relays = 0;
  constructor(first: K) { this.heard.add(first); }
  fresh(k: K) { if (this.heard.has(k)) return false; this.heard.add(k); return true; }
  relay(left: number) { return left > 150 && this.relays++ < 2; }
}

export function hideIn(spots: readonly XZ[], from: XZ, rng: () => number) {
  if (spots.length < 3) return spots.length - 1;
  const order = spots.map((p, i) => i).sort((a, b) => dist(spots[a], from) - dist(spots[b], from));
  const far = order.slice(Math.ceil(order.length / 2));
  return far[Math.floor(rng() * far.length)];
}
