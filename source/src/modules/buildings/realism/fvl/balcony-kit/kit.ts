
import { claddingOf } from '../../../lead-facades/loggia-cladding.ts';
import { MeshBuf, SURF, bowArc, edgeAB, mixc, pt2, shade, type Cut, type Surf } from '../../../mesh.ts';
import type { Model, Wall } from '../../../model.ts';
import type { Balcony, Rail } from '../../../place.ts';
import type { Edge } from '../../../poly.ts';
import type { Style } from '../../../style.ts';
import { Pen, aoLen } from '../../facades-mesh.ts';
import { patioDoor, unitDoors } from './doors.ts';
import { FOOT, FOOT_H, MAKES, SHADE, SUB_H, TOP, infill, makeFor, type Make } from './parts.ts';

interface Laid { e: Edge; s0: number; s1: number; y: number; d: number; rail: number; fascia: number; from: number }

interface Job {
  m: MeshBuf; model: Model;
  lvl: number;
  cards: MeshBuf | null;
  shade: MeshBuf | null;
  laid: Laid[];
  posts: Set<string>;
  arc: number;
}

export const kit = { on: false, spared: new Set<string>() };

const jobs = new WeakMap<MeshBuf, Job>();
const done = new WeakMap<MeshBuf, Map<string, MeshBuf>>();

const at = (j: Job, y: number) => (j.lvl === 2 && y - j.model.base > 22 ? 1 : j.lvl);

export function beginKit(model: Model, m: MeshBuf, lod: number, fine: boolean, live: boolean) {
  if (!kit.on) return;
  jobs.delete(m);
  if (!live || !fine || lod > 1 || kit.spared.has(model.id) || (model as { site?: unknown }).site) return;
  const whole = !!m.facade?.whole;
  jobs.set(m, { model, m, lvl: lod ? 0 : whole ? 2 : 1, cards: whole ? null : new MeshBuf(64), shade: whole ? null : new MeshBuf(16), laid: [], posts: new Set(), arc: 0 });
}

export function endKit(m: MeshBuf) {
  const j = jobs.get(m);
  if (!j) return;
  jobs.delete(m);
  clearDoubles(j);
  if (!j.cards || !j.shade) return;
  const all = j.shade.ni ? joined(j.shade, j.cards) : j.cards;
  if (!all.ni) return;
  let map = done.get(m);
  if (!map) done.set(m, (map = new Map()));
  map.set(j.model.id, all);
}

function joined(a: MeshBuf, b: MeshBuf) {
  const out = new MeshBuf(a.nv + b.nv), n = a.nv;
  out.f.set(a.f.subarray(0, n * 10)); out.f.set(b.f.subarray(0, b.nv * 10), n * 10);
  out.c.set(a.c.subarray(0, n * 4)); out.c.set(b.c.subarray(0, b.nv * 4), n * 4);
  out.idx.set(a.idx.subarray(0, a.ni));
  for (let i = 0; i < b.ni; i++) out.idx[a.ni + i] = b.idx[i] + n;
  out.nv = n + b.nv; out.ni = a.ni + b.ni;
  return out;
}

export function takeInfill(m: MeshBuf) { const all = done.get(m); done.delete(m); return all; }

const P = new Pen();
const q = new Float64Array(12);
function quad(a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, ds: number, dy: number, dout: number, ka = 1, kb = ka) {
  q[0] = a; q[1] = b; q[2] = c; q[3] = d; q[4] = e; q[5] = f; q[6] = g; q[7] = h; q[8] = i; q[9] = j; q[10] = k; q[11] = l;
  P.quad(q, ds, dy, dout, ka, kb);
}
const level = (s0: number, s1: number, y: number, o0: number, o1: number, up: number, a = 1, b = a) => quad(s0, y, o1, s1, y, o1, s1, y, o0, s0, y, o0, 0, up, 0, a, b);
const side = (s: number, y0: number, y1: number, o0: number, o1: number, dir: number, a = 1, b = a) => quad(s, y0, o1, s, y1, o1, s, y1, o0, s, y0, o0, dir, 0, 0, a, b);
const rear = (s0: number, s1: number, y0: number, y1: number, o: number, a = 1, b = a) => quad(s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o, 0, 0, -1, a, b);

