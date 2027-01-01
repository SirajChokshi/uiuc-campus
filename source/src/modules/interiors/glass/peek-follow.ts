
import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { isCut } from '../../../core/inset-mesh.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { reseated, unmoved } from '../hillclimb/walkin-dh-deps-peek.ts';
import { shiftOf } from '../hillclimb/walkin-dh-deps.ts';
import type { Steps } from '../hero-pace.ts';
import type { P3, PeekBox, PeekSite, PeekWindow } from './peek-api.ts';
import { isGlassName, isStandInName } from './peek-glass.ts';
import { ahead, along, facing, front, offset, openingOf, rise, rising, spread as reachOut, upright, type Opening } from './peek-opening.ts';
import { AROUND_GLASS, changedRuns, lostGlass, redivide, refitGlass } from './peek-refit-glass.ts';
import { AROUND, behindWall, behindWindow, type Back, backingArea, backingOf, backsOf, recordedBacks, unchanged, needsGlass, planned, refitInterior, settle, type Backing, type Refit } from './peek-refit.ts';
import { offered } from './peek-refit-needs.ts';
import { formFor, formsOf } from './peek-variants.ts';

const REACH = 1;
const PIVOT = 3;
const BLIND = 0.5;
const SAME = 0.08;
const SLACK = 0.12;
const BATCH = 3000;

export type Anchor = [number, number, number, number, number, number, number];
export type Pane = [number, number, number, number, number, number];

export interface Measured {
  key: string;
  inner: Anchor[];
  outer?: P3;
  revision?: unknown;
  panes?: (Pane | null)[];
  kinds?: ('clear' | 'opaque')[];
  had?: string[];
  stand?: [number, number];
  others?: string[];
  backing?: Backing;
}

let records: Record<string, Measured[]> | null = null;
function recorded(): Record<string, Measured[]> {
  if (records) return records;
  let files: Record<string, Measured[]>;
  try { files = import.meta.glob<Measured[]>('./measured/*.json', { eager: true, import: 'default' }); } catch {
    const fs = (globalThis as { process?: { getBuiltinModule?(m: string): { existsSync(d: URL): boolean; readdirSync(d: URL): string[]; readFileSync(f: URL, e: string): string } } }).process?.getBuiltinModule?.('node:fs');
    const dir = new URL('./measured/', import.meta.url);
    files = fs?.existsSync(dir) ? Object.fromEntries(fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(fs.readFileSync(new URL(f, dir), 'utf8'))])) : {};
  }
  records = {};
  for (const [f, list] of Object.entries(files)) records[f.slice(f.lastIndexOf('/') + 1, -5)] = list;
  return records;
}
export const remember = (interior: string, list: Measured[]) => { recorded()[interior] = list; };

export function keyOf(s: PeekSite) {
  const t = JSON.stringify([s.hero, s.origin, s.shift ?? [0, 0, 0], s.level, s.windows.map((w) => [w.at, w.yaw, w.width, w.height, w.depth ?? 0, ...(w.tilt ? [w.tilt] : [])]), s.glass ?? null, s.standIn ?? null]);
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}
const carried = new WeakMap<PeekSite, Measured>();
const recordOf = (s: PeekSite) => carried.get(s) ?? recorded()[s.interior]?.find((m) => m.key === keyOf(s));
export const measuredOf = recordOf;

const add = (a: readonly number[], b: readonly number[]): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: readonly number[], b: readonly number[]): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: readonly number[]) => Math.hypot(a[0], a[1], a[2]);
const r3 = (v: number) => Math.round(v * 1000) / 1000 + 0;
const median = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];
const alike = (a: number, b: number, k = 0.2) => Math.abs(a - b) <= Math.max(0.15, k * Math.max(a, b));


const anchorsOf = (spec: HeroSpec): Anchor[] => (spec.windows ?? []).filter((w) => w.n).map((w) => [w.at[0], w.y, w.at[1], w.w, w.h, w.n![0], w.n![1]]);

