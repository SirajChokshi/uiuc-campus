import type { AssetEntry } from '../../../../core/assets.ts';
import type { Model } from '../../model.ts';
import type { Item } from '../../props.ts';

interface Raked { x: number; y: number; z: number; c: number; s: number;   rake?: number; cross?: number }
type Height = (x: number, z: number) => number;

const STEEPEST = 0.4, LEAST = 0.03;

export function rake(o: Raked, half: number, terrain: Height, ground: Height) {
  const dx = o.c * half, dz = -o.s * half;
  const a = terrain(o.x - dx, o.z - dz), b = terrain(o.x + dx, o.z + dz), rise = b - a;
  if (Math.abs(rise) < LEAST || Math.abs(rise) > STEEPEST * 2 * half) return;
  const mid = o.y - terrain(o.x, o.z), ga = ground(o.x - dx, o.z - dz) - a, gb = ground(o.x + dx, o.z + dz) - b;
  if (Math.abs(ga - mid) > 0.06 || Math.abs(gb - mid) > 0.06) return;
  o.rake = rise / (2 * half);
  o.y = (a + b) / 2 + mid;
}

interface Span { hw: number; hd: number; paint: boolean }
const spans = new WeakMap<object, Span>();

export function note(o: object, it: Item, e: AssetEntry) {
  const [w, h, d] = e.scale?.size_m ?? [0, 0, 0];
  const paint = (h < 0.1 && Math.max(w, d) > 1) || /corral/.test(e.id);
  if (paint) spans.set(o, { hw: w * 0.48, hd: d * 0.48, paint });
  else if (it.kind === 'bike_rack' && w >= 1.5) spans.set(o, { hw: w * 0.45, hd: 0, paint });
}

function drape(o: Raked, { hw, hd }: Span, ground: Height) {
  const at = (u: number, v: number) => ground(o.x + u * o.c + v * o.s, o.z - u * o.s + v * o.c);
  const a = at(-hw, -hd), b = at(hw, -hd), c = at(-hw, hd), d = at(hw, hd);
  const rx = (b + d - a - c) / (4 * hw), rz = (c + d - a - b) / (4 * hd);
  if (Math.hypot(rx, rz) > 0.2) return;
  const mid = at(0, 0), p = a + rx * hw + rz * hd, q = b - rx * hw + rz * hd, r = c + rx * hw - rz * hd, t = d - rx * hw - rz * hd;
  const y = Math.max(mid, p, q, r, t);
  if (y - Math.min(mid, p, q, r, t) > 0.05) return;
  if (Math.abs(rx * hw) + Math.abs(rz * hd) < 0.01 || y - o.y > 0.15) return;
  o.rake = rx; o.cross = rz; o.y = y;
}

export function settle(M: Model, copies: readonly (Raked & { owner?: { off?: boolean } })[]) {
  const terrain = (x: number, z: number) => M.t.at(x, z), ground = (x: number, z: number) => M.ground(x, z, -1e9).y;
  for (const o of copies) {
    const q = spans.get(o);
    if (!q || o.owner?.off) continue;
    if (q.paint) drape(o, q, ground); else rake(o, q.hw, terrain, ground);
  }
}