function bar(lvl: number, s0: number, s1: number, y0: number, y1: number, t: number, under = true) {
  if (lvl === 0) { P.front(s0, s1, y0, y1, 0); rear(s0, s1, y0, y1, 0, 0.85); return; }
  if (lvl === 2 && y1 - y0 > 0.035) {
    const c = 0.01;
    P.front(s0, s1, y0, y1 - c, t);
    quad(s0, y1 - c, t, s1, y1 - c, t, s1, y1, t - c, s0, y1, t - c, 0, 1, 1);
    level(s0, s1, y1, -t, t - c, 1);
  } else { P.front(s0, s1, y0, y1, t); level(s0, s1, y1, -t, t, 1); }
  rear(s0, s1, y0, y1, -t, 0.85);
  if (under) level(s0, s1, y0, -t, t, -1, 0.7);
}

function post(lvl: number, s: number, w: number, y0: number, y1: number, t = w) {
  if (lvl === 0) { P.front(s - w, s + w, y0, y1, 0.005); rear(s - w, s + w, y0, y1, -0.005, 0.85); return; }
  const lo = lvl === 2 ? 0.8 : 1;
  P.front(s - w, s + w, y0, y1, t, lo, 1);
  rear(s - w, s + w, y0, y1, -t, lo * 0.85, 0.85);
  side(s - w, y0, y1, -t, t, -1, 0.92); side(s + w, y0, y1, -t, t, 1, 0.92);
}

function stand(j: Job, f: Edge, s: number, y: number, w: number, k: Make) {
  const [x, z] = pt2(f, s);
  const key = `${Math.round(x * 12)},${Math.round(z * 12)},${Math.round(y * 4)}`;
  if (j.posts.has(key)) return;
  j.posts.add(key);
  post(at(j, y), s, w, y, y + TOP - k.railH);
}

function card(j: Job, f: Edge, a: number, b: number, y: number, make: number, c: number, phase?: number) {
  const k = MAKES[make], [lo, hi] = infill(k), L = b - a;
  if (L < 0.04 || !j.cards) return;
  const n = phase === undefined ? Math.max(1, Math.round(L / k.pitch)) : L / k.pitch, u0 = phase ?? 0;
  const B = j.cards;
  B.paint({ c, s: k.painted ? SURF.plain : SURF.metal }, n / L, make);
  const [x0, z0] = pt2(f, a), [x1, z1] = pt2(f, b), h = hi - lo;
  B.q(B.v(x0, y + lo, z0, f.nx, 0, f.nz, u0, 0), B.v(x1, y + lo, z1, f.nx, 0, f.nz, u0 + n, 0), B.v(x1, y + hi, z1, f.nx, 0, f.nz, u0 + n, h), B.v(x0, y + hi, z0, f.nx, 0, f.nz, u0, h));
}

type End = 'corner' | 'wall' | 'free';

