import type { DecalAnchor, DecalGroup, DecalPlacement, DecalVec, GroundDecalOpts, TrackOpts } from './api.ts';
import { fitting, layout, type Catalog, type Decal, type Preset, type Side } from './catalog.ts';

export const STRIDE = 24;

export function hash(a: number, b: number, c = 0) {
  let h = Math.imul(Math.round(a * 64) | 0, 0x27d4eb2d) ^ Math.imul(Math.round(b * 64) | 0, 0x165667b1) ^ Math.imul(c | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0);
}
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type V = [number, number, number];
const vec = (v: DecalVec): V => ('x' in v ? [v.x, v.y, v.z] : [v[0], v[1], v[2]]);
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V | null => { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-6 && Number.isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : null; };
const along = (p: V, d: V, k: number): V => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const lift = (a: DecalAnchor) => (a === 'top' ? -0.5 : a === 'bottom' ? 0.5 : 0);

export interface Host {
  ground(x: number, z: number, nearY?: number): number;
  surface?(x: number, z: number, nearY?: number): string;
  cast(from: V, dir: V, max: number): { at: V; normal: V } | null;
  color(c: NonNullable<DecalPlacement['tint']>): V;
}

interface Placed {
  d: Decal; x: number; z: number; range: number; margin: number; order: number; g: Group;
  q: Float32Array | null;
  bake?: () => Float32Array;
}

const CELL = 24;
export const SLACK = 6;

export class Store {
  private cells = new Map<number, Placed[]>();
  private reach = 0;
  private seq = 0;
  count = 0;
  dirty = true;
  readonly eye = { x: 0, z: 0 };
  readonly size: [number, number];
  readonly cat: Catalog; readonly host: Host; readonly q: Preset;
  constructor(cat: Catalog, host: Host, q: Preset, pack = layout) { this.cat = cat; this.host = host; this.q = q; this.size = pack(cat.all, q); }
  private key(x: number, z: number) { return (Math.floor(x / CELL) + 4096) * 8192 + (Math.floor(z / CELL) + 4096); }
  private near(p: Placed, x: number, z: number) { return Math.hypot(p.x - x, p.z - z) - p.margin < p.range + SLACK; }
  private touch(p: Placed) { if (!this.dirty && this.near(p, this.eye.x, this.eye.z)) this.dirty = true; }
  insert(p: Placed) {
    const k = this.key(p.x, p.z), l = this.cells.get(k);
    if (l) l.push(p); else this.cells.set(k, [p]);
    p.order += (this.seq++ % 1e6) * 1e-7;
    this.reach = Math.max(this.reach, p.range + p.margin); this.count++; this.touch(p);
  }
  remove(list: Placed[]) {
    const gone = new Set(list), keys = new Set<number>();
    for (const p of list) { keys.add(this.key(p.x, p.z)); this.touch(p); }
    for (const k of keys) { const l = this.cells.get(k)!.filter((p) => !gone.has(p)); if (l.length) this.cells.set(k, l); else this.cells.delete(k); }
    this.count -= list.length;
  }
  touchAll(list: Placed[]) { for (const p of list) this.touch(p); }
  group(attach?: { onDispose(fn: () => void): void }): DecalGroup { const g = new Group(this); attach?.onDispose(() => g.clear()); return g; }
  pick(kind: string, seed: number, on?: Side, suits?: (d: Decal) => boolean, material?: () => string | undefined) {
    let l = this.cat.find(kind, on);
    if (suits) { const fit = l.filter(suits); if (fit.length) l = fit; }
    if (material && l.length > 1 && l.some((d) => d.suits.length)) l = fitting(l, material());
    return l.length ? l[hash(seed, 17) % l.length] : null;
  }

  private around(x: number, z: number) {
    const out: Placed[] = [], R = this.reach + SLACK, visit = (l: Placed[]) => { for (const p of l) if (p.g.visible && this.near(p, x, z)) out.push(p); };
    if ((2 * R) / CELL > this.cells.size) for (const l of this.cells.values()) visit(l);
    else for (let i = Math.floor((x - R) / CELL); i <= Math.floor((x + R) / CELL); i++)
      for (let j = Math.floor((z - R) / CELL); j <= Math.floor((z + R) / CELL); j++) { const l = this.cells.get(this.key((i + 0.5) * CELL, (j + 0.5) * CELL)); if (l) visit(l); }
    return out;
  }

