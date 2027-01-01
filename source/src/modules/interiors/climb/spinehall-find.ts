import type { XZ } from '../../../core/data.ts';
import { inPoly, overlaps, type Rect } from '../geom.ts';
import type { PRoom, Plan } from '../plan.ts';

const C = 0.5;
const WIDE = 2.2;

interface Band { ax: 0 | 1; c0: number; c1: number; a0: number; a1: number }
export interface Root { core?: PRoom; at: XZ }
export interface Front { at: XZ; n: XZ }
export interface Found { rects: Rect[]; cost: number; mouth?: Front }

const rect = (b: Band): Rect => (b.ax ? { x0: b.c0, x1: b.c1, z0: b.a0, z1: b.a1 } : { x0: b.a0, x1: b.a1, z0: b.c0, z1: b.c1 });

export class Field {
  P: Plan; cut: boolean[]; flat: boolean[];
  x0: number; z0: number; w: number; h: number; lab: Int32Array;
  constructor(P: Plan, cut: boolean[], flat: boolean[]) {
    this.P = P; this.cut = cut; this.flat = flat;
    const b = P.bounds;
    this.x0 = b.x0 - 2; this.z0 = b.z0 - 2; this.w = Math.ceil((b.x1 - b.x0 + 4) / C); this.h = Math.ceil((b.z1 - b.z0 + 4) / C);
    this.lab = new Int32Array(this.w * this.h).fill(-1);
    const g = P.grid;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const k = g.idx(this.x0 + (i + 0.5) * C, this.z0 + (j + 0.5) * C);
      if (k >= 0) this.lab[j * this.w + i] = P.cellRoom[k];
    }
  }
  at(x: number, z: number) {
    const i = Math.floor((x - this.x0) / C), j = Math.floor((z - this.z0) / C);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : this.lab[j * this.w + i];
  }
  on(ax: number, a: number, c: number) { return ax ? this.at(c, a) : this.at(a, c); }
  free(b: Band, a: number) {
    let ok = 0;
    for (const f of [0.15, 0.38, 0.62, 0.85]) { const q = this.on(b.ax, a, b.c0 + (b.c1 - b.c0) * f); if (q >= 0 && this.cut[q]) ok++; }
    return ok >= 3;
  }
  span(ax: number): [number, number] { const b = this.P.bounds; return ax ? [b.z0, b.z1] : [b.x0, b.x1]; }
  box(r: Rect, ax: number): [number, number, number, number] { return ax ? [r.z0, r.z1, r.x0, r.x1] : [r.x0, r.x1, r.z0, r.z1]; }

  sides(b: Band) {
    const out = new Map<number, [number, number][]>();
    for (const c of [b.c0 - 0.6, b.c1 + 0.6]) {
      let cur = -1, from = b.a0;
      const end = (a: number) => { if (cur >= 0 && this.flat[cur] && a - from >= 1.9) { const l = out.get(cur) ?? []; l.push([from, a]); out.set(cur, l); } };
      let a = b.a0;
      for (; a < b.a1 - 0.01; a += C) { const q = this.on(b.ax, a + C / 2, c); if (q !== cur) { end(a); cur = q; from = a; } }
      end(Math.min(a, b.a1));
    }
    return out;
  }
  beyond(b: Band, a: number, dir: number) {
    const w = b.c1 - b.c0, m = (b.c0 + b.c1) / 2, q = this.on(b.ax, a + dir * 0.6, m);
    if (q < 0 || w < 1.7) return -1;
    const r = this.P.rooms[q], hit = (c: number) => (b.ax ? inPoly(r.poly, c, a + dir * 0.3) : inPoly(r.poly, a + dir * 0.3, c));
    return hit(m - 0.8) && hit(m + 0.8) ? q : -1;
  }
  wall(b: Band, q: number, a: number) {
    const ring = this.P.rooms[q].poly[0], m = (b.c0 + b.c1) / 2;
    let best = NaN;
    ring.forEach((p, i) => {
      const o = ring[(i + 1) % ring.length], c = 1 - b.ax;
      if (Math.abs(p[b.ax] - o[b.ax]) > 0.05 || m < Math.min(p[c], o[c]) || m > Math.max(p[c], o[c])) return;
      if (Math.abs(p[b.ax] - a) < 1 && !(Math.abs(best - a) <= Math.abs(p[b.ax] - a))) best = p[b.ax];
    });
    return best;
  }
  serves(bands: Band[]) {
    const got = new Set<number>();
    for (const b of bands) {
      for (const k of this.sides(b).keys()) got.add(k);
      for (const q of [this.beyond(b, b.a0, -1), this.beyond(b, b.a1, 1)]) if (q >= 0 && this.flat[q]) got.add(q);
    }
    return got;
  }
  harm(bands: Band[]) {
    let cost = 0;
    for (const b of bands) {
      cost += (b.a1 - b.a0) * (b.c1 - b.c0) * 0.25;
      for (let a = b.a0 + 0.5; a < b.a1; a += 1) {
        const q = this.on(b.ax, a, (b.c0 + b.c1) / 2);
        if (q < 0 || !this.flat[q]) { cost += 0.6; continue; }
        const [, , lo, hi] = this.box(this.P.rooms[q].box, b.ax), l = b.c0 - lo, r = hi - b.c1;
        if (l > 1.2 && r > 1.2) cost += Math.min(l, r) > 1.8 ? 12 : 1.5;
        else if (Math.max(l, r) < 3) cost += 4;
      }
      for (const [a, dir] of [[b.a0, -1], [b.a1, 1]]) {
        const m = (b.c0 + b.c1) / 2, q = this.on(b.ax, a - dir * 0.3, m);
        if (q < 0 || this.on(b.ax, a + dir * 0.4, m) !== q) continue;
        const p: [number, number] = b.ax ? [m, a + dir * 0.4] : [a + dir * 0.4, m];
        if (!bands.some((o) => o !== b && overlaps(rect(o), { x0: p[0], x1: p[0], z0: p[1], z1: p[1] }))) cost += 5;
      }
    }
    return cost + (bands.length - 1) * 8;
  }
}