function guard(j: Job, f: Edge, y: number, surf: Surf, arch: string, e0: End, e1: End, curved = false) {
  const make = makeFor(surf.c, arch, j.model.seed), k = MAKES[make], L = f.len, lvl = at(j, y);
  P.on(j.m, f).paint(surf);
  const inset = (e: End) => (e === 'corner' ? 0 : k.corner);
  const a = curved ? 0 : inset(e0), b = curved ? L : L - inset(e1);
  const over0 = e0 === 'corner' && !curved ? k.rail : 0, over1 = e1 === 'corner' && !curved ? k.rail : 0;
  const r0 = curved ? -0.004 : e0 === 'wall' ? 0 : a - over0 - (e0 === 'free' ? k.corner : 0), r1 = curved ? L + 0.004 : e1 === 'wall' ? L : b + over1 + (e1 === 'free' ? k.corner : 0);
  bar(lvl, r0, r1, y + TOP - k.railH, y + TOP, k.rail);
  if (lvl === 2) { if (e0 === 'free') side(r0, y + TOP - k.railH, y + TOP, -k.rail, k.rail, -1); if (e1 === 'free') side(r1, y + TOP - k.railH, y + TOP, -k.rail, k.rail, 1); }
  const t = k.painted ? 0.04 : 0.03;
  bar(lvl === 2 ? 1 : 0, a, b, y + FOOT, y + FOOT + FOOT_H, t, true);
  if (k.sub) bar(lvl === 2 ? 1 : 0, a, b, y + k.sub, y + (k.painted ? TOP - k.railH : k.sub + SUB_H), t, true);
  if (curved) {
    if (j.arc === 0 || (j.arc % 4 === 0)) stand(j, f, 0, y, k.mid, k);
    card(j, f, 0, L, y, make, surf.c, (j.arc * L) / k.pitch);
    j.arc++;
    return;
  }
  stand(j, f, a, y, k.corner, k); stand(j, f, b, y, k.corner, k);
  const n = Math.max(1, Math.ceil((b - a) / k.span - 0.15)), w = (b - a) / n;
  for (let i = 0; i < n; i++) {
    const p = a + i * w;
    if (i) stand(j, f, p, y, k.mid, k);
    if (k.sub && !k.painted && lvl) post(0, p + w / 2, 0.03, y + k.sub + SUB_H, y + TOP - k.railH);
    card(j, f, p + (i ? k.mid : k.corner), p + w - (i < n - 1 ? k.mid : k.corner), y, make, surf.c);
  }
}

const FRAME: Surf = { c: 0x2c2f32, s: SURF.metal };

function closed(j: Job, f: Edge, y: number, surf: Surf, glass: boolean, e0: End, e1: End, curved = false) {
  const L = f.len, lvl = at(j, y), t = glass ? 0.012 : 0.08, H = 1.02;
  const a = e0 === 'corner' ? -t : 0, b = L + (e1 === 'corner' ? t : 0);
  P.on(j.m, f).paint(surf);
  const lo = glass ? y + 0.12 : y, hi = y + H - (glass ? 0.08 : 0.12);
  const n = curved ? 1 : Math.max(1, Math.round(L / (glass ? 1.3 : 1.5)));
  if (glass && !lvl) {
    P.front(a, b, y, hi, 0); rear(a, b, y, hi, 0, 0.85);
    P.paint(FRAME); bar(0, a, b, hi, y + H + 0.02, 0);
    return;
  }
  if (glass) {
    P.front(a, b, lo, hi, t, 0.7, 1); rear(a, b, lo, hi, -t, 0.7, 0.9);
    if (e0 === 'free') side(a, lo, hi, -t, t, -1); if (e1 === 'free') side(b, lo, hi, -t, t, 1);
    P.paint(FRAME);
    const o = 0.045, c0 = e0 === 'corner' ? -o : a, c1 = e1 === 'corner' ? L + o : b;
    bar(lvl, c0, c1, hi, y + H + 0.02, o);
    bar(lvl ? 1 : 0, c0, c1, y, lo, o, false);
    if (curved) return;
    for (let i = 1; i < n; i++) { const s = (L * i) / n; P.front(s - 0.035, s + 0.035, lo, hi, 0.02); rear(s - 0.035, s + 0.035, lo, hi, -0.02, 0.85); }
    if (e0 !== 'wall') post(lvl ? 1 : 0, 0, 0.045, lo, hi); if (e1 !== 'wall') post(lvl ? 1 : 0, L, 0.045, lo, hi);
    return;
  }
  const panelled = lvl > 0 && !curved && L > 0.7, g = panelled && lvl === 2 ? t - 0.05 : t;
  rear(a, b, y, hi, -t, 0.7, 0.9);
  if (e0 === 'free') side(a, y, hi, -t, t, -1); if (e1 === 'free') side(b, y, hi, -t, t, 1);
  if (panelled) {
    const pier = 0.09, p0 = y + 0.16, p1 = hi - 0.12, w = (b - a) / n, sides = lvl === 2 ? 15 : 0;
    P.front(a, b, y, p0, t, 0.75, 1); P.front(a, b, p1, hi, t, 0.8, 0.45);
    for (let i = 0; i < n; i++) {
      const s = a + i * w, l = i ? pier : 0.16, r = i < n - 1 ? pier : 0.16;
      P.paint(surf);
      P.front(s, s + l, p0, p1, t); P.front(s + w - r, s + w, p0, p1, t);
      if (sides) P.ring(s + l, s + w - r, p0, p1, t, 0, g, true, 0.8, 0.5, sides, 0.6);
      P.paint({ c: shade(surf.c, 0.84), s: surf.s });
      P.front(s + l, s + w - r, p0, p1, g, 0.85, 0.5);
    }
  } else P.front(a, b, y, hi, t, 0.8, 0.85);
  P.paint({ c: shade(surf.c, 1.12), s: surf.s });
  const o = t + 0.05, c0 = e0 === 'corner' ? -o : a, c1 = e1 === 'corner' ? L + o : b;
  bar(lvl, c0, c1, hi, y + H + 0.02, o);
  if (lvl && e0 === 'free') side(c0, hi, y + H + 0.02, -o, o, -1);
  if (lvl && e1 === 'free') side(c1, hi, y + H + 0.02, -o, o, 1);
}