  fill(x: number, z: number, out: Record<'multiply' | 'cover', Float32Array>) {
    this.eye.x = x; this.eye.z = z; this.dirty = false;
    const near = this.around(x, z).map((p) => ({ p, k: Math.max(0, Math.hypot(p.x - x, p.z - z) - p.margin) / p.range })).sort((a, b) => a.k - b.k);
    const cap = out.cover.length / STRIDE, kept: Placed[] = [], missing = new Set<Decal>();
    let quads = 0, limit = Infinity;
    for (const { p, k } of near) {
      if (p.d.state !== 'ready') { if (p.d.state === 'idle') missing.add(p.d); continue; }
      const n = (p.q ??= p.bake!()).length / STRIDE;
      if (quads + n > cap) { limit = k; break; }
      quads += n; kept.push(p);
    }
    kept.sort((a, b) => a.order - b.order);
    const n = { multiply: 0, cover: 0 };
    for (const p of kept) {
      const o = out[p.d.blend], at = n[p.d.blend] * STRIDE, q = p.q!;
      o.set(q, at);
      if (limit < Infinity) for (let i = 3; i < q.length; i += STRIDE) o[at + i] = p.range * Math.min(1, limit);
      n[p.d.blend] += q.length / STRIDE;
    }
    return { ...n, missing };
  }
}

interface Look { w: number; h: number; flip: boolean; rgba: [number, number, number, number]; range: number; order: number; r: () => number }

function look(s: Store, d: Decal, o: Partial<GroundDecalOpts & DecalPlacement>, r: () => number): Look | null {
  const k = o.scale ?? 1;
  const w = typeof o.size === 'number' ? o.size : o.size?.[0] ?? d.size[0] * k;
  const h = typeof o.size === 'object' ? o.size[1] : (w / d.size[0]) * d.size[1];
  if (!(w > 0 && h > 0 && Number.isFinite(w + h))) return null;
  const vary = r(), mix = r(), flip = o.flip ?? (d.orient !== 'fixed' && mix < 0.5);
  const t: V = o.tint === undefined ? [1, 1, 1] : s.host.color(o.tint);
  const a = Math.min(1, Math.max(0, d.opacity * (o.opacity ?? (d.mode === 'cover' ? 1 : 0.8 + 0.3 * vary))));
  const range = Math.max(1, o.range ?? Math.min(s.q.range, Math.max(12, Math.max(w, h) * s.q.perMetre)));
  return { w, h, flip, rgba: [t[0], t[1], t[2], a], range, order: o.layer ?? d.layer, r };
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];

function put(out: Float32Array, i: number, d: Decal, L: Look, c0: V, c1: V, c2: V, c3: V, depth: number, indoor: boolean, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  const [ax, ay, aw, ah] = d.uv, s0 = L.flip ? 1 - u0 : u0, s1 = L.flip ? 1 - u1 : u1;
  const r = sub(c1, c0), u = sub(c2, c0);
  out.set([c0[0], c0[1], c0[2], L.range, r[0], r[1], r[2], depth, u[0], u[1], u[2], indoor ? 1 : 0,
    ax + s0 * aw, ay + (1 - v1) * ah, (s1 - s0) * aw, (v1 - v0) * ah, L.rgba[0], L.rgba[1], L.rgba[2], L.rgba[3],
    c3[0] - c1[0] - u[0], c3[1] - c1[1] - u[1], c3[2] - c1[2] - u[2], 0], i * STRIDE);
}

