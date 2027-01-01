import type { Road, XZ } from '../../../core/data.ts';
import { SpatialHash, boundsOf } from '../../../core/geo.ts';
import type { Obstacles } from '../nav.ts';

interface Deck { pts: XZ[]; cum: number[]; len: number; hw: number;   off: [XZ, XZ] }
interface Spot { d: Deck; s: number; x: number; z: number; gap: number }
interface Way { pts: XZ[]; len: number }

const LEAD = 1.5;
const BODY = 0.3;
const d2 = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const length = (p: XZ[]) => { let l = 0; for (let i = 1; i < p.length; i++) l += d2(p[i - 1], p[i]); return l; };
const isBridge = (r: Road) => (!!r.bridge || (r.tags?.bridge !== undefined && r.tags.bridge !== 'no')) && r.kind !== 'rail' && r.points?.length > 1;

function at(d: Deck, s: number): XZ {
  s = Math.max(0, Math.min(d.len, s));
  let i = 0;
  while (i < d.pts.length - 2 && d.cum[i + 1] < s) i++;
  const t = (s - d.cum[i]) / (d.cum[i + 1] - d.cum[i] || 1), a = d.pts[i], b = d.pts[i + 1];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
function along(d: Deck, s0: number, s1: number): XZ[] {
  const mid = d.pts.filter((_, i) => d.cum[i] > Math.min(s0, s1) + 0.2 && d.cum[i] < Math.max(s0, s1) - 0.2);
  return [at(d, s0), ...(s1 < s0 ? mid.reverse() : mid), at(d, s1)];
}
function project(d: Deck, x: number, z: number): Spot {
  const o: Spot = { d, s: 0, x: 0, z: 0, gap: Infinity };
  for (let i = 0; i < d.pts.length - 1; i++) {
    const [ax, az] = d.pts[i], dx = d.pts[i + 1][0] - ax, dz = d.pts[i + 1][1] - az, l = d.cum[i + 1] - d.cum[i] || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (l * l))), px = ax + dx * t, pz = az + dz * t, g = Math.hypot(x - px, z - pz);
    if (g < o.gap) { o.s = d.cum[i] + t * l; o.x = px; o.z = pz; o.gap = g; }
  }
  return o;
}

function chains(roads: Road[]) {
  const left = roads.filter(isBridge).map((r) => ({ pts: r.points.slice() as XZ[], hw: Math.max(0.5, (r.width || 2) / 2) }));
  const ends = left.flatMap((c) => [c.pts[0], c.pts[c.pts.length - 1]]);
  const meets = (a: XZ, b: XZ) => d2(a, b) < 0.5 && ends.filter((e) => d2(e, a) < 0.5).length === 2;
  const out: typeof left = [];
  while (left.length) {
    const c = left.pop()!;
    for (let grown = true; grown;) {
      grown = false;
      for (let i = 0; i < left.length; i++) {
        const o = left[i].pts, a = c.pts[0], b = c.pts[c.pts.length - 1], p = o[0], q = o[o.length - 1];
        if (meets(b, p)) c.pts.push(...o.slice(1));
        else if (meets(b, q)) c.pts.push(...o.slice(0, -1).reverse());
        else if (meets(a, q)) c.pts.unshift(...o.slice(0, -1));
        else if (meets(a, p)) c.pts.unshift(...o.slice(1).reverse());
        else continue;
        c.hw = Math.min(c.hw, left[i].hw); left.splice(i, 1); grown = true; break;
      }
    }
    out.push(c);
  }
  return out;
}

export class Decks {
  private list: Deck[] = [];
  private hash = new SpatialHash<Deck>(32);
  private land: Obstacles;
  private legs = new Map<string, Way | null>();