type Rim = [number, number, number, number][];
const DEEP = 0.3, KERB = 0.12;
const RIM_NEAR: Rim = [[-0.06, -DEEP, 0.74, 0.7], [-0.06, -0.17, 0.74, 0.3], [0.04, -0.13, 1.12, 1], [0.04, -0.02, 1.12, 1], [0.02, 0, 1.12, 1]];
const RIM_MID: Rim = [[-0.06, -DEEP, 0.74, 0.7], [-0.06, -0.17, 0.74, 0.3], [0.04, -0.13, 1.12, 1], [0.04, 0, 1.12, 1]];

const soffit = (s: Surf): Surf => (s.s !== SURF.concrete ? s : { c: s.c === 0xa8a49b ? mixc(s.c, 0xd8d4cc, 0.3) : s.c, s: SURF.plain });

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);

function wallShade(j: Job, e: Edge, s0: number, s1: number, y: number, fall: number, k: number, o = 0.11, shut = false) {
  const B = j.shade, L = s1 - s0;
  if (!B || L < 0.3 || fall < 0.2) return;
  B.paint({ c: (byte(k) << 16) | (shut ? 255 : 0), s: SURF.plain }, L, SHADE);
  const [x0, z0] = pt2(e, s0, o), [x1, z1] = pt2(e, s1, o);
  B.q(B.v(x0, y - fall, z0, e.nx, 0, e.nz, 0, 1), B.v(x1, y - fall, z1, e.nx, 0, e.nz, L, 1), B.v(x1, y, z1, e.nx, 0, e.nz, L, 0), B.v(x0, y, z0, e.nx, 0, e.nz, 0, 0));
}

function under(j: Job, e: Edge, s0: number, s1: number, y: number, d: number, cuts?: Cut[]) {
  const fall = Math.min(1.8, 0.5 + d * 0.8, y - j.model.base - 0.3);
  if (cuts?.some((c) => !c.coat && c.s0 < s1 && c.s1 > s0 && c.y0 < y && c.y1 > y - fall)) return;
  wallShade(j, e, s0, s1, y, fall, 0.62);
}

