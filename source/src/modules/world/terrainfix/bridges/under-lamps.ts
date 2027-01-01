
import { SEAT, raised } from '../../infra/bridges/furnish.ts';
import { Below, isHeavy, type Bridge } from '../../infra/bridges/survey.ts';
import type { InfraPlan } from '../../infra/plan.ts';
import type { Item } from '../../props.ts';
import { CHUNK, cellKey, clamp, lerp } from '../../util.ts';
import { wallMounted } from './wall-packs.ts';

const ALONG = 8, ACROSS = 22;
const HEADROOM = 2.1;

export function mountLamps(p: InfraPlan, all: Bridge[]): Set<Bridge> {
  const lit = new Set<Bridge>(), spans = all.filter((b) => !b.ramp && isHeavy(b) && b.under.length);
  if (!spans.length) return lit;
  const marked = new Set<Bridge>();
  const near = new Set<Item>(), keys = new Set<number>();
  for (const b of spans) {
    const [x, z] = b.A.xz(b.len / 2), r = b.len / 2 + Math.max(b.sides[0].out, b.sides[1].out) + ACROSS;
    for (let u = Math.floor((x - r) / CHUNK); u <= Math.floor((x + r) / CHUNK); u++) for (let v = Math.floor((z - r) / CHUNK); v <= Math.floor((z + r) / CHUNK); v++) keys.add(cellKey(u, v));
  }
  for (const k of keys) for (const it of p.M.F.byChunk.get(k) ?? []) if (!it.fixed && !it.low && /lamp|floodlight/.test(it.kind)) near.add(it);

  for (const it of near) {
    const pack = !!it.src && !it.src.tags?.asset && wallMounted(it.src);
    let best: Bridge | undefined, bd = 1;
    for (const b of spans) {
      if (!pack && b.over) continue;
      const [s, o] = b.A.so(it.x, it.z);
      if (pack) {
        const d = Math.hypot(Math.max(-s, s - b.len, 0) / ALONG, Math.max(-o - b.sides[0].out, o - b.sides[1].out, 0) / ACROSS);
        if (d < bd) { bd = d; best = b; }
      } else if (s > -0.5 && s < b.len + 0.5 && o > -b.sides[0].out - 1.2 && o < b.sides[1].out + 1.2 && it.y < b.deck(clamp(s, 0, b.len)) - 1) { best = b; break; }
    }
    if (!best) continue;
    p.take(it, 'drop');
    marked.add(best);
  }
  for (const b of spans) if (marked.has(b) && !b.over && !b.lamps.length && lightPassage(p, b)) lit.add(b);
  return lit;
}

function lightPassage(p: InfraPlan, b: Bridge) {
  const [lo, hi] = [-b.sides[0].out, b.sides[1].out], n = Math.max(2, Math.round((hi - lo) / 5));
  const own = new Set([b.st, ...b.mates.map((m) => m.st)]);
  for (const en of b.ends) if (en.fill) own.add(en.fill);
  const below = new Below(p.M, own, b.deck(b.len / 2));
  for (const en of b.ends) {
    if (!raised(b, en)) continue;
    const d = en.k ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const o = lerp(lo, hi, (i + 0.5) / n), g = b.ground(en.s + d, o), seat = b.deck(en.s) - b.depth - (b.style === 'slab' ? 0 : SEAT);
      const y = Math.min(seat - 0.6, g + 3.6);
      if (y - g < 1.8) continue;
      if (y - g < 2.5 && below.hit(...b.A.xz(en.s + d * 0.3, o), 0.5, 0.5)) continue;
      b.lamps.push({ s: en.s, o, y, mount: 'wall', d });
    }
  }
  const s0 = b.ends[0].s + 0.8, s1 = b.ends[1].s - 0.8;
  if (!b.lamps.length && b.style === 'slab' && s1 > s0) {
    for (const u of b.under) for (let i = 0; i < n; i++) {
      const o = lerp(lo, hi, (i + 0.5) / n), s = clamp(u.s + u.skew * o, s0, s1), y = b.deck(s) - b.depth;
      if (y - 0.18 - b.ground(s, o) < HEADROOM || b.supports.some((q) => Math.abs(q.s + q.skew * o - s) < 1)) continue;
      if (!b.lamps.some((l) => Math.hypot(l.s - s, l.o - o) < 2)) b.lamps.push({ s, o, y, mount: 'soffit', d: 1 });
    }
  }
  if (!b.lamps.length) return false;
  const groups: { x: number; y: number; z: number; k: number }[] = [];
  for (const l of b.lamps) {
    const [x, z] = b.A.xz(l.mount === 'wall' ? l.s + l.d * 2 : l.s, l.o), g = groups.find((q) => Math.hypot(q.x / q.k - x, q.z / q.k - z) < 9);
    if (g) { g.x += x; g.y += l.y; g.z += z; g.k++; } else groups.push({ x, y: l.y, z, k: 1 });
  }
  for (const g of groups) p.light({ x: g.x / g.k, y: g.y / g.k - 0.3, z: g.z / g.k, color: 0xffe2b8, power: 4, range: 16 });
  return true;
}
