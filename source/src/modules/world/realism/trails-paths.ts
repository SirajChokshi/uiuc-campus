import type { XZ } from '../../../core/data.ts';
import type { Edge } from '../graph.ts';
import { PATH_Y, type Street } from '../layout.ts';
import { rp } from '../mesh.ts';
import { sample } from '../build-roads.ts';
import { L, SLAB } from '../surfaces.ts';
import { padAt } from '../terrainfix/paths/pads.ts';
import { wayOf } from '../tags.ts';
import { offPaving } from '../terrainfix/stairs/spill.ts';
import { clamp, hash2, hashStr, lerp, noise, rng, smooth } from '../util.ts';
import { edgeSeed } from '../place-seed.ts';
import { DEPTH, facing, type Sink } from './trails-fields.ts';
import { F, K, S, blob, shade, stroke, type Drape } from './trails-mesh.ts';

type Kind = 'soft' | 'deck' | 'paved' | null;
const SOFT: Record<number, [number, number]> = { [L.dirt]: [S.trail, 0x806a50], [L.gravel]: [S.gravel, 0x8e8678], [L.grass]: [S.trail, 0x74644c], [L.sand]: [S.sand, 0xae9a7a], [L.mulch]: [S.clay, 0x5e4634] };

export function pathKind(st: Street): Kind {
  const e = st.e;
  if (st.prof || e.hidden || e.cls !== 'walk' || e.tags.covered || e.tags.indoor === 'yes' || e.tags.tunnel) return null;
  const role = wayOf(e.tags);
  if (e.kind === 'steps') return null;
  if (SOFT[st.s.layer]) return role === 'crossing' ? null : 'soft';
  if (st.s.layer === L.wood) return 'deck';
  if (role) return null;
  return st.s.layer === L.asphalt || st.s.layer === L.sidewalk || st.s.layer === L.concrete ? 'paved' : null;
}
export const ownsPath = (st: Street, lod: number) => { if (lod > 1) return false; const k = pathKind(st); return k === 'soft' || (lod === 0 && k === 'deck'); };

const liftOf = (st: Street) => PATH_Y + (st.e.hw > 1.5 ? 0.004 : 0) + 0.002;
const otherWalk = (o: Sink, e: Edge, x: number, z: number, pad = 0) => o.M.L.cover.at(x, z).some((c) => c.st.e !== e && c.st.e.cls !== 'drive' && c.st.e.line.probe(c.k, x, z).d < c.st.e.hw + pad);

export function buildWalk(o: Sink, st: Street, s0: number, s1: number) {
  const kind = pathKind(st);
  if (!kind) return;
  if (kind === 'paved' && !o.lod) { paved(o, st, s0, s1); return; }
  if (kind !== 'soft' && o.lod) return;
  const clip = o.b;
  const ds = [o.under, o.wear, o.paint];
  for (const d of ds) { d.clip = null; d.depth = DEPTH.pathMark; d.lift = liftOf(st); }
  o.under.depth = DEPTH.path + 1; o.wear.depth = DEPTH.path + 2;
  try {
    if (kind === 'soft') offPaving(o.M.L, st, s0, s1, ds, () => soft(o, st, s0, s1)); else o.twice((q) => deck(q, st, s0, s1));
  } finally { for (const d of ds) { d.clip = clip; d.depth = DEPTH.mark; d.lift = 0.02; } o.worldUV(); }
}

function ribbon(d: Drape, r: ReturnType<typeof sample>, cols: (i: number) => number[][], keep?: (i: number) => boolean) {
  let A = cols(0);
  for (let i = 0; i < r.p.length - 1; i++) {
    const B = cols(i + 1);
    if (!keep || keep(i)) {
      const row = (k: number, c: number[]) => { const p = rp(r, k, c[0]); return [p[0], p[1], c[0], r.s[k], 0, 0, 0, c[1]]; };
      for (let j = 0; j < A.length - 1; j++) d.poly([row(i, A[j]), row(i, A[j + 1]), row(i + 1, B[j + 1]), row(i + 1, B[j])]);
    }
    A = B;
  }
}