export function innerOf(s: PeekSite, spec: HeroSpec): Anchor[] {
  const sh = s.shift ?? [0, 0, 0], O = s.windows.map(openingOf);
  return anchorsOf(spec).filter((a) => O.some((o) => {
    const x = a[0] + sh[0], z = a[2] + sh[2];
    return -(a[5] * o.n[0] + a[6] * o.n[1]) > 0.9 && Math.abs(ahead(o, x, z)) < 1.5 + reachOut(o) && Math.abs(along(o, x, z)) < o.hw + a[3] / 2 && Math.abs(a[1] + sh[1] - o.c[1]) < upright(o) + a[4] / 2;
  })).slice(0, 24).map((a) => a.map(r3) as Anchor);
}

function movedInner(was: Anchor[], now: Anchor[], guesses: P3[]): P3 | null {
  if (!was.length) return null;
  const twin = (a: Anchor, b: Anchor) => a[5] * b[5] + a[6] * b[6] > 0.98 && alike(a[3], b[3]) && alike(a[4], b[4]);
  const tries = [...guesses];
  for (const a of was.slice(0, 6)) for (const b of now) if (twin(a, b)) { const d = sub(b, a); if (len(d) <= REACH + SAME) tries.push(d); }
  let best: P3[] = [], cost = Infinity;
  for (const d of tries) {
    const got: P3[] = [];
    let c = len(d) * 0.01;
    for (const a of was) {
      const at = add(a, d);
      let near: Anchor | null = null, gap = SAME;
      for (const b of now) { const g = Math.hypot(b[0] - at[0], b[1] - at[1], b[2] - at[2]); if (g <= gap && twin(a, b)) { gap = g; near = b; } }
      if (near) { got.push(sub(near, a)); c += gap; }
    }
    if (got.length > best.length || (got.length === best.length && c < cost)) { best = got; cost = c; }
  }
  if (!best.length || best.length < Math.ceil(was.length * 0.75)) return null;
  const d: P3 = [0, 1, 2].map((k) => median(best.map((g) => g[k]))) as P3;
  return len(d) <= REACH ? d : null;
}

function guessedInner(s: PeekSite, now: Anchor[], d: P3): P3 | null {
  if (len(d) > BLIND) return null;
  const sh = s.shift ?? [0, 0, 0], O = s.windows.map(openingOf);
  const score = (m: P3) => {
    let hits = 0, err = 0;
    for (const o of O) {
      let e = Infinity;
      for (const a of now) {
        if (-(a[5] * o.n[0] + a[6] * o.n[1]) < 0.95) continue;
        const x = a[0] + sh[0] - m[0], z = a[2] + sh[2] - m[2], u = Math.abs(along(o, x, z)), v = Math.abs(a[1] + sh[1] - m[1] - o.c[1]), f = Math.abs(ahead(o, x, z));
        if (u < 0.3 && v < 0.3 && f < 0.6 + reachOut(o) * 0.5 && alike(a[3], o.hw * 2, 0.35)) e = Math.min(e, Math.hypot(u, v, f * 0.5));
      }
      if (e < Infinity) { hits++; err += e; }
    }
    return { hits, err: hits ? err / hits : Infinity };
  };
  const stayed = score([0, 0, 0]), went = score(d), need = Math.max(1, Math.ceil(O.length * 0.6));
  const [win, lose, m] = went.hits > stayed.hits || (went.hits === stayed.hits && went.err < stayed.err) ? [went, stayed, d] : [stayed, went, [0, 0, 0] as P3];
  return win.hits >= need && win.err < 0.2 && (win.hits > lose.hits || lose.err - win.err > 0.05) ? m : null;
}

const plans = new WeakMap<PeekSite, Refit>();
function drift(f: PeekSite, spec: HeroSpec, m: Measured): P3 | null {
  const now = backsOf(spec);
  if (m.inner.length < 2 || !now.length || unchanged(m, now)) return null;
  const d = movedInner(m.inner, now.map((b) => b.a), [[0, 0, 0]]);
  if (!d || len(d) <= SAME) return null;
  const sh = f.shift ?? [0, 0, 0], full = backingArea(f, recordedBacks(m)), here = backingArea(f, now), there = backingArea(f, now, sub(sh, d));
  return there > here + full * 0.1 && there > full * 0.8 ? d : null;
}
const planOf = (f: PeekSite, spec: HeroSpec) => {
  try {
    const m = recordOf(f), d = m?.inner?.length ? drift(f, spec, m) : null;
    if (!d) return refitInterior(f, spec, m);
    const R = refitInterior({ ...f, shift: sub(f.shift ?? [0, 0, 0], d) }, spec, m, d);
    if (R) backs.set(R.from, { now: backsOf(spec), went: d });
    return R;
  } catch (err) { console.warn(`[interiors] cannot refit ${f.interior}`, err); return undefined; }
};
export function unbacked(s: PeekSite, spec: HeroSpec, interior: unknown, hero: (id: string) => unknown, e?: AssetEntry) {
  spec = unmoved(spec, shiftOf(spec, e?.extra?.interior));
  const o = offered(s, spec, e), f = o && formFor(o, spec.origin, interior, hero);
  return !!f && planOf(f, spec) === null;
}