  constructor(roads: Road[], land: Obstacles, raised: (x: number, z: number) => boolean = () => false) {
    this.land = land;
    for (const { pts, hw } of chains(roads ?? [])) {
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + d2(pts[i - 1], pts[i]));
      const len = cum[cum.length - 1];
      if (len < 3) continue;
      const d: Deck = { pts, cum, len, hw, off: [pts[0], pts[pts.length - 1]] };
      let real = false;
      for (let u = 0.5; u < len && !real; u += 1.5) { const [x, z] = at(d, u); real = (!land.free(x, z, 0.01, false) && !land.inBuilding(x, z)) || raised(x, z); }
      if (!real) continue;
      for (const k of [0, 1]) {
        const e = at(d, k ? len : 0), i = at(d, k ? len - 1 : 1), l = d2(e, i) || 1;
        const o: XZ = [e[0] + ((e[0] - i[0]) / l) * LEAD, e[1] + ((e[1] - i[1]) / l) * LEAD];
        d.off[k] = land.free(o[0], o[1], 0.4, false) && land.clear(e[0], e[1], o[0], o[1]) ? o : e;
      }
      this.list.push(d);
      const b = boundsOf(pts), m = hw + 2;
      this.hash.insert(d, { minX: b.minX - m, minZ: b.minZ - m, maxX: b.maxX + m, maxZ: b.maxZ + m });
    }
  }

  walk<T>(fn: () => T): T {
    if (!this.list.length || this.land.decks) return fn();
    return this.with(this, fn);
  }
  private with<T>(d: Decks | null, fn: () => T): T {
    const was = this.land.decks;
    this.land.decks = d;
    try { return fn(); } finally { this.land.decks = was; }
  }

  spot(x: number, z: number, m = 0): Spot | null {
    const c = this.hash.at(x, z);
    if (!c) return null;
    let best: Spot | null = null;
    for (const d of c) { const s = project(d, x, z); if (s.gap <= d.hw + m && (!best || s.gap - d.hw < best.gap - best.d.hw)) best = s; }
    return best;
  }
  on(x: number, z: number) { return !!this.spot(x, z, 0.2); }

  cuts(ax: number, az: number, bx: number, bz: number) {
    const l = Math.hypot(bx - ax, bz - az);
    for (const d of this.hash.query((ax + bx) / 2, (az + bz) / 2, l / 2 + 2)) {
      const b = boundsOf(d.pts);
      if (Math.max(ax, bx) < b.minX - d.hw || Math.min(ax, bx) > b.maxX + d.hw || Math.max(az, bz) < b.minZ - d.hw || Math.min(az, bz) > b.maxZ + d.hw) continue;
      const n = Math.ceil(l / 0.5);
      let was = project(d, ax, az).gap <= d.hw;
      for (let i = 1; i <= n; i++) {
        const q = project(d, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n), now = q.gap <= d.hw;
        if (now !== was && q.s > 1 && q.s < d.len - 1) return true;
        was = now;
      }
    }
    return false;
  }

  hold(x: number, z: number, nx: number, nz: number): XZ {
    const from = this.spot(x, z);
    if (!from) return [nx, nz];
    const d = from.d, q = project(d, nx, nz), lim = Math.max(d.hw - BODY, Math.min(from.gap, d.hw));
    if (q.gap <= lim || q.s <= 0.3 || q.s >= d.len - 0.3) return [nx, nz];
    const other = this.spot(nx, nz);
    if (other && other.d !== d) return [nx, nz];
    return [q.x + ((nx - q.x) / q.gap) * lim, q.z + ((nz - q.z) / q.gap) * lim];
  }

  private leg(a: XZ, b: XZ, r: number, cell: number, budget: number): Way | null {
    return this.with(null, () => this.overland(a, b, r, cell, budget));
  }
  private overland(a: XZ, b: XZ, r: number, cell: number, budget: number): Way | null {
    if (this.land.clear(a[0], a[1], b[0], b[1], r) && !this.cuts(a[0], a[1], b[0], b[1])) return { pts: [a, b], len: d2(a, b) };
    const key = `${Math.round(a[0] / 3)},${Math.round(a[1] / 3)},${Math.round(b[0] / 3)},${Math.round(b[1] / 3)}`;
    let w = this.legs.get(key);
    if (w === undefined) {
      const p = this.land.findPath(a[0], a[1], b[0], b[1], r, cell, budget);
      w = p.length > 1 && d2(p[p.length - 1], b) < 2.5 ? { pts: p, len: length(p) } : null;
      if (this.legs.size > 200) this.legs.clear();
      this.legs.set(key, w);
    }
    return w && { pts: [a, ...w.pts.slice(1, -1), b], len: w.len };
  }

  findPath(ax: number, az: number, bx: number, bz: number, r = 0.4, cell = 1.5, budget = 4000): XZ[] {
    const plain = () => this.with(null, () => this.land.findPath(ax, az, bx, bz, r, cell, budget));
    const clear = () => this.with(this, () => this.land.clear(ax, az, bx, bz, r));
    if (!this.list.length) return plain();
    const a: XZ = [ax, az], b: XZ = [bx, bz], far = d2(a, b);
    const A = this.spot(ax, az), B = this.spot(bx, bz);
    if (A && B && A.d === B.d) return [a, ...along(A.d, A.s, B.s).slice(1, -1), b];
    if (!A && !B && clear()) return [a, b];

    const ends = (S: Spot | null, p: XZ) => !S ? [{ p, pts: [] as XZ[], len: 0 }] : [0, 1].map((k) => {
      const pts = [...along(S.d, S.s, k ? S.d.len : 0).slice(1), S.d.off[k]];
      return { p: S.d.off[k], pts, len: length([p, ...pts]) };
    });
    const starts = ends(A, a), goals = ends(B, b);
    const tries: { est: number; s: (typeof starts)[0]; g: (typeof goals)[0]; mid?: XZ[] }[] = [];
    const over = this.list.filter((d) => d !== A?.d && d !== B?.d && d2(a, d.off[0]) + d.len + d2(d.off[1], b) < far * 2 + 220);
    for (const s of starts) for (const g of goals) {
      if (A || B) tries.push({ est: s.len + d2(s.p, g.p) + g.len, s, g });
      for (const d of over) for (const k of [0, 1]) {
        const i = d.off[k], o = d.off[1 - k];
        tries.push({ est: s.len + d2(s.p, i) + d.len + d2(o, g.p) + g.len, s, g, mid: [i, ...(k ? d.pts.slice().reverse() : d.pts), o] });
      }
    }
    tries.sort((u, v) => u.est - v.est);
    let best: Way | null = null, searches = 0;
    for (const t of tries) {
      if (best && t.est >= best.len) break;
      if (searches >= 3) break;
      const i = t.mid ? t.mid[0] : t.g.p;
      if (t.mid && !this.land.clear(t.s.p[0], t.s.p[1], i[0], i[1], r) && this.land.clear(t.s.p[0], t.s.p[1], t.mid[t.mid.length - 1][0], t.mid[t.mid.length - 1][1], r)) continue;
      searches++;
      const one = this.leg(t.s.p, i, r, cell, Math.min(budget, 2500));
      if (!one) continue;
      const two = t.mid ? this.leg(t.mid[t.mid.length - 1], t.g.p, r, cell, Math.min(budget, 2500)) : null;
      if (t.mid && !two) continue;
      const pts = [a, ...t.s.pts, ...one.pts.slice(1), ...(t.mid ? [...t.mid.slice(1), ...two!.pts.slice(1)] : []), ...t.g.pts.slice(0, -1).reverse(), b];
      const clean = pts.filter((p, k) => k === 0 || d2(p, pts[k - 1]) > 0.05);
      const len = length(clean);
      if (clean.length > 1 && (!best || len < best.len)) best = { pts: clean, len };
    }
    if (A || B) return best?.pts ?? (clear() ? [a, b] : plain());
    if (best && best.len < far * 1.3 + 15) return best.pts;
    const p = plain(), reached = p.length > 1 && d2(p[p.length - 1], b) < 2.5;
    return best && (!reached || length(p) > best.len) ? best.pts : p;
  }
}
