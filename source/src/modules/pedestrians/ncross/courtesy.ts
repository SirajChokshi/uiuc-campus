import type { WEdge, WNode } from '../network.ts';
import type { Rolling } from '../reactions/host.ts';
import { dist } from '../util.ts';

const WILLING = 3.5;
const MINDED = 7.5;

interface Way { x: number; z: number; ux: number; uz: number; len: number }
const ways = new WeakMap<WEdge, Way | null>();
const atCurb = (n: WNode) => n.edges.some((o) => o.kind !== 'crossing');

function wayFrom(e: WEdge): Way | null {
  let w = ways.get(e);
  if (w !== undefined) return w;
  w = null;
  if (atCurb(e.a) !== atCurb(e.b)) {
    const from = atCurb(e.a) ? e.a : e.b;
    let c = e, n = from === e.a ? e.b : e.a, len = e.len, ux = (n.x - from.x) / (dist(n.x - from.x, n.z - from.z) || 1), uz = (n.z - from.z) / (dist(n.x - from.x, n.z - from.z) || 1);
    for (let i = 0; i < 8 && !atCurb(n) && len < 30; i++) {
      let next: WEdge | null = null, best = 0.3;
      for (const o of n.edges) {
        if (o === c || o.kind !== 'crossing') continue;
        const m = o.a === n ? o.b : o.a, l = dist(m.x - n.x, m.z - n.z) || 1, k = ((m.x - n.x) * ux + (m.z - n.z) * uz) / l;
        if (k > best) { best = k; next = o; }
      }
      if (!next) break;
      c = next; n = c.a === n ? c.b : c.a; len += c.len;
      const l = dist(n.x - from.x, n.z - from.z) || 1;
      ux = (n.x - from.x) / l; uz = (n.z - from.z) / l;
    }
    w = { x: from.x, z: from.z, ux, uz, len };
  } else if (atCurb(e.a)) {
    const l = dist(e.b.x - e.a.x, e.b.z - e.a.z) || 1;
    w = { x: e.a.x, z: e.a.z, ux: (e.b.x - e.a.x) / l, uz: (e.b.z - e.a.z) / l, len: l };
  }
  ways.set(e, w);
  return w;
}

export function tooNear(e: WEdge, cars: readonly Rolling[], waited: number, walk: boolean) {
  if (!cars.length || e.deck || waited > 25) return false;
  const w = wayFrom(e);
  if (!w) return false;
  const both = atCurb(e.a) && atCurb(e.b), limit = walk ? WILLING + 2 : waited > 12 ? WILLING + 1.5 : WILLING;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i], sp = c.speed;
    if (sp < 3 || c.small || c.v.driver !== 'ai') continue;
    const ox = w.x - c.x, oz = w.z - c.z;
    if (Math.abs(ox) > 70 || Math.abs(oz) > 70) continue;
    const rate = w.uz * c.mx - w.ux * c.mz;
    if (Math.abs(rate) < 0.4) continue;
    const lat = oz * c.mx - ox * c.mz, s = -lat / rate;
    if (s < -1 || s > w.len + 1) continue;
    const ahead = (ox + w.ux * s) * c.mx + (oz + w.uz * s) * c.mz - c.hl;
    if (ahead < -c.hl || (sp * sp) / (2 * Math.max(ahead - 2, 0.5)) < limit) continue;
    const off = (both ? Math.min(s, w.len - s) : s) * Math.abs(rate);
    if (off - 1.7 * (Math.max(ahead, 0) / sp) < MINDED) return true;
  }
  return false;
}