const lines = (vals: number[]) => vals.sort((m, n) => m - n).filter((v, i, l) => !i || v - l[i - 1] > 0.3);

export function find(F: Field, root: Root, front: Front | undefined, need: Set<number>, like: Rect[] = []): Found[] {
  const flats = F.P.rooms.filter((r) => F.flat[r.i]);
  const served0 = new Set(flats.filter((r) => !need.has(r.i)).map((r) => r.i));
  const score = (bands: Band[]) => {
    const s = F.serves(bands); let n = 0;
    for (const k of need) if (s.has(k)) n++;
    for (const k of served0) if (s.has(k)) n += 0.25;
    const [a0, a1, c0, c1] = F.box(rect(bands[0]), bands[0].ax);
    const same = like.some((r) => { const [x0, x1, y0, y1] = F.box(r, bands[0].ax); return x1 - x0 > y1 - y0 && Math.abs(y0 + y1 - c0 - c1) < 2 && Math.min(x1, a1) - Math.max(x0, a0) > 2; });
    return { n, cost: F.harm(bands) - n * 30 - (same ? 12 : 0) };
  };
  const offsets = (ax: number) => {
    const v: number[] = [];
    for (const r of flats) { const [, , lo, hi] = F.box(r.box, ax); v.push(lo, hi - WIDE, (lo + hi) / 2 - WIDE / 2); }
    if (root.core) { const [, , lo, hi] = F.box(root.core.box, ax); v.push(lo - WIDE, hi, lo, hi - WIDE, (lo + hi) / 2 - WIDE / 2); }
    else v.push(root.at[1 - ax] - WIDE / 2);
    if (front) v.push(front.at[1 - ax] - WIDE / 2);
    return lines(v);
  };
  const run = (b: Band, a: number): Band | null => {
    const [lo, hi] = F.span(b.ax);
    if (!F.free(b, a)) return null;
    let a0 = a, a1 = a;
    while (a0 - C > lo && F.free(b, a0 - C)) a0 -= C;
    while (a1 + C < hi && F.free(b, a1 + C)) a1 += C;
    return { ...b, a0: Math.max(lo, a0 - C / 2), a1: Math.min(hi, a1 + C / 2) };
  };
  const trims = (full: Band, k0: number, k1: number): Band[] => {
    const left: number[] = [k0], right: number[] = [k1];
    for (const [q, l] of F.sides(full)) {
      if (!need.has(q)) continue;
      const stop = (s: [number, number], dir: number) => {
        const w = F.wall(full, q, dir > 0 ? s[0] : s[1]);
        if ((dir > 0 ? w >= k1 - 0.01 : w <= k0 + 0.01) && F.beyond(full, w, dir) === q) return w;
        return dir > 0 ? Math.max(s[0], k1 - 2) + 2.6 : Math.min(s[1], k0 + 2) - 2.6;
      };
      const L = l.filter((s) => s[0] < k0).map((s) => stop(s, -1)), R = l.filter((s) => s[1] > k1).map((s) => stop(s, 1));
      if (L.length) left.push(Math.max(full.a0, Math.max(...L)));
      if (R.length) right.push(Math.min(full.a1, Math.min(...R)));
    }
    left.sort((m, n) => n - m); right.sort((m, n) => m - n);
    const pick = (l: number[]) => (l.length <= 4 ? l : [l[0], l[Math.floor(l.length / 3)], l[Math.floor((2 * l.length) / 3)], l[l.length - 1]]);
    const out: Band[] = [];
    for (const a0 of pick(left)) for (const a1 of pick(right)) if (a1 - a0 >= 2) out.push({ ...full, a0, a1 });
    return out;
  };

  const mains: { b: Band; cost: number; full: Band }[] = [];
  for (const ax of [0, 1] as const) for (const c0 of offsets(ax)) {
    const b: Band = { ax, c0, c1: c0 + WIDE, a0: 0, a1: 0 };
    const seeds: [number, number, number, number?][] = [];
    if (root.core) {
      const [a0, a1, lo, hi] = F.box(root.core.box, ax);
      if (Math.abs(b.c1 - lo) < 0.05 || Math.abs(b.c0 - hi) < 0.05) seeds.push([(a0 + a1) / 2, a0, a1]);
      else if (Math.min(b.c1, hi) - Math.max(b.c0, lo) >= 1.7) { seeds.push([a0 - 0.5, a0 - 2, a0, 1], [a1 + 0.5, a1, a1 + 2, -1]); }
    } else if (root.at[1 - ax] > b.c0 + 0.4 && root.at[1 - ax] < b.c1 - 0.4) seeds.push([root.at[ax], root.at[ax] - 1.5, root.at[ax] + 1.5]);
    for (const [s, k0, k1, stop] of seeds) {
      const full = run(b, s);
      if (!full) continue;
      if (stop === 1) full.a1 = k1; else if (stop === -1) full.a0 = k0;
      const t = trims(full, Math.max(full.a0, k0), Math.min(full.a1, k1));
      for (const q of t) mains.push({ b: q, cost: score([q]).cost, full });
    }
  }
  const linked: { bands: Band[]; cost: number }[] = [];
  if (root.core) for (const ax of [0, 1] as const) for (const c0 of offsets(ax)) {
    const [a0, a1, lo, hi] = F.box(root.core.box, ax), b: Band = { ax, c0, c1: c0 + WIDE, a0: 0, a1: 0 };
    const up = b.c0 >= hi + 0.5, down = b.c1 <= lo - 0.5;
    if ((!up && !down) || a1 - a0 < 1.8) continue;
    const w = Math.min(WIDE, a1 - a0), mid = up ? (hi + b.c0) / 2 : (b.c1 + lo) / 2;
    const at = new Set(a1 - a0 > w + 0.5 ? [a0, a1 - w] : [(a0 + a1 - w) / 2]);
    for (const r of flats) {
      const [s0, s1, lo2, hi2] = F.box(r.box, ax);
      if (mid < lo2 || mid > hi2) continue;
      for (const s of [s0, s0 - w, s1, s1 - w]) if (s > a0 + 0.3 && s + w < a1 - 0.3) at.add(s);
    }
    for (const s of at) {
      const link: Band = { ax: (1 - ax) as 0 | 1, c0: s, c1: s + w, a0: up ? hi : b.c0, a1: up ? b.c1 : lo };
      let ok = true;
      for (let d = link.a0 + 0.25; d < link.a1 && ok; d += C) ok = F.free(link, d);
      const full = ok && run(b, s + w / 2);
      if (!full) continue;
      for (const q of trims(full, Math.max(full.a0, s), Math.min(full.a1, s + w))) linked.push({ bands: [q, link], cost: score([q, link]).cost });
    }
  }
  linked.sort((m, n) => m.cost - n.cost);
  mains.sort((m, n) => m.cost - n.cost);
  const sets: { bands: Band[]; cost: number }[] = [];
  const kept: typeof mains = [];
  for (const m of mains) {
    if (kept.length >= 10) break;
    if (kept.some((k) => k.b.ax === m.b.ax && Math.abs(k.b.c0 - m.b.c0) < 0.8 && Math.abs(k.b.a0 - m.b.a0) < 3 && Math.abs(k.b.a1 - m.b.a1) < 3)) continue;
    kept.push(m); sets.push({ bands: [m.b], cost: m.cost });
  }
  const near: Band[] = [];
  for (const l of linked) {
    if (near.length >= 6) break;
    if (near.some((k) => k.ax === l.bands[0].ax && Math.abs(k.c0 - l.bands[0].c0) < 0.8)) continue;
    near.push(l.bands[0]); sets.push(l);
  }
  for (const m of kept.slice(0, 5)) {
    if (score([m.b]).n >= need.size) continue;
    const ax = (1 - m.b.ax) as 0 | 1;
    let best: { bands: Band[]; cost: number } | undefined;
    for (const c0 of offsets(ax)) {
      if (c0 < m.full.a0 - 0.3 || c0 + WIDE > m.full.a1 + 0.3) continue;
      const main = { ...m.b, a0: Math.min(m.b.a0, c0), a1: Math.max(m.b.a1, c0 + WIDE) };
      const full = run({ ax, c0, c1: c0 + WIDE, a0: 0, a1: 0 }, (m.b.c0 + m.b.c1) / 2);
      if (!full) continue;
      for (const q of trims(full, m.b.c0, m.b.c1)) {
        if (q.a1 - q.a0 < WIDE + 2) continue;
        const bands = [main, q], cost = score(bands).cost;
        if (!best || cost < best.cost) best = { bands, cost };
      }
    }
    if (best && best.cost < m.cost) sets.push(best);
  }

  const out: Found[] = [];
  for (const s of sets.sort((m, n) => m.cost - n.cost).slice(0, 12)) {
    let bands = s.bands;
    if (front) { const j = join(F, bands, front, run); if (!j) continue; bands = j; }
    out.push({ rects: bands.map(rect), cost: score(bands).cost, mouth: front });
  }
  return out.sort((m, n) => m.cost - n.cost);
}