function slab(j: Job, e: Edge, s0: number, s1: number, y: number, d: number, surf: Surf, rail: number, cuts?: Cut[]) {
  const top = y + 0.08, bot = top - DEEP;
  j.laid.push({ e, s0, s1, y, d, rail, fascia: shade(surf.c, 0.82), from: j.m.ni });
  if (j.lvl === 0) { j.m.paint(surf).ebox(e, s0, s1, bot, top, 0, d); return; }
  under(j, e, s0, s1, bot, d, cuts);
  const rim = at(j, y) === 2 ? RIM_NEAR : RIM_MID, r0 = rim[0][0];
  P.on(j.m, e);
  for (let i = 0; i < rim.length - 1; i++) {
    const [o0, h0, tone, a0] = rim[i], [o1, h1, , a1] = rim[i + 1];
    const y0 = top + h0, y1 = top + h1, dy = -(o1 - o0), dout = y1 - y0;
    P.paint({ c: shade(surf.c, tone), s: surf.s });
    quad(s0 - o0, y0, d + o0, s1 + o0, y0, d + o0, s1 + o1, y1, d + o1, s0 - o1, y1, d + o1, 0, dy, dout, a0, a1);
    quad(s0 - o0, y0, d + o0, s0 - o0, y0, 0, s0 - o1, y1, 0, s0 - o1, y1, d + o1, -dout, dy, 0, a0, a1);
    quad(s1 + o0, y0, d + o0, s1 + o0, y0, 0, s1 + o1, y1, 0, s1 + o1, y1, d + o1, dout, dy, 0, a0, a1);
  }
  const last = rim[rim.length - 1][0];
  P.paint({ c: shade(surf.c, 0.9), s: surf.s });
  level(s0 - last, s1 + last, top, 0, d + last, 1, 1, 0.6);
  P.paint(soffit(surf));
  level(s0 - r0, s1 + r0, bot, 0, d + r0, -1, 1, 0.5);
}

function bow(j: Job, e: Edge, b: Balcony) {
  const W = b.s1 - b.s0, n = Math.max(6, Math.min(14, Math.round(W / 0.5))), arc = bowArc(b.s0, b.s1, b.depth, n), top = b.y + 0.08;
  const rim = at(j, b.y) === 2 ? RIM_NEAR : RIM_MID, m = j.m;
  const N = arc.map((_, i) => {
    const p = arc[Math.max(0, i - 1)], q = arc[Math.min(n, i + 1)], ds = q[0] - p[0], dd = q[1] - p[1], l = Math.hypot(ds, dd) || 1;
    return [-dd / l, ds / l];
  });
  const X = (i: number, o: number) => e.a[0] + e.tx * (arc[i][0] + N[i][0] * o) + e.nx * (arc[i][1] + N[i][1] * o);
  const Z = (i: number, o: number) => e.a[1] + e.tz * (arc[i][0] + N[i][0] * o) + e.nz * (arc[i][1] + N[i][1] * o);
  for (let r = 0; r < rim.length - 1; r++) {
    const [o0, h0, tone, a0] = rim[r], [o1, h1, , a1] = rim[r + 1], l = Math.hypot(o1 - o0, h1 - h0), ny = -(o1 - o0) / l, no = (h1 - h0) / l;
    m.paint({ c: shade(b.surf.c, tone), s: b.surf.s });
    const v0 = m.nv;
    for (let i = 0; i <= n; i++) {
      const nx = (e.tx * N[i][0] + e.nx * N[i][1]) * no, nz = (e.tz * N[i][0] + e.nz * N[i][1]) * no, u = (i / n) * (W + b.depth), k0 = aoLen(a0), k1 = aoLen(a1);
      m.v(X(i, o0), top + h0, Z(i, o0), nx * k0, ny * k0, nz * k0, u, top + h0);
      m.v(X(i, o1), top + h1, Z(i, o1), nx * k1, ny * k1, nz * k1, u, top + h1);
    }
    for (let i = 0; i < n; i++) { const s = v0 + i * 2; m.q(s, s + 2, s + 3, s + 1); }
  }
  const cap = (o: number, y: number, up: number, ao: number) => {
    const v0 = m.nv, k = aoLen(ao);
    for (let i = 0; i <= n; i++) m.v(X(i, o), y, Z(i, o), 0, up * k, 0, arc[i][0], arc[i][1]);
    for (let i = 1; i < n; i++) if (up > 0) m.tri(v0, v0 + i, v0 + i + 1); else m.tri(v0, v0 + i + 1, v0 + i);
  };
  m.paint({ c: shade(b.surf.c, 0.9), s: b.surf.s }); cap(rim[rim.length - 1][0], top, 1, 0.9);
  m.paint(soffit(b.surf)); cap(rim[0][0], top + rim[0][1], -1, 0.85);
}