const backs = new WeakMap<PeekSite, { now: Back[]; went: P3 }>();

export function followInterior(listed: PeekSite, spec: HeroSpec, interior: unknown, hero: (id: string) => unknown, e?: AssetEntry): PeekSite | null {
  let moved = shiftOf(spec, e?.extra?.interior);
  if (moved && formFor(listed, spec.origin, interior, hero) && !formFor(listed, unmoved(spec, moved).origin, interior, hero)) moved = 0;
  const f = follow(listed, unmoved(spec, moved), interior, hero, e);
  if (!f || !moved) return f;
  const out = reseated(f, moved), m = recordOf(f);
  if (m) carried.set(out, m);
  seated.set(out, { f, moved });
  return out;
}
const seated = new WeakMap<PeekSite, { f: PeekSite; moved: number }>();

function follow(listed: PeekSite, spec: HeroSpec, interior: unknown, hero: (id: string) => unknown, e?: AssetEntry): PeekSite | null {
  const s = offered(listed, spec, e);
  if (!s) return null;
  const exact = formFor(s, spec.origin, interior, hero);
  if (exact) {
    const R = planOf(exact, spec);
    if (R !== null && recordOf(exact) && !backs.has(R?.from ?? exact)) backs.set(R?.from ?? exact, { now: backsOf(spec), went: ZERO });
    if (!R) return R === null ? null : exact;
    const out = planned(R);
    const m = recordOf(exact)!;
    plans.set(out, R); carried.set(out, m); carried.set(R.from, m);
    return out;
  }
  const now = anchorsOf(spec);
  if (!now.length) return null;
  for (const f of formsOf(s) ?? []) {
    if (!formFor(f, f.origin, interior, hero) || !spec.levels.some((l) => l.level === f.level)) continue;
    const d = sub(spec.origin, f.origin), m = recordOf(f);
    if (len(d) > PIVOT) continue;
    const moved = m?.inner.length ? movedInner(m.inner, now, [[0, 0, 0], d]) : guessedInner(f, now, d);
    if (!moved) continue;
    const out: PeekSite = { ...f, origin: [spec.origin[0], spec.origin[1], spec.origin[2]], shift: sub(f.shift ?? [0, 0, 0], moved) };
    if (m) carried.set(out, m);
    return out;
  }
  return null;
}


const USUAL = {} as PeekSite;
const NOT_GLASS = /decal|grime|vinyl|poster|sticker|neon|film|print|frost|opaque|spandrel|mirror|stained|rail|canopy|skylight|frame|water|shadow|foliage|leaf|leaves|net|fence|mesh|grate|smoke|light|glow|halo|beam|puddle|web/i;
const PANE = /(^|_)(panes?|glaz\w*|vitrine|transom)(_|\d|$)/i;
const HUNG = /neon|poster|decal|sticker|vinyl|sign|marquee|lamp|letter|logo|menu|(^|_)art(_|$)|clock|exit/i;
const ROOMY = /room|furn|inside|interior|_int$|int_|shell|goods|stock|lobby|foyer|shop|store|fit|floor|wall|ceil|backdrop|props/i;

const nameOf = (m: THREE.Mesh) => m.name || (m.material as THREE.Material).name;
const usable = (o: THREE.Object3D): o is THREE.Mesh => {
  const m = o as THREE.Mesh, g = m.geometry;
  return !!m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && !!g?.index && !!g.attributes.position && !isCut(g) && g.drawRange.start === 0 && g.drawRange.count >= g.index.count && g.groups.length <= 1;
};
const seeThrough = (m: THREE.Mesh) => { const t = m.material as THREE.Material; return t.transparent && t.opacity < 0.9; };
const kindOf = (m: THREE.Mesh) => (seeThrough(m) ? 'clear' as const : 'opaque' as const);
const glassy = (m: THREE.Mesh) => { const n = nameOf(m); return isGlassName(USUAL, n) || (seeThrough(m) && PANE.test(n) && !NOT_GLASS.test(n) && !/^emissive/i.test(n)); };
const roomy = (n: string) => !HUNG.test(n) && !isGlassName(USUAL, n) && (isStandInName(USUAL, n) || (/^emissive_/i.test(n) && ROOMY.test(n)) || /^(interior|inside|lobby)(_|$)|_(interior|inside)$/i.test(n));