function frame(n: V, up: V | undefined, turn: number): [V, V] {
  const home: V = Math.abs(n[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0], flat = (v: V) => unit(along(v, n, -dot(v, n)));
  const t = (up && flat(up)) || flat(home)!, r = cross(t, n), c = Math.cos(turn), s = Math.sin(turn);
  return [along(scale(r, c), t, s), along(scale(t, c), r, -s)];
}
const turnFor = (d: Decal, given: number | undefined, spin: boolean, r: () => number) => given ?? (d.orient === 'free' || (spin && d.orient === 'along') ? r() * Math.PI * 2 : 0);

const STEP = 0.07, SPAN = 1.5, WALL_DEPTH = 0.012, GROUND_DEPTH = 0.035;
type Height = (x: number, z: number) => number;

function surfaceAt(x: number, z: number, hw: number, hgt: Height) {
  const h0 = hgt(x, z), e = Math.min(0.4, Math.max(0.15, hw));
  const slope = (dx: number, dz: number) => {
    const p = (hgt(x + dx * e, z + dz * e) - h0) / e, m = (h0 - hgt(x - dx * e, z - dz * e)) / e;
    const P = Math.abs(p) < 0.35, M = Math.abs(m) < 0.35;
    return P && M ? (p + m) / 2 : P ? p : M ? m : 0;
  };
  const sx = slope(1, 0), sz = slope(0, 1);
  let steps = 0, bent = 0;
  const at = (px: number, pz: number) => {
    const ox = px - x, oz = pz - z, base = h0 + sx * ox + sz * oz, dev = hgt(px, pz) - base;
    if (!(Math.abs(dev) < STEP + 0.02 * Math.hypot(ox, oz))) { steps++; return base; }
    bent = Math.max(bent, Math.abs(dev));
    return base + dev;
  };
  return { h0, at, flat: (px: number, pz: number) => h0 + sx * (px - x) + sz * (pz - z), get steps() { return steps; }, get bent() { return bent; } };
}

function drape(d: Decal, L: Look, x: number, z: number, R: V, U: V, hgt: Height, indoor: boolean) {
  const S = surfaceAt(x, z, Math.min(L.w, L.h) / 2, hgt);
  const P = (u: number, v: number, y: Height): V => { const a = (u - 0.5) * L.w, b = (v - 0.5) * L.h, px = x + R[0] * a + U[0] * b, pz = z + R[2] * a + U[2] * b; return [px, y(px, pz), pz]; };
  let na = Math.min(5, Math.ceil(L.w / SPAN)), nb = Math.min(6, Math.ceil(L.h / SPAN));
  for (let j = 0; j <= nb * 2; j++) for (let i = 0; i <= na * 2; i++) P(i / (na * 2), j / (nb * 2), S.at);
  const flat = S.bent < 0.01;
  if (flat) na = nb = 1;
  const c: V[] = [];
  for (let j = 0; j <= nb; j++) for (let i = 0; i <= na; i++) c.push(P(i / na, j / nb, flat ? S.flat : S.at));
  const out = new Float32Array(na * nb * STRIDE), C = (i: number, j: number) => c[j * (na + 1) + i];
  for (let j = 0; j < nb; j++) for (let i = 0; i < na; i++)
    put(out, j * na + i, d, L, C(i, j), C(i + 1, j), C(i, j + 1), C(i + 1, j + 1), GROUND_DEPTH, indoor, i / na, j / nb, (i + 1) / na, (j + 1) / nb);
  return { out, steps: S.steps };
}

export function ribbon(total: number, natural: number): [number, number, number, number][] {
  if (total < natural * 1.3) return [[0, total, 0, 1]];
  const E = 0.35, cap = natural * E, body = total - 2 * cap;
  let n = Math.max(1, Math.round((body / (natural * (1 - 2 * E))) / 1.3));
  if (n % 2 === 0) n++;
  const out: [number, number, number, number][] = [[0, cap, 0, E]];
  for (let i = 0; i < n; i++) out.push([cap + (body * i) / n, cap + (body * (i + 1)) / n, i % 2 ? 1 - E : E, i % 2 ? E : 1 - E]);
  out.push([total - cap, total, 1 - E, 1]);
  return out;
}

class Group implements DecalGroup {
  private list: Placed[] = [];
  private shown = true;
  private s: Store;
  constructor(s: Store) { this.s = s; }
  get count() { return this.list.length; }
  get visible() { return this.shown; }
  set visible(v: boolean) { if (v !== this.shown) { this.shown = v; this.s.touchAll(this.list); } }
  clear() { if (this.list.length) this.s.remove(this.list); this.list = []; }

  private choose(kind: string, seed: number | undefined, x: number, y: number, z: number, o: Partial<GroundDecalOpts & DecalPlacement>, on: Side = 'ground', suits?: (d: Decal) => boolean) {
    const sd = seed ?? hash(x, z, Math.round(y * 64)), ground = on === 'ground' && !o.height && !o.indoor;
    const d = this.s.pick(kind, sd, on, suits, () => o.on ?? (ground ? this.s.host.surface?.(x, z, o.y) : undefined));
    const L = d && look(this.s, d, o, rng(sd ^ 0x5bd1e995));
    return d && L ? { d, L } : null;
  }
  private keep(d: Decal, L: Look, x: number, z: number, q: Float32Array | (() => Float32Array), margin = 0) {
    const e: Placed = { d, x, z, range: L.range, margin, order: L.order, g: this, q: typeof q === 'function' ? null : q, bake: typeof q === 'function' ? q : undefined };
    this.list.push(e); this.s.insert(e);
    return d;
  }
  private height(o: { y?: number; height?: Height }): Height { return o.height ?? ((x, z) => this.s.host.ground(x, z, o.y)); }

  add(p: DecalPlacement) {
    if (!p?.at || !this.s.cat.all.length) return null;
    const at = vec(p.at);
    if (!at.every(Number.isFinite)) return null;
    if (!p.normal) {
      const up = p.up && vec(p.up);
      return this.ground(p.kind, at[0], at[2], { ...p, y: at[1], yaw: up ? Math.atan2(-up[0], -up[2]) + (p.rotation ?? 0) : p.rotation });
    }
    const n = unit(vec(p.normal)), c = n && this.choose(p.kind, p.seed, at[0], at[1], at[2], p, n[1] > 0.7 ? 'ground' : 'wall');
    if (!n || !c) return null;
    const { d, L } = c, wall = Math.abs(n[1]) < 0.7, [r, u] = frame(n, p.up && vec(p.up), turnFor(d, p.rotation ?? (wall && d.kind === 'scuff' ? 0 : undefined), false, L.r));
    const mid = along(at, u, lift(p.anchor ?? d.anchor) * L.h), K = (a: number, b: number) => along(along(mid, r, a * L.w / 2), u, b * L.h / 2);
    const q = new Float32Array(STRIDE);
    put(q, 0, d, L, K(-1, -1), K(1, -1), K(-1, 1), K(1, 1), p.depth ?? (n[1] > 0.7 && !p.indoor ? GROUND_DEPTH : WALL_DEPTH), !!p.indoor);
    return this.keep(d, L, mid[0], mid[2], q, Math.hypot(L.w, L.h) / 2);
  }

  ground(kind: string, x: number, z: number, o: GroundDecalOpts = {}) {
    if (!Number.isFinite(x + z) || !this.s.cat.all.length) return null;
    const c = this.choose(kind, o.seed, x, 0, z, o);
    if (!c) return null;
    const { d, L } = c, [r, u] = frame([0, 1, 0], undefined, turnFor(d, o.yaw, true, L.r));
    const k = lift(o.anchor ?? d.anchor) * L.h, cx = x + u[0] * k, cz = z + u[2] * k, hgt = this.height(o);
    let q: Float32Array | (() => Float32Array) = () => drape(d, L, cx, cz, r, u, hgt, !!o.indoor).out;
    if (o.fit) { const b = drape(d, L, cx, cz, r, u, hgt, !!o.indoor); if (b.steps) return null; q = b.out; }
    return this.keep(d, L, cx, cz, q, Math.hypot(L.w, L.h) / 2);
  }

  track(kind: string, path: readonly (readonly [number, number])[], o: TrackOpts = {}) {
    if (!path || path.length < 2 || !this.s.cat.all.length) return 0;
    const c = this.choose(kind, undefined, path[0][0], 0, path[0][1], { ...o, size: o.width }, 'ground', (v) => v.size[1] > v.size[0] * 1.4);
    if (!c) return 0;
    const { d, L } = c, hgt = this.height(o), gauge = o.gauge ?? (d.kind.startsWith('tyre') && L.w < 0.8 ? 1.55 : 0);
    const cum = [0];
    for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const total = cum[cum.length - 1];
    if (!(total > 0.2)) return 0;
    const pt = (s: number) => {
      s = Math.min(total, Math.max(0, s));
      let i = 1; while (i < path.length - 1 && cum[i] < s) i++;
      const t = (s - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
      return [path[i - 1][0] + (path[i][0] - path[i - 1][0]) * t, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * t];
    };
    const [hw, len] = [L.w / 2, L.h];
    const sides = gauge > 0 ? [-gauge / 2, gauge / 2] : [0];
    for (const side of sides) {
      const cut = side ? L.r() * Math.min(1, total * 0.1) : 0, from = side > 0 ? cut : 0, span = total - cut;
      const segs = ribbon(span, len), edge = (s: number): [V, V] => {
        const p = pt(s), a = pt(s - 0.4), b = pt(s + 0.4), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l;
        const cx = p[0] + rx * side, cz = p[1] + rz * side, y = hgt(cx, cz);
        const at = (k: number): V => { const x = cx + rx * k, z = cz + rz * k, h = hgt(x, z); return [x, Math.abs(h - y) < STEP ? h : y, z]; };
        return [at(-hw), at(hw)];
      };
      for (let g = 0; g < segs.length;) {
        const start = segs[g][0]; let end = g + 1;
        while (end < segs.length && segs[end][1] - start < 12) end++;
        const part = segs.slice(g, end), stop = part[part.length - 1][1], mid = pt(from + (start + stop) / 2);
        this.keep(d, L, mid[0], mid[1], () => {
          const steps = part.map(([a, b]) => Math.max(1, Math.ceil((b - a) / 1)));
          const out = new Float32Array(steps.reduce((m, v) => m + v, 0) * STRIDE);
          let prev = edge(from + start), q = 0;
          part.forEach(([a, b, v0, v1], i) => {
            for (let k = 0; k < steps[i]; k++) {
              const f0 = k / steps[i], f1 = (k + 1) / steps[i], next = edge(from + a + (b - a) * f1);
              put(out, q++, d, L, prev[0], prev[1], next[0], next[1], GROUND_DEPTH, false, 0, v0 + (v1 - v0) * f0, 1, v0 + (v1 - v0) * f1);
              prev = next;
            }
          });
          return out;
        }, (stop - start) / 2 + Math.abs(side));
        g = end;
      }
    }
    return sides.length;
  }

  scatter(kind: string, x: number, z: number, radius: number, count: number, o: GroundDecalOpts & { where?: (x: number, z: number) => boolean } = {}) {
    if (!this.s.cat.find(kind, 'ground').length) return 0;
    const r = rng(o.seed ?? hash(x, z, count)); let n = 0;
    for (let i = 0; i < count * 3 && n < count; i++) {
      const a = r() * Math.PI * 2, dist = radius * Math.sqrt(r()), px = x + Math.cos(a) * dist, pz = z + Math.sin(a) * dist, k = 0.8 + r() * 0.4, seed = Math.floor(r() * 1e9);
      if (o.where && !o.where(px, pz)) continue;
      const size = o.size === undefined ? undefined : typeof o.size === 'number' ? o.size * k : ([o.size[0] * k, o.size[1] * k] as const);
      if (this.ground(kind, px, pz, { fit: true, ...o, size, scale: (o.scale ?? 1) * k, seed })) n++;
    }
    return n;
  }

  cast(kind: string, from: DecalVec, dir: DecalVec, maxDist = 10, o: Omit<DecalPlacement, 'kind' | 'at' | 'normal'> = {}) {
    if (!this.s.cat.find(kind).length) return null;
    const dn = unit(vec(dir)), hit = dn && this.s.host.cast(vec(from), dn, maxDist);
    return hit ? this.add({ ...o, kind, at: hit.at, normal: hit.normal }) : null;
  }
}