function run(j: Job, e: Edge, rail: Rail, surf: Surf, arch: string, s0: number, o0: number, s1: number, o1: number, y: number, e0: End, e1: End, curved = false) {
  if (Math.hypot(s1 - s0, o1 - o0) < 0.2) return;
  const f = edgeAB(pt2(e, s0, o0), pt2(e, s1, o1));
  switch (rail) {
    case 'none': return;
    case 'bars': case 'light': guard(j, f, y, surf, arch, e0, e1, curved); return;
    case 'solid': case 'glass': closed(j, f, y, surf, rail === 'glass', e0, e1, curved); return;
    default: { const never: never = rail; return never; }
  }
}

function wrap(j: Job, e: Edge, rail: Rail, surf: Surf, arch: string, s0: number, s1: number, d: number, y: number) {
  const i = rail === 'solid' ? 0.09 : 0.08, o = d - i;
  if (s1 - s0 < 0.4 || o < 0.2) { run(j, e, rail, surf, arch, s0, Math.max(0.05, d - 0.05), s1, Math.max(0.05, d - 0.05), y, 'free', 'free'); return; }
  run(j, e, rail, surf, arch, s0 + i, o, s1 - i, o, y, 'corner', 'corner');
  run(j, e, rail, surf, arch, s0 + i, 0, s0 + i, o, y, 'wall', 'corner');
  run(j, e, rail, surf, arch, s1 - i, o, s1 - i, 0, y, 'corner', 'wall');
}

export function kitSlab(m: MeshBuf, w: Wall, b: Balcony) {
  const j = jobs.get(m);
  if (!j) return false;
  const cuts = w.fit?.cuts;
  if (j.lvl && !(cuts?.some((c) => !c.coat && c.s0 < b.s1 && c.s1 > b.s0 && c.y0 < b.y + b.h && c.y1 > b.y))) patioDoor(m, w.e, b, w.style, at(j, b.y) === 2);
  if (b.curved) {
    if (!j.lvl) return false;
    bow(j, w.e, b);
    under(j, w.e, b.s0 + 0.2, b.s1 - 0.2, b.y + 0.08 - DEEP, b.depth * 0.8, cuts);
    return true;
  }
  slab(j, w.e, b.s0, b.s1, b.y, b.depth, b.surf, b.railSurf.c, cuts);
  return true;
}