function join(F: Field, bands: Band[], front: Front, run: (b: Band, a: number) => Band | null): Band[] | null {
  const ax = (Math.abs(front.n[0]) > Math.abs(front.n[1]) ? 0 : 1) as 0 | 1, dir = Math.sign(front.n[ax]);
  const a = front.at[ax], c = front.at[1 - ax];
  let best: Band[] | null = null, bc = Infinity;
  bands.forEach((b, i) => {
    const rest = bands.filter((_, k) => k !== i);
    const offer = (l: Band[], len: number) => { if (len < bc) { bc = len; best = l; } };
    if (b.ax === ax) {
      const end = dir > 0 ? b.a0 : b.a1, len = (end - a) * dir;
      if (len < -0.5) return;
      if (c < b.c0 + 0.8 || c > b.c1 - 0.8) {
        const t0 = Math.min(a, a + dir * WIDE), t1 = t0 + WIDE;
        const cross: Band = { ax: (1 - ax) as 0 | 1, c0: t0, c1: t1, a0: Math.min(c - WIDE / 2, b.c0), a1: Math.max(c + WIDE / 2, b.c1) };
        const grown = dir > 0 ? { ...b, a0: Math.min(b.a0, t0) } : { ...b, a1: Math.max(b.a1, t1) };
        for (let s = cross.a0 + 0.25; s < cross.a1; s += C) if (!F.free(cross, s)) return;
        for (let s = grown.a0 + 0.25; s < grown.a1; s += C) if ((s < b.a0 || s > b.a1) && !F.free(b, s)) return;
        offer([...rest, grown, dir > 0 ? { ...cross, c0: t0 - 1 } : { ...cross, c1: t1 + 1 }], cross.a1 - cross.a0 + len + 4);
        return;
      }
      const full = run(b, a + dir * 0.6);
      if (!full || (dir > 0 ? full.a1 < b.a0 : full.a0 > b.a1)) return;
      offer([...rest, dir > 0 ? { ...b, a0: a - 1 } : { ...b, a1: a + 1 }], len);
      return;
    }
    const near = dir > 0 ? b.c0 : b.c1, far = dir > 0 ? b.c1 : b.c0, len = (near - a) * dir;
    if (len < -0.5) return;
    const stub: Band = { ax, c0: c - WIDE / 2, c1: c + WIDE / 2, a0: Math.min(a - dir, far), a1: Math.max(a - dir, far) };
    for (let d = 0.6; d < len; d += C) if (!F.free(stub, a + dir * d)) return;
    const grown = { ...b, a0: Math.min(b.a0, stub.c0), a1: Math.max(b.a1, stub.c1) };
    for (let s = grown.a0 + 0.25; s < grown.a1; s += C) if ((s < b.a0 || s > b.a1) && !F.free(b, s)) return;
    offer(len < 0.3 ? [...rest, { ...grown, ...(dir > 0 ? { c0: a - 1 } : { c1: a + 1 }) }] : [...rest, grown, stub], len + (grown.a1 - grown.a0 - (b.a1 - b.a0)));
  });
  return best;
}
