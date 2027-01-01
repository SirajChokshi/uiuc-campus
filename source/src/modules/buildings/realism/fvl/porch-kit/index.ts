
import { MeshBuf, SURF, type P3, type Surf } from '../../../mesh.ts';
import type { Door, Model } from '../../../model.ts';
import type { Edge } from '../../../poly.ts';
import type { PorchFit } from '../../../fixes/porch-fit.ts';
import type { Kit } from '../../../build.ts';
import { standsIn } from '../../../popin/keep.ts';
import { deck, flight, footing, stairRails, type Flight } from './base.ts';
import { joinery, type Finish } from './finish.ts';
import { gable, hip, type Gable } from './gable.ts';
import { lookOf, turnOf, type Look } from './look.ts';
import { Lathe, NO_TOP, wrap, type Pt } from './mesh.ts';
import { balustrade, bracket, coat, column, newel, pier, spandrel } from './parts.ts';

interface Host { m: MeshBuf; col: MeshBuf | null; lod: number; fine: boolean; model: Model; terraced?: boolean; kit?: Kit }
interface Post { s: number; o: number; y0: number; y1: number; r: number; pier?: Surf }
interface Rail { s0: number; o0: number; s1: number; o1: number }

const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
const TAKEN = ['box', 'ebox', 'cyl', 'beam', 'faceTo'] as const;

let probe: MeshBuf | undefined;
function nearest(m: MeshBuf, e: Edge) {
  const p = (probe ??= new MeshBuf(64));
  p.nv = p.ni = 0;
  return !!m.facade?.whole && m.facade.relief(p, e, 0, 0.5, 0, 1, 0.1);
}

const L = new Lathe();
const open = new WeakMap<MeshBuf, () => void>();