export function kitRecess(m: MeshBuf, w: Wall, b: Balcony) {
  const j = jobs.get(m);
  if (!j) return false;
  const e = w.e, { s0, s1, y, depth: d } = b, top = y + b.h, wall = claddingOf(w, b);
  const deep = Math.min(1, d / 1.6);
  P.on(m, e).paint({ c: shade(wall.c, 0.72), s: wall.s });
  P.front(s0, s1, y, top, -d, 1, 0.6);
  side(s0, y, top, -d, 0, 1, 1, 0.5); side(s1, y, top, -d, 0, -1, 1, 0.5);
  P.paint({ c: shade(b.surf.c, 0.9), s: b.surf.s }); level(s0, s1, y, -d, 0, 1, 1, 0.7);
  if (!b.arch) { P.paint({ c: shade(b.surf.c, 0.7), s: b.surf.s }); level(s0, s1, top, -d, 0, -1, 0.9, 0.4); }
  if (!j.lvl) return true;
  if (b.rail !== 'solid' && b.rail !== 'glass') { P.paint({ c: shade(b.surf.c, 1.05), s: b.surf.s }); P.front(s0, s1, y, y + KERB, 0.03); level(s0, s1, y + KERB, -0.22, 0.03, 1); }
  patioDoor(m, e, b, w.style, at(j, y) === 2);
  if (d > 0.5) wallShade(j, e, s0, s1, top, b.h * 0.75, 0.3 + 0.2 * deep, 0.2 - d, true);
  return true;
}

export function kitGuard(m: MeshBuf, e: Edge, b: Balcony, s0: number, o0: number, s1: number, o1: number, y: number) {
  const j = jobs.get(m);
  if (!j) return false;
  const arch = j.model.arch, front = Math.abs(o1 - o0) < 1e-6;
  if (b.access) {
    if (!front) run(j, e, b.rail, b.railSurf, arch, s0, o0, s1, o1, y, o0 < o1 ? 'wall' : 'free', o0 < o1 ? 'free' : 'wall');
    else run(j, e, b.rail, b.railSurf, arch, s0, o0, s1, o1, y, 'free', 'free');
  } else if (b.kind === 'loggia') run(j, e, b.rail, b.railSurf, arch, s0, o0, s1, o1, y + (j.lvl && (b.rail === 'bars' || b.rail === 'light') ? KERB : 0), 'wall', 'wall');
  else if (b.curved) {
    if (Math.abs(s0 - (b.s0 + 0.05)) < 1e-6) j.arc = 0;
    run(j, e, b.rail, b.railSurf, arch, s0, o0, s1, o1, y, 'free', 'free', true);
  } else if (front) wrap(j, e, b.rail, b.railSurf, arch, b.s0, b.s1, b.depth, y);
  return true;
}

export function kitDeck(m: MeshBuf, e: Edge, b: Balcony) {
  const j = jobs.get(m), a = b.access;
  if (!j || !j.lvl || a?.kind !== 'gallery') return;
  const top = b.y + 0.06, bot = b.y - 0.14, d = b.depth;
  under(j, e, b.s0, b.s1, bot, d);
  if (a.roof) under(j, e, a.roof.s0, a.roof.s1, a.roof.y, a.roof.out);
  unitDoors(m, e, b, at(j, b.y) === 2);
  P.on(m, e);
  const band = (c: number, lo: number, hi: number, x: number, ao: number) => {
    const s0 = b.s0 - (a.ends[0] ? x : 0), s1 = b.s1 + (a.ends[1] ? x : 0);
    P.paint({ c, s: b.surf.s });
    P.front(s0, s1, lo, hi, d + x, ao, ao * 0.9); level(s0, s1, lo, d, d + x, -1, 0.5);
    if (a.ends[0]) { side(s0, lo, hi, 0, d + x, -1, ao, ao * 0.75); level(s0, b.s0, lo, 0, d, -1, 0.5); }
    if (a.ends[1]) { side(s1, lo, hi, 0, d + x, 1, ao, ao * 0.75); level(b.s1, s1, lo, 0, d, -1, 0.5); }
  };
  band(shade(b.surf.c, 0.72), bot, top - 0.1, 0.006, 0.6);
  band(shade(b.surf.c, 1.12), top - 0.1, top, 0.04, 1);
  level(b.s0, b.s1, top, d, d + 0.04, 1);
}

const CONCRETE: Surf = { c: 0xa8a49b, s: SURF.concrete }, DARK: Surf = { c: 0x2e3033, s: SURF.metal }, GLAZED: Surf = { c: 0x55666e, s: SURF.glass };