function soft(o: Sink, st: Street, s0: number, s1: number) {
  const e = st.e, [surf, hex] = SOFT[st.s.layer], track = e.tags.highway === 'track', gravel = surf === S.gravel, grassy = st.s.layer === L.grass;
  const seed = hashStr(e.road.id) % 100, hw = e.hw;
  const core = gravel ? hw * 0.9 : track ? hw * 0.85 : hw * 0.6, fringe = gravel ? 0.5 : 0.8;
  const r = sample(st, s0, s1, o.lod ? 8 : 2.5);
  const wob = (i: number, sd: number) => (noise(r.s[i] / 5, seed + sd * 9, 3) - 0.5) * (gravel ? 0.3 : 0.6);
  const d = o.under;
  const two = track && !gravel;
  if (two && !o.lod) {
    d.buf.set(S.grass, 0x7c7a48);
    ribbon(d, r, (i) => { const a = wob(i, 0), b = wob(i, 1); return [[-hw - 0.6 + a, 0], [-hw * 0.8, 0.7], [hw * 0.8, 0.7], [hw + 0.6 + b, 0]]; });
    const t = o.wear; t.buf.set(surf, hex);
    for (const sd of [-1, 1]) ribbon(t, r, (i) => {
      const c = sd * 0.8 + wob(i, 2) * 0.2, w = 0.2 + 0.12 * noise(r.s[i] / 7, seed + sd, 5), a = 0.85 + 0.15 * noise(r.s[i] / 9, seed, 6);
      return [[c - w - 0.3, 0], [c - w, a], [c + w, a], [c + w + 0.3, 0]];
    });
    return;
  }
  if (!gravel && !o.lod) { d.buf.set(S.grass, 0x7e7c4a); ribbon(d, r, () => [[-core - 1.2, 0], [-core - 0.2, 0.55], [core + 0.2, 0.55], [core + 1.2, 0]]); }
  const t = gravel ? d : o.wear;
  t.buf.set(surf, hex);
  const alpha = grassy ? 0.55 : 1;
  ribbon(t, r, (i) => {
    const a = core + wob(i, 0), b = core + wob(i, 1);
    return o.lod ? [[-a - 0.2, 0.3], [-a * 0.6, alpha], [b * 0.6, alpha], [b + 0.2, 0.3]] : [[-a - fringe, 0], [-a + 0.15, alpha], [b - 0.15, alpha], [b + fringe, 0]];
  });
  for (const k of [0, 1]) {
    const at = k ? e.line.len : 0;
    if (Math.abs((k ? s1 : s0) - at) > 0.01) continue;
    const p = e.line.pt(at);
    t.depth = DEPTH.path; blob(t, (u, v) => [u, v], p[0], p[1], core + fringe, core + fringe, alpha, (core - 0.15) / (core + fringe), 14); t.depth = DEPTH.path + (gravel ? 1 : 2);
  }
  if (o.lod) return;
  if (!two) {
    o.paint.buf.set(K.soft, gravel ? 0x9a9286 : 0x8c785e); o.paint.depth = DEPTH.path + 3;
    ribbon(o.paint, r, (i) => { const c = wob(i, 4) * 0.6, a = 0.25 + 0.2 * noise(r.s[i] / 7, seed, 8); return [[c - core * 0.6, 0], [c, a], [c + core * 0.6, 0]]; });
  }
}

function deck(o: Sink, st: Street, s0: number, s1: number) {
  const e = st.e, k = o.kit, hw = Math.min(e.hw, 1.2);
  if (o.lod) {
    k.frame(0, 0, 0, 0); k.s.floor = NaN; k.fin(F.wood, 0x7e6c5a, 0.6); k.s.a0 = 0.5;
    k.sweep(sample(st, s0, s1, 4).p.map((p) => [p[0], o.M.t.at(p[0], p[1]) + 0.06, p[1]]), [[-hw, -0.2], [hw, -0.2], [hw, 0.02], [-hw, 0.02]]);
    return;
  }
  for (let i = Math.ceil(s0 / 0.16); i * 0.16 < s1 - 0.01; i++) {
    const [x, z, dx, dz] = e.line.at(i * 0.16), h = hash2(i, edgeSeed(e), 4), y = o.M.t.at(x, z) + 0.06;
    k.frame(x, y, z, facing(dx, dz)); k.s.floor = NaN;
    const c = 0.8 + h * 0.3;
    k.fin(F.wood, shade(0x7a6958, c), 0.6); k.s.a0 = 0.5; k.seed = h * 7;
    k.box(0, (h - 0.5) * 0.006, 0, hw * 2, 0.04, 0.145, 0);
  }
  k.frame(0, 0, 0, 0); k.s.floor = NaN; k.fin(F.wood, 0x5e5044, 0.6); k.s.a0 = 0.2;
  const r = sample(st, s0, s1, 3);
  for (const f of [-0.75, 0, 0.75]) k.sweep(r.p.map((_, i) => { const p = rp(r, i, f * hw); return [p[0], o.M.t.at(r.p[i][0], r.p[i][1]) + 0.0, p[1]]; }), [[-0.05, -0.15], [0.05, -0.15], [0.05, 0.04], [-0.05, 0.04]]);
}