export function takePorch(c: Host, o: Door, e: Edge, a: number, b: number, fit: PorchFit, trim: Surf, d = o.depth, K = o.cols) {
  const { m, model } = c;
  const far = !m.facade?.whole;
  if (c.lod || !c.fine || c.col || c.terraced || (far && !standsIn(c)) || m.cuts) return;
  const arch = o.wall.style.arch;
  if ((arch !== 'house' && arch !== 'apartment') || (model as Model & { site?: unknown }).site || o.ramp || o.wall.arc || K?.arc) return;
  if (e.nx * e.tz - e.nz * e.tx > 0 || b - a < 2 || d < 1.2 || fit.ceiling - o.ground - o.rise < 1.9) return;
  const wood = joinery(trim);
  if (!wood) return;
  if (K && !['square', 'tuscan', 'doric', 'plain_round'].includes(K.order)) return;

  const y = o.ground + o.rise, cy = fit.ceiling;
  const posts: Post[] = [], rails: Rail[] = [];
  const piers: { s: number; o: number; f: Surf }[] = [];
  let steps = 0, roofed = false, floored = false, railed = false;
  const g = o.ground, n = Math.ceil(o.rise / 0.17), F: Flight | null = o.rise >= 0.08 ? { a: o.s - o.w / 2 - 0.4, b: o.s + o.w / 2 + 0.4, g, n, r: o.rise / n, t: 0.32, land: d } : null;
  const S = (x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, O = (x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
  const proto = Object.getPrototypeOf(m) as MeshBuf;
  const mine = () => m.col === trim.c && m.surf === trim.s;

  const kept: (() => void)[] = [];
  const hold = <A extends unknown[]>(take: (...args: A) => boolean, draw: (...args: A) => void) => (...args: A) => {
    if (!take(...args)) { draw.apply(m, args); return; }
    const f = { c: m.col, s: m.surf }, st = m.style, bay = m.bay;
    kept.push(() => draw.apply(m.paint(f, st, bay), args));
  };

  m.ebox = hold((f, s0, s1, y0, y1, o0, o1) => {
    if (f !== e) return false;
    if (near(s0, a) && near(s1, b) && near(o0, 0) && near(o1, d)) {
      if (near(y0, g - 1.2) && near(y1, y - 0.08)) return true;
      if (near(y0, y - 0.08) && near(y1, y)) return (floored = true);
    }
    if (F && m.surf === SURF.concrete && near(y0, g - 1.2) && s0 > F.a - 1e-3 && s1 < F.b + 1e-3) {
      if (near(o0, 0) && o1 < d + 1e-3) return true;
      if (near(s0, F.a) && near(s1, F.b) && o1 > d) { steps++; return true; }
    }
    if (near(o0, 0) && near(y0, cy) && near(y1, cy + fit.beam) && near(s0, a - 0.15) && near(s1, b + 0.15) && near(o1, d + 0.15)) return (roofed = true);
    if (!K && near(y0, y) && near(y1, y + 0.9) && near(s1 - s0, 0.5)) { piers.push({ s: (s0 + s1) / 2, o: (o0 + o1) / 2, f: { c: m.col, s: m.surf } }); return true; }
    return false;
  }, proto.ebox);
  m.box = hold((x, y0, z, sx, sy, sz) => {
    if (mine() && sx === sz) {
      const s = S(x, z), out = O(x, z);
      if (sx === 0.045 && rails.length) return true;
      if (K && K.order !== 'square' && near(sx, K.r * 2.5) && (near(y0, y) || near(y0 + sy, cy))) return true;
      if ((!K || K.order === 'square') && near(y0 + sy, cy) && sy > 0.8 && sx >= 0.1) {
        const under = piers.find((p) => near(p.s, s) && near(p.o, out));
        posts.push({ s, o: out, y0, y1: cy, r: sx / 2, pier: under?.f });
        return true;
      }
    }
    return false;
  }, proto.box);
  m.cyl = hold((x, y0, z, r0, _r1, h) => {
    if (!K || !mine() || !near(r0, K.r) || y0 > y + 0.5 || h < 1) return false;
    posts.push({ s: S(x, z), o: O(x, z), y0: y, y1: cy, r: r0 });
    return true;
  }, proto.cyl);
  m.beam = hold((p: P3, q: P3, w: number) => {
    if (F && w === 0.05 && m.surf === SURF.metal) return (railed = true);
    if (!mine()) return false;
    if (w === 0.08 && near(p[1], y + 0.9) && near(q[1], y + 0.9)) { rails.push({ s0: S(p[0], p[2]), o0: O(p[0], p[2]), s1: S(q[0], q[2]), o1: O(q[0], q[2]) }); return true; }
    return w === 0.06 && near(p[1], y + 0.15) && rails.length > 0;
  }, proto.beam);

  const gables: Gable[] = [];
  let slope: Surf | null = null, cover: Surf | null = null;
  m.faceTo = hold((p, _dx, dy) => {
    if (roofed && dy === 1 && p.some((q) => near(O(q[0], q[2]), d + 0.2) && near(q[1], cy + fit.beam))) { cover = { c: m.col, s: m.surf }; return true; }
    if (!roofed || fit.gable <= 0) return false;
    const front = p.filter((q) => near(O(q[0], q[2]), d + 0.22));
    if (front.length < 2) return false;
    if (dy === 1 && p.length === 4) { slope = { c: m.col, s: m.surf }; return true; }
    if (dy === 0 && p.length === 3 && slope) { gables.push({ a: S(p[0][0], p[0][2]), b: S(p[1][0], p[1][2]), y: p[0][1], d: d + 0.22, h: p[2][1] - p[0][1], roof: slope }); return true; }
    return false;
  }, proto.faceTo);

  open.set(m, () => {
    for (const k of TAKEN) delete (m as Partial<MeshBuf>)[k];
    L.far = far;
    const look = lookOf(model, o), plinth = o.wall.style.plinth, base = footing(look, turnOf(model), plinth, o.rise);
    const stairs = (fine: boolean) => {
      if (!F) return;
      flight(L, F, base.steps, wood, base.floor, plinth, fine);
      if (railed && base.steps !== 'cheeks') stairRails(L, F, d - 0.15, look, wood, fine);
    };
    if ((F && steps < n - 1) || (roofed && !floored)) { for (const again of kept) again(); return; }
    if (!roofed) {
      if (posts.length || rails.length || piers.length || floored) { for (const again of kept) again(); return; }
      if (F && (steps || n === 1)) { L.on(m, e); stairs(nearest(m, e)); m.style = m.bay = 0; }
      return;
    }
    const fine = nearest(m, e) && b - a < 16 && (o.main || (model.doors ?? []).filter((q) => q.kind === 'porch').length < 3);
    build(m, e, { a, b, d, y, cy, beam: fit.beam, posts, rails, wood, look, given: !!K, fine, wall: plinth });
    if (cover) hip(L, a, b, d, EAVE[look.cornice] + 0.03, cy + fit.beam + 0.02, fit.pitch - 0.02, cover);
    for (const G of gables) gable(L, G, look.cornice, wood, o.wall.style.wall, fine);
    deck(L, a, b, d, g, y, plinth, base.skirt, wood, base.floor, fine);
    stairs(fine);
    m.style = m.bay = 0;
  });
}

export function givePorch(m: MeshBuf) {
  const f = open.get(m);
  if (!f) return;
  open.delete(m);
  try { f(); } finally { L.far = false; }
}

interface Porch { a: number; b: number; d: number; y: number; cy: number; beam: number; posts: Post[]; rails: Rail[]; wood: Finish; look: Look; given: boolean; fine: boolean; wall: Surf }

function build(m: MeshBuf, e: Edge, P: Porch) {
  const { a, b, d, y, cy, posts, look, fine } = P;
  posts.sort((p, q) => p.s - q.s);
  const drop = posts.length < 2 ? 0 : Math.max(0.1, Math.min(0.22, cy - y - 2.1));
  const line = posts.length ? posts[0].o : d - 0.15;
  L.on(m, e);
  L.shade = (_s, h, o) => {
    const deep = 1 - Math.min(1, Math.max(0, o / d));
    return 1 - 0.4 * deep - 0.15 * Math.max(0, 1 - (cy - h) / 0.6);
  };
  entablature(P, line, drop);

  const half: number[] = [];
  const paired = posts.map((p, i) => !!look.pair && Math.min(i ? p.s - posts[i - 1].s : 9, i < posts.length - 1 ? posts[i + 1].s - p.s : 9) > 2.2);
  posts.forEach((p, i) => { if (paired[i] && !p.pier) p.s = Math.min(b - 0.28, Math.max(a + 0.28, p.s)); });
  for (const [i, p] of posts.entries()) {
    L.frame(p.s, p.o);
    L.shift = (p.s * 0.37) % 1;
    let r = p.r;
    if (p.pier) { pier(L, y, p.y0, 0.25, p.pier); r = 0.19; }
    else if (!P.given) r = look.column === 'tuscan' ? 0.14 : look.column === 'tapered' ? 0.16 : look.column === 'boxed' ? 0.13 : 0.11;
    else if (look.column === 'tapered') r = Math.max(p.r * 1.25, Math.min(0.15, p.r * 1.5));
    else r = Math.max(p.r, Math.min(0.12, p.r * 1.2));
    coat(L, P.wood);
    let w: number;
    if (paired[i]) {
      const q = p.pier ? 0.08 : 0.1, gap = p.pier ? 0.12 : 0.16;
      for (const dir of [-1, 1]) column(L.frame(p.s + dir * gap, p.o), look.column, p.y0, cy - drop, q, fine);
      w = r = gap + q;
    } else w = column(L, look.column, p.y0, cy - drop, r, fine);
    half.push(p.pier ? 0.25 : w);
    if (look.bracket !== 'none' && cy - drop - y > 2.05) {
      const len = Math.max(0.36, Math.min(0.55, cy - drop - y - 1.85)), neck = look.column === 'tapered' ? r * 0.68 : look.column === 'turned' ? r * 0.9 : r;
      for (const dir of [-1, 1]) {
        const next = posts[i + dir];
        if (!next || Math.abs(next.s - p.s) < 1.4) continue;
        L.frame(p.s + dir * (neck - 0.005), p.o, dir, 0);
        bracket(L, look.bracket, cy - drop, len, fine);
      }
    }
  }
  coat(L, P.wood);
  if (look.head && cy - drop - y > 2.05 && cy - y < 3.6) for (let i = 0; i < posts.length - 1; i++) {
    const p = posts[i], q = posts[i + 1], inset = (k: number) => (posts[k].pier ? 0.12 : half[k] - 0.02), s0 = p.s + inset(i), len = q.s - inset(i + 1) - s0;
    if (len < 0.8 || !near(p.o, q.o)) continue;
    const h = look.head === 'arch' ? Math.max(0.2, Math.min(0.4, len * 0.18, cy - drop - y - 1.9)) : 0.22;
    spandrel(L.frame(s0, p.o), look.head, len, cy - drop, h, fine);
  }
  guard(P, half);
}

const EAVE = { crown: 0.26, eave: 0.3, board: 0.24 };

function entablature(P: Porch, line: number, drop: number) {
  const { a, b, d, cy, beam: H, look, fine } = P;
  coat(L, P.wood).frame(0, 0);
  const at = (o: number, t: number, k = 1): Pt => [o, cy + t * H, k];

  const framed = P.posts.length > 1, low = framed ? cy - drop : cy, lid = cy + (framed ? Math.min(0.12, H * 0.5) : 0);
  let sec: Pt[];
  switch (look.cornice) {
    case 'crown': sec = fine
      ? [at(0.04, 0.45, 0.6), at(0.08, 0.47, 0.75), at(0.11, 0.6, 0.85), at(0.2, 0.72, 0.95), at(0.26, 0.76, 0.95), [0.26, cy + H + 0.02, 1]]
      : [at(0.04, 0.45, 0.65), at(0.26, 0.76, 0.95), [0.26, cy + H + 0.02, 1]];
      break;
    case 'eave': sec = [at(0.02, 0.45, 0.5), at(0.3, 0.5, 0.75), [0.3, cy + H + 0.02, 1]];
      break;
    case 'board': sec = [at(0.08, 0.6, 0.65), at(0.24, 0.62, 0.95), [0.24, cy + H + 0.02, 1]];
      break;
    default: { const never: never = look.cornice; return never; }
  }
  const o = sec[0][0];
  wrap(L, a, b, d, [[o, low, 0.95], ...sec]);
  const under = (p: number, q: number, u: number, v: number, h: number, k0: number, k1: number) => L.quad([p, h, u, q, h, u, q, h, v, p, h, v], 0, -1, 0, k0, k1);
  if (!framed) under(a - o, b + o, 0, d + o, cy, 0.7, 0.95);
  else {
    const k = Math.min(0.18, P.posts[0].r * 1.2), s0 = Math.max(a + 0.1, P.posts[0].s + k), s1 = Math.min(b - 0.1, P.posts[P.posts.length - 1].s - k), g = Math.min(d - 0.1, line - k);
    under(s0, s1, 0, g, lid, 0.5, 0.8);
    under(a - o, b + o, g, d + o, low, 0.85, 0.9);
    under(a - o, s0, 0, g, low, 0.75, 0.85); under(s1, b + o, 0, g, low, 0.75, 0.85);
    L.quad([s0, low, g, s1, low, g, s1, lid, g, s0, lid, g], 0, 0, -1, 0.8, 0.6);
    L.quad([s0, low, 0, s0, low, g, s0, lid, g, s0, lid, 0], 1, 0, 0, 0.8, 0.6);
    L.quad([s1, low, 0, s1, low, g, s1, lid, g, s1, lid, 0], -1, 0, 0, 0.8, 0.6);
  }
  if (look.cornice === 'eave' && !L.far) {
    const n = Math.max(1, Math.round((b - a) / 0.6));
    for (let i = 0; i <= n; i++) { const s = a + 0.1 + ((b - a - 0.2) * i) / n; L.box(s - 0.035, s + 0.035, cy + H * 0.05, cy + H * 0.5, d + 0.02, d + 0.27, NO_TOP, 0.75, 0.6); }
  }
}

function guard(P: Porch, half: number[]) {
  const { y, posts, look, fine } = P, ends: [number, number][] = [];
  const postAt = (s: number, o: number) => posts.findIndex((p, i) => Math.hypot(p.s - s, p.o - o) < half[i] + 0.12);
  for (const r of P.rails) {
    let { s0, o0, s1, o1 } = r;
    const front = Math.abs(o1 - o0) < 1e-3;
    if (front && posts.length) {
      const first = posts[0].s, last = posts[posts.length - 1].s;
      if (near(s0, P.a + 0.15) && Math.abs(first - s0) < 0.6) s0 = first;
      if (near(s1, P.b - 0.15) && Math.abs(last - s1) < 0.6) s1 = last;
    } else if (!front && near(o1, P.d - 0.15) && posts.length) {
      const p = posts.find((q) => Math.abs(q.s - s1) < 0.6);
      if (p) { s0 = s1 = p.s; o1 = p.o; }
    }
    if (front && posts.length && posts.every((p) => near(p.o, posts[0].o)) && Math.abs(posts[0].o - o0) < 0.4) o0 = o1 = posts[0].o;
    const len = Math.hypot(s1 - s0, o1 - o0);
    if (len < 0.3 || (s1 - s0) * (r.s1 - r.s0) < 0 || (o1 - o0) * (r.o1 - r.o0) < 0) continue;
    const ds = (s1 - s0) / len, dout = (o1 - o0) / len;
    const stops: [number, number][] = [];
    for (const [t, s, o] of [[0, s0, o0], [len, s1, o1]]) {
      const i = postAt(s, o);
      if (i >= 0) stops.push([t, half[i] - 0.01]);
      else if (o < 0.05) stops.push([t, 0]);
      else {
        stops.push([t, 0.05]);
        if (!ends.some(([u, v]) => Math.hypot(u - s, v - o) < 0.2)) ends.push([s, o]);
      }
    }
    posts.forEach((p, i) => {
      const t = (p.s - s0) * ds + (p.o - o0) * dout, off = Math.abs((p.o - o0) * ds - (p.s - s0) * dout);
      if (off < half[i] && t > half[i] + 0.12 && t < len - half[i] - 0.12) stops.push([t, half[i] - 0.01]);
    });
    stops.sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < stops.length - 1; i++) {
      const t0 = stops[i][0] + stops[i][1], t1 = stops[i + 1][0] - stops[i + 1][1];
      if (t1 - t0 < 0.12) continue;
      L.frame(s0 + ds * t0, o0 + dout * t0, ds, dout);
      balustrade(L, look.baluster, t1 - t0, y, fine, P.wall);
    }
  }
  for (const [s, o] of ends) newel(L.frame(s, o), look.column, y, fine);
}