export function kitHung(m: MeshBuf, e: Edge, st: Style, s: number, y: number, hw: number) {
  const j = jobs.get(m);
  if (!j) return false;
  if (m.cuts?.e === e && m.cuts.list.some((k) => (!k.coat || k.blank) && k.s0 < s + hw && k.s1 > s - hw && k.y0 < y + 1.1 && k.y1 > y - 0.1)) return false;
  const glass = st.arch === 'tower', surf = glass ? GLAZED : DARK;
  slab(j, e, s - hw, s + hw, y, 1.4, CONCRETE, surf.c, m.cuts?.e === e ? m.cuts.list : undefined);
  wrap(j, e, glass ? 'glass' : 'bars', surf, st.arch, s - hw, s + hw, 1.4, y + 0.08);
  return true;
}

function clearDoubles(j: Job) {
  if (!j.laid.length || !j.lvl) return;
  const { m } = j, f = m.f, idx = m.idx;
  const byCol = new Map<number, Laid[]>();
  for (const L of j.laid) for (const c of [L.rail, L.fascia]) { const l = byCol.get(c); if (l) l.push(L); else byCol.set(c, [L]); }
  const start = j.laid[0].from;
  let out = start;
  const near = (a: number, b: number) => Math.abs(a - b) < 0.004;
  const reds = new Uint8Array(256);
  for (const c of byCol.keys()) reds[c >> 16] = 1;
  for (let i = start; i < m.ni;) {
    const v = idx[i];
    let drop = false, c = 0, list: Laid[] | undefined;
    if (reds[m.c[v * 4]] && i + 5 < m.ni && idx[i + 3] === v && f[v * 10 + 9] === 0) { c = (m.c[v * 4] << 16) | (m.c[v * 4 + 1] << 8) | m.c[v * 4 + 2]; list = byCol.get(c); }
    if (list) {
      const A = idx[i] * 10, B = idx[i + 1] * 10, C = idx[i + 2] * 10, D = idx[i + 5] * 10;
      const y0 = Math.min(f[A + 1], f[B + 1], f[C + 1], f[D + 1]), y1 = Math.max(f[A + 1], f[B + 1], f[C + 1], f[D + 1]);
      for (const L of list) {
        if (i < L.from || y0 < L.y - 0.21 || y1 > L.y + 1.1) continue;
        const e = L.e, S = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz, O = (k: number) => (f[k] - e.a[0]) * e.nx + (f[k + 2] - e.a[1]) * e.nz;
        const sa = Math.min(S(A), S(C)), sb = Math.max(S(A), S(C)), oa = Math.min(O(A), O(C)), ob = Math.max(O(A), O(C));
        if (sa < L.s0 - 0.03 || sb > L.s1 + 0.03 || oa < -0.01 || ob > L.d + 0.03) continue;
        if (c === L.fascia && near(y0, L.y - 0.2) && (near(y1, L.y + 0.02) || near(y1, L.y - 0.2)) && (near(ob, L.d + 0.02) || near(sa, L.s0 - 0.02) || near(sb, L.s1 + 0.02))) { drop = true; break; }
        if (c !== L.rail) continue;
        const thin = Math.max(sb - sa, ob - oa) < 0.036 && Math.min(sb - sa, ob - oa) < 0.002;
        const up = L.y + 0.08;
        if (thin && ((near(y0, up + 0.12) && near(y1, up + 0.99)) || (near(y0, up) && near(y1, L.y + 1)))) { drop = true; break; }
        if (near(y0, up + 0.1) && near(y1, up + 0.15) && near(oa, 1.37) && near(ob, 1.37)) { drop = true; break; }
      }
    }
    const n = drop ? 6 : 3;
    if (!drop) { if (out !== i) { idx[out] = idx[i]; idx[out + 1] = idx[i + 1]; idx[out + 2] = idx[i + 2]; } out += 3; }
    i += n;
  }
  m.ni = out;
}