const stem = (n: string) => n.toLowerCase().replace(/^emissive_always_/, 'emissive_').replace(/([._-]?(v|r|rev)?\d+)+$/, '').replace(/_(deep|back|rear|far|near|front|inner|outer|main|new|alt|lower|ground)$/, '').replace(/furniture|furnishings|furnishing/, 'furn').replace(/(room|window|wall|floor)s\b/, '$1');
const kin = (list: string[], n: string) => list.some((l) => stem(l) === stem(n));

const boxesOf = (s: PeekSite): PeekBox[] => (Array.isArray(s.clear) ? s.clear : [s.clear]);
const inBox = (b: PeekBox, x: number, y: number, z: number) => x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2];

function* each(m: THREE.Mesh, origin: readonly number[], f: (t: Float64Array) => void): Steps {
  const P = m.geometry.attributes.position, I = m.geometry.index!.array, e = new THREE.Matrix4().makeTranslation(origin[0], origin[1], origin[2]).multiply(m.matrix).elements, t = new Float64Array(9);
  const raw = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.array instanceof Float32Array && P.itemSize === 3 ? P.array : null;
  for (let i = 0; i + 2 < I.length; i += 3) {
    if (i && i % (BATCH * 3) === 0) yield;
    for (let k = 0; k < 3; k++) {
      const j = I[i + k], x = raw ? raw[j * 3] : P.getX(j), y = raw ? raw[j * 3 + 1] : P.getY(j), z = raw ? raw[j * 3 + 2] : P.getZ(j);
      t[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    f(t);
  }
}

interface Tri { name: string; u0: number; u1: number; v0: number; v1: number; d: number; a: number }

function* gather(O: Opening[], list: THREE.Mesh[], origin: readonly number[], margin: number): Steps<Tri[][]> {
  const out: Tri[][] = O.map(() => []);
  for (const m of list) {
    const name = nameOf(m), g = m.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const c = g.boundingSphere!.center.clone().applyMatrix4(m.matrix), r = g.boundingSphere!.radius * m.matrix.getMaxScaleOnAxis() + margin + 1;
    c.x += origin[0]; c.y += origin[1]; c.z += origin[2];
    const near = O.map((o, i) => i).filter((i) => { const o = O[i]; return Math.abs(front(o, c.x, c.y, c.z)) < r + o.depth && Math.abs(along(o, c.x, c.z)) < r + o.hw && Math.abs(rise(o, c.x, c.y, c.z)) < r + o.hh; });
    if (!near.length) continue;
    yield* each(m, origin, (t) => {
      const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-8) return;
      const cx = (t[0] + t[3] + t[6]) / 3, cy = (t[1] + t[4] + t[7]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
      for (const i of near) {
        const o = O[i];
        if (Math.abs(facing(o, nx, ny, nz)) / l <= 0.9) continue;
        const d = front(o, cx, cy, cz);
        if (Math.abs(d) > o.depth + margin || Math.abs(along(o, cx, cz)) > o.hw + margin + SLACK || Math.abs(rise(o, cx, cy, cz)) > o.hh + margin + SLACK) continue;
        const u = [0, 3, 6].map((k) => along(o, t[k], t[k + 2])), v = [0, 3, 6].map((k) => rise(o, t[k], t[k + 1], t[k + 2]));
        out[i].push({ name, u0: Math.min(...u), u1: Math.max(...u), v0: Math.min(...v), v1: Math.max(...v), d, a: l / 2 });
      }
    });
  }
  return out;
}

const local = (o: Opening, d: readonly number[]) => [-o.n[1] * d[0] + o.n[0] * d[2], rising(o, d[0], d[1], d[2]), facing(o, d[0], d[1], d[2])];
const world = offset;

function paneIn(o: Opening, tris: Tri[], names: Set<string>, d: readonly number[]): Pane | null {
  const [du, dv, dd] = local(o, d);
  let p: Pane | null = null, sum = 0;
  for (const t of tris) {
    if (!names.has(t.name) || Math.abs(t.d - dd) > o.depth || t.u0 - du < -o.hw - SLACK || t.u1 - du > o.hw + SLACK || t.v0 - dv < -o.hh - SLACK || t.v1 - dv > o.hh + SLACK) continue;
    if (!p) p = [t.u0 - du, t.u1 - du, t.v0 - dv, t.v1 - dv, 0, 0];
    p[0] = Math.min(p[0], t.u0 - du); p[1] = Math.max(p[1], t.u1 - du); p[2] = Math.min(p[2], t.v0 - dv); p[3] = Math.max(p[3], t.v1 - dv);
    p[5] += t.a; sum += t.d * t.a;
  }
  if (p) p[4] = sum / p[5] - dd;
  return p;
}

function sheets(tris: Tri[], names: Set<string>): Pane[] {
  const mine = tris.filter((t) => names.has(t.name)).slice(0, 400), up = mine.map((_, i) => i);
  const top = (i: number): number => (up[i] === i ? i : (up[i] = top(up[i])));
  const G = 0.1;
  for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) {
    const a = mine[i], b = mine[j];
    if (Math.abs(a.d - b.d) < 0.1 && a.u0 <= b.u1 + G && b.u0 <= a.u1 + G && a.v0 <= b.v1 + G && b.v0 <= a.v1 + G) up[top(j)] = top(i);
  }
  const all = new Map<number, Pane>();
  mine.forEach((t, i) => {
    const k = top(i), p = all.get(k);
    if (!p) all.set(k, [t.u0, t.u1, t.v0, t.v1, t.d * t.a, t.a]);
    else { p[0] = Math.min(p[0], t.u0); p[1] = Math.max(p[1], t.u1); p[2] = Math.min(p[2], t.v0); p[3] = Math.max(p[3], t.v1); p[4] += t.d * t.a; p[5] += t.a; }
  });
  return [...all.values()].map((p) => { p[4] /= p[5]; return p; });
}

const samePane = (a: Pane, b: Pane, k = SAME) => [0, 1, 2, 3].every((i) => Math.abs(a[i] - b[i]) <= k) && Math.abs(a[4] - b[4]) <= k && alike(a[5], b[5], 0.25);

function movedOuter(O: Opening[], T: Tri[][], names: Set<string>, was: (Pane | null)[], guesses: P3[], reach: number, k: number): P3 | null {
  const idx = was.map((_, i) => i).filter((i) => was[i]);
  if (!idx.length) return null;
  const fit = (d: P3) => idx.filter((i) => { const p = paneIn(O[i], T[i], names, d); return p && samePane(was[i]!, p, k); });
  const tries = guesses.filter((d) => len(d) > 0.01 && len(d) <= reach + k);
  for (const i of idx.slice(0, 6)) {
    const w = was[i]!;
    for (const p of sheets(T[i], names)) {
      if (!alike(p[1] - p[0], w[1] - w[0], 0.1) || !alike(p[3] - p[2], w[3] - w[2], 0.1)) continue;
      const d = world(O[i], (p[0] + p[1] - w[0] - w[1]) / 2, (p[2] + p[3] - w[2] - w[3]) / 2, p[4] - w[4]);
      if (len(d) > 0.01 && len(d) <= reach + k && !tries.some((q) => len(sub(q, d)) < 0.02)) tries.push(d);
    }
  }
  let best: P3 | null = null, hits: number[] = [];
  for (const d of tries.sort((a, b) => len(a) - len(b)).slice(0, 40)) { const h = fit(d); if (h.length > hits.length) { hits = h; best = d; } }
  if (!best || hits.length < Math.ceil(idx.length * 0.75)) return null;
  const ds = hits.map((i) => { const w = was[i]!, p = paneIn(O[i], T[i], names, best!)!; return add(best!, world(O[i], (p[0] + p[1] - w[0] - w[1]) / 2, (p[2] + p[3] - w[2] - w[3]) / 2, p[4] - w[4])); });
  const d = [0, 1, 2].map((j) => median(ds.map((q) => q[j]))) as P3;
  const out = fit(d).length >= hits.length ? d : best;
  return len(out) <= reach ? out : null;
}

function* spread(s: PeekSite, list: THREE.Mesh[], origin: readonly number[]): Steps<Map<string, { inside: number; all: number }>> {
  const boxes = boxesOf(s), out = new Map<string, { inside: number; all: number }>();
  for (const m of list) {
    const n = nameOf(m), q = out.get(n) ?? { inside: 0, all: 0 };
    out.set(n, q);
    yield* each(m, origin, (t) => {
      const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
      const a = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
      q.all += a;
      if (boxes.some((b) => inBox(b, (t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3))) q.inside += a;
    });
  }
  return out;
}

const ZERO: P3 = [0, 0, 0];
const carry = <B extends PeekBox>(b: B, d: P3): B => ({ ...b, min: add(b.min, d), max: add(b.max, d) });

export function* measure(s: PeekSite, spec: HeroSpec, level?: THREE.Object3D, origin?: readonly number[], revision?: unknown): Steps<Measured> {
  const m: Measured = { key: keyOf(s), inner: innerOf(s, spec) };
  if (m.inner.length) m.backing = backingOf(s, spec);
  if (!level || !origin) return m;
  const list = level.children.filter(usable), O = s.windows.map(openingOf), glass = list.filter((q) => isGlassName(s, nameOf(q)));
  const names = new Set(glass.map(nameOf)), T = yield* gather(O, glass, origin, 0);
  m.outer = [origin[0], origin[1], origin[2]];
  if (revision !== undefined) m.revision = revision;
  m.panes = O.map((o, i) => (paneIn(o, T[i], names, ZERO)?.map(r3) as Pane | undefined) ?? null);
  m.kinds = [...new Set(glass.map(kindOf))].sort();
  m.had = [...new Set(list.map(nameOf))].filter((n) => isGlassName(s, n) || isStandInName(s, n)).sort();
  const st = [...(yield* spread(s, list.filter((q) => !isGlassName(s, nameOf(q)) && isStandInName(s, nameOf(q))), origin)).values()];
  const inside = st.reduce((a, q) => a + q.inside, 0), whole = st.reduce((a, q) => a + q.all, 0);
  if (inside > 0) m.stand = [Math.round(inside * 10) / 10, r3(inside / whole)];
  m.others = [...new Set(list.filter((q) => { const n = nameOf(q); return !isGlassName(s, n) && !isStandInName(s, n) && (glassy(q) || roomy(n) || kin(s.standIn ?? [], n) || kin(s.glass ?? [], n)); }).map(nameOf))].sort();
  return m;
}

export function* followExterior(s: PeekSite, level: THREE.Object3D, origin: readonly number[], revision?: unknown): Steps<PeekSite> {
  const rec = recordOf(s), m = rec?.panes?.length === s.windows.length ? rec : undefined;
  const drift = m?.outer ? sub(origin, m.outer) : ZERO;
  if (m && revision !== undefined && revision === m.revision && len(drift) < 0.01) return s;

  const list = level.children.filter(usable), have = new Set(list.map(nameOf)), spared = new Set(m?.others ?? []);
  const own = new Set([...have].filter((n) => isGlassName(s, n)));
  const gone = (l: string[], is: (s: PeekSite, n: string) => boolean) => (m?.had ? m.had.filter((n) => is(s, n)) : l).some((n) => !have.has(n));
  const lostGlass = gone(s.glass ?? [], isGlassName);
  const spare = s.glass ? list.filter((q) => {
    const n = nameOf(q);
    if (own.has(n) || spared.has(n) || isStandInName(s, n)) return false;
    if (kin(s.glass!, n)) return true;
    return glassy(q) && (!m?.kinds || m.kinds.includes(kindOf(q)));
  }) : [];
  const O = s.windows.map(openingOf), reach = m ? REACH : 0;
  const T = yield* gather(O, [...list.filter((q) => own.has(nameOf(q))), ...spare], origin, reach);
  const glass = new Set(own);
  let d = ZERO;

  if (m) {
    const was = m.panes!, idx = was.map((_, i) => i).filter((i) => was[i]);
    const filled = (i: number, names: Set<string>, at: P3) => (paneIn(O[i], T[i], names, at)?.[5] ?? 0) >= was[i]![5] * 0.6;
    const adopt = (at: P3) => {
      for (const n of new Set(spare.map(nameOf))) {
        const one = new Set([n]);
        if (idx.some((i) => !filled(i, glass, at) && (paneIn(O[i], T[i], one, at)?.[5] ?? 0) >= was[i]![5] * 0.25)) glass.add(n);
      }
    };
    const kept = () => idx.filter((i) => { const p = paneIn(O[i], T[i], glass, ZERO); return p && samePane(was[i]!, p); }).length;
    adopt(ZERO);
    if (kept() < Math.ceil(idx.length * 0.75)) {
      const all = new Set([...own, ...spare.map(nameOf)]), to = movedOuter(O, T, all, was, [drift], reach, SAME);
      if (to && len(to) > SAME) { d = to; glass.clear(); own.forEach((n) => glass.add(n)); adopt(d); }
    }
  } else {
    const cover = (i: number, names: Set<string>, at: P3) => (paneIn(O[i], T[i], names, at)?.[5] ?? 0) / (4 * O[i].hw * O[i].hh);
    const open = O.filter((_, i) => cover(i, own, ZERO) > 0.2).length;
    if (lostGlass || !open) {
      const shut = O.map((_, i) => i).filter((i) => cover(i, own, ZERO) < 0.2);
      const offers = [...new Set(spare.map(nameOf))]
        .map((n) => { const one = new Set([n]), c = shut.map((i) => cover(i, one, ZERO)); return { n, c, total: c.reduce((x, y) => x + Math.min(1, y), 0) }; })
        .sort((x, y) => y.total - x.total);
      const took = shut.map(() => 0);
      for (const q of offers) {
        if (!shut.some((_, j) => took[j] < 0.2 && q.c[j] >= 0.5)) continue;
        glass.add(q.n); q.c.forEach((c, j) => { took[j] += c; });
      }
      if (!open && took.filter((c) => c >= 0.5).length < Math.ceil(O.length / 2)) { glass.clear(); own.forEach((n) => glass.add(n)); }
    }
  }

  let out = s;
  if (len(d) > 0) {
    out = { ...s, shift: add(s.shift ?? ZERO, d), windows: s.windows.map((w) => ({ ...w, at: add(w.at, d) })), clear: Array.isArray(s.clear) ? s.clear.map((b) => carry(b, d)) : carry(s.clear, d) };
    if (s.keepOut) out.keepOut = s.keepOut.map((b) => carry(b, d));
    if (s.keep) out.keep = s.keep.map((b) => carry(b, d));
  }
  if (glass.size > own.size) out = { ...out, glass: [...(s.glass ?? []), ...[...glass].filter((n) => !own.has(n))] };

  if (s.standIn?.length) {
    const named = s.standIn, lost = gone(named, isStandInName);
    const maybe = list.filter((q) => { const n = nameOf(q); return !spared.has(n) && !glass.has(n) && !isStandInName(s, n) && (kin(named, n) || (lost && roomy(n) && (!!m || isStandInName(USUAL, n)))); });
    if (maybe.length) {
      const found = [...(yield* spread(out, maybe, origin))].filter(([, q]) => q.inside > 0.5), take = found.filter(([n, q]) => q.inside >= q.all * (kin(named, n) ? 0.5 : 0.8)).map(([n]) => n);
      if (m?.stand && lost) {
        const rest = found.filter(([n]) => !take.includes(n)), [area, share] = m.stand;
        const still = [...(yield* spread(out, list.filter((q) => isStandInName(s, nameOf(q)) && !glass.has(nameOf(q))), origin)).values()].reduce((x, q) => x + q.inside, 0)
          + found.filter(([n]) => take.includes(n)).reduce((x, [, q]) => x + q.inside, 0);
        const inside = rest.reduce((x, [, q]) => x + q.inside, 0), whole = rest.reduce((x, [, q]) => x + q.all, 0), want = area - still;
        if (rest.length && want > area * 0.3 && inside > want * 0.6 && inside < want * 1.6 && inside / whole > share * 0.6 && inside / whole < share * 1.6 + 0.05) take.push(...rest.map(([n]) => n));
      }
      if (take.length) out = { ...out, standIn: [...named, ...take] };
    }
  }
  if (out !== s && rec) carried.set(out, rec);
  return out;
}

export interface Fitted { s: PeekSite; shift: P3; O: Opening[] }
const fits = new WeakMap<Fitted, { from: PeekSite; shift: P3; level: number }>();

export const isFitted = (q: Fitted, level: THREE.Object3D) => fits.get(q)?.level === level.id;

export function* followGlass(s: PeekSite, level: THREE.Object3D, origin: readonly number[], revision?: unknown): Steps<PeekSite> {
  const walls = new Map<number, PeekWindow[]>(), out = yield* fitGlass(s, level, origin, revision, walls);
  return walls.size ? { ...out, windows: out.windows.flatMap((w, i) => walls.get(i) ?? [w]) } : out;
}
function* fitGlass(s: PeekSite, level: THREE.Object3D, origin: readonly number[], revision: unknown, walls: Map<number, PeekWindow[]>): Steps<PeekSite> {
  const out = yield* followExterior(s, level, origin, revision), m = recordOf(s);
  if (m?.panes?.length !== s.windows.length || (revision !== undefined && revision === m.revision && (!m.outer || len(sub(origin, m.outer)) < 0.01))) return out;
  const glass = level.children.filter(usable).filter((q) => isGlassName(out, nameOf(q))), names = new Set(glass.map(nameOf));
  const O = out.windows.map(openingOf), T = yield* gather(O, glass, origin, 0);
  const now = O.map((o, i) => paneIn(o, T[i], names, ZERO)), b = backs.get(s), runs = changedRuns(out, m.panes, now);
  if (runs.length) {
    const G = yield* gather(runs.map((r) => r.frame), glass, origin, AROUND_GLASS);
    runs.forEach((r, k) => {
      const { back, held } = behindWall(out, r.wall, m, b?.now, b?.went), bays = redivide(out, r.run, r.wall, m.panes!, now, G[k], back, held);
      if (bays) r.run.forEach((i, j) => walls.set(i, j ? [] : bays));
    });
  }
  const idx = O.map((_, i) => i).filter((i) => !walls.has(i) && lostGlass(m.panes![i], now[i]));
  if (!idx.length) return out;
  const W = yield* gather(idx.map((i) => O[i]), glass, origin, AROUND_GLASS);
  return refitGlass(out, idx.map((i, k) => ({ i, was: m.panes![i]!, now: now[i]?.[5] ?? 0, glass: W[k], ...behindWindow(out, i, m, b?.now, b?.went) })));
}

function* settled(R: Refit, level: THREE.Object3D, origin: readonly number[], revision?: unknown): Steps<PeekSite> {
  const walls = new Map<number, PeekWindow[]>(), base = yield* fitGlass(R.from, level, origin, revision, walls), idx = needsGlass(R).filter((i) => !walls.has(i));
  const glass = level.children.filter(usable).filter((q) => isGlassName(base, nameOf(q)));
  const T = idx.length ? yield* gather(idx.map((i) => openingOf(base.windows[i])), glass, origin, AROUND) : [];
  return settle(R, base, (i) => T[idx.indexOf(i)] ?? [], walls) ?? { ...base, windows: [] };
}
export const shutOut = (q: Fitted) => !q.s.windows.length;

export function* refit(q: Fitted, level: THREE.Object3D, origin: readonly number[], revision?: unknown): Steps<boolean> {
  let f = fits.get(q);
  if (!f) fits.set(q, (f = { from: q.s, shift: [...q.shift], level: -1 }));
  if (f.level === level.id) return false;
  let s = f.from;
  const held = seated.get(f.from), from = held?.f ?? f.from, R = plans.get(from);
  try { s = yield* R ? settled(R, level, origin, revision) : followGlass(from, level, origin, revision); if (held) s = s === from ? f.from : reseated(s, held.moved); } catch (err) { console.warn(`[interiors] cannot fit ${f.from.interior} to ${f.from.hero}`, err); }
  const d = sub(s.shift ?? ZERO, f.from.shift ?? ZERO), was = sub(q.s.shift ?? ZERO, f.from.shift ?? ZERO);
  const reshaped = s !== q.s && JSON.stringify(s.windows) !== JSON.stringify(q.s.windows);
  f.level = level.id;
  q.s = s; q.shift = add(f.shift, d); q.O = s.windows.map(openingOf);
  return reshaped || len(sub(d, was)) > 1e-6;
}