function paved(o: Sink, st: Street, s0: number, s1: number) {
  const e = st.e, hw = e.hw, asphalt = st.s.layer === L.asphalt, seed = hashStr(e.road.id), R = rng(seed + Math.floor(s0));
  if (hw < 0.7) return;
  const d = o.closer; d.clip = null; d.depth = DEPTH.path + 8; d.lift = liftOf(st) + 0.01;
  const r = sample(st, s0, s1, 8);
  const inside = (i: number) => { const [x, z] = e.line.pt((r.s[i] + r.s[i + 1]) / 2); return !o.M.L.onRoad(x, z, 1) && !o.M.L.band(x, z); };
  const fade = (i: number) => smooth(0, 6, Math.min(r.s[i], e.line.len - r.s[i]));
  const n = (i: number, c: number) => noise(r.s[i] / 13, (seed % 97) + c * 7, 21);
  d.buf.set(K.grime, asphalt ? 0x8a8070 : 0x5e5444);
  for (const sd of [-1, 1]) {
    const keep = (i: number) => { const [x, z] = e.line.pt((r.s[i] + r.s[i + 1]) / 2, sd * (hw + 0.4)); const q = o.M.zones.at(x, z); return (!q || !q.hard && !q.water) && !otherWalk(o, e, x, z, 0.2) && inside(i); };
    ribbon(d, r, (i) => { const w = 0.25 + 0.4 * n(i, sd), a = (0.2 + 0.35 * n(i, sd + 3)) * fade(i); return [[sd * hw, a], [sd * (hw - w), 0]]; }, keep);
  }
  if (hw >= 1) {
    d.buf.set(K.soft, asphalt ? 0x3a3a3a : 0x6e675c);
    ribbon(d, r, (i) => { const c = (n(i, 9) - 0.5) * hw * 0.5, a = 0.16 * fade(i) * (0.5 + n(i, 11)); return [[c - hw * 0.7, 0], [c, a], [c + hw * 0.7, 0]]; }, inside);
  }
  for (let s = s0 + R() * 12; s < s1 - 2; s += 10 + R() * 24) {
    const [x, z] = e.line.pt(s), pick = R();
    if (o.M.L.onRoad(x, z, 2)) continue;
    const at = (u: number, v: number): XZ => e.line.pt(clamp(u, 0, e.line.len), clamp(v, -hw, hw));
    if (pick < 0.4) {
      d.buf.set(K.grime, 0x24221f);
      const c: XZ[] = []; let u = s;
      for (let j = 0; j <= 6; j++) { u += (R() - 0.5) * 0.45; c.push(at(u, lerp(-hw, hw * (asphalt ? 1 : 0.2), j / 6))); }
      stroke(d, c, 0.02, 0.6);
    } else if (pick < 0.75 && !asphalt) {
      const cnt = Math.max(1, Math.round((hw * 2) / SLAB)), fitw = cnt * SLAB, grow = Math.sqrt(clamp(fitw / (hw * 2), 0.7, 1.4)), cell = SLAB / grow;
      const a = Math.floor((s * grow) / SLAB) * cell, j = Math.floor(R() * cnt), w = (hw * 2) / cnt, v = -hw + j * w;
      if (a + cell > s1 || st.s.layer !== L.sidewalk) continue;
      if (padAt(o.M.L, st, a) || padAt(o.M.L, st, a + cell)) continue;
      d.buf.set(K.soft, R() < 0.5 ? 0xd0ccc4 : 0x7c766c);
      const al = 0.22 + R() * 0.15, q = (uu: number, vv: number) => { const p = at(uu, vv); return [p[0], p[1], p[0], p[1], 0, 0, 0, al]; };
      d.poly([q(a, v), q(a + cell, v), q(a + cell, v + w), q(a, v + w)]);
    } else { d.buf.set(K.soft, 0x4a443c); blob(d, at, s, (R() - 0.5) * hw, 0.5 + R(), 0.4 + R() * 0.5, 0.25, 0.2, 8, 0.3); }
  }
  if (asphalt && e.kind === 'cycleway' && hw >= 1.4) {
    d.depth = DEPTH.pathMark + 2;
    const clear = (s: number) => s > 6 && s < e.line.len - 6 && !o.M.L.onRoad(...e.line.pt(s), 3);
    d.buf.set(K.worn, 0xdcdcd4);
    for (let s = Math.ceil((s0 - 20) / 120) * 120 + 20; s < s1; s += 120) {
      if (s < s0 || !clear(s) || !clear(s + 4)) continue;
      for (const dir of e.oneway ? [1] : [1, -1]) {
        const c = e.oneway ? 0 : (dir * hw) / 2, P = (a: number, b: number): XZ => e.line.pt(s + a * dir * 1.3, c + b * dir);
        for (const w of [-0.5, 0.5]) stroke(d, Array.from({ length: 14 }, (_, i): XZ => P(w + Math.cos((i / 14) * 6.283) * 0.3, Math.sin((i / 14) * 6.283) * 0.25)), 0.06, 0.85, true);
        stroke(d, [P(-0.5, 0), P(-0.2, 0.35), P(0.3, 0.35), P(0.5, 0)], 0.06, 0.85); stroke(d, [P(0, 0), P(-0.25, 0.45)], 0.06, 0.85);
        const tri = [P(1.6, -0.3), P(2.3, 0), P(1.6, 0.3)].map((p) => d.row(p, 0, 0, 0, 0.85));
        d.poly(tri);
        stroke(d, [P(1.1, 0), P(1.65, 0)], 0.14, 0.85);
      }
    }
  }
}
