import type { Bounds, XZ } from '../../../core/data.ts';
import { triangulate, zoneTri, type Zone } from '../areas.ts';
import type { Model } from '../model.ts';
import { goalNet } from '../nfence/pitch-solids.ts';
import { Line, area, chunkId, clamp, clipHalf, densify, dist, edgeDist, hashStr, inPoly, inRing, lerp, miters, obbPt, rng, smooth, type OBB } from '../util.ts';
import { POLE_BACK, POST_BACK, RIM_IN, lentTo } from './trails-games.ts';
import { buildHub, hubFloor } from './trails-hub.ts';
import { MOUND, infieldEdge, infieldGrass, moundAt, moundDistance, moundGrid, skinEdge } from './trails-infield.ts';
import * as kit from './trails-kit.ts';
import { benchSolid, cageSolid } from '../nfence/sideline.ts';
import { Buf, Drape, F, K, Kit, S, blob, fill, numerals, shade, stroke, type P2, type V3 } from './trails-mesh.ts';
import { SIZE, type Bank, type Diamond, type Field, type Plan } from './trails-plan.ts';

export const DEPTH = { base: 16, path: 24, mark: 23, fill: 22, pathMark: 31 };

export interface Solid { x: number; y: number; z: number; r: number; h: number; len?: number; yaw?: number; tag?: number; kind?: string }

export class Sink {
  M: Model; lod: number; b: Bounds | null;
  ground = new Buf(); wire = new Buf(); solid = new Buf();
  layers = [new Buf(), new Buf(), new Buf()];
  g: Drape; under: Drape; hard: Drape; wear: Drape; paint: Drape;
  kit: Kit;
  mute = false;
  solids?: Solid[];
  constructor(M: Model, lod: number, b: Bounds | null, far = lod > 0) {
    this.M = M; this.lod = lod; this.b = b;
    const coarse = far ? Math.max(1, Math.round(16 / M.t.cell)) : 0;
    const mk = (buf: Buf, depth: number) => { const d = new Drape(buf, M.t); d.clip = b; d.depth = depth; d.coarse = coarse; return d; };
    this.g = mk(this.ground, DEPTH.base); this.under = mk(this.layers[0], DEPTH.mark); this.wear = mk(this.layers[1], DEPTH.mark); this.paint = mk(this.layers[2], DEPTH.mark);
    this.closer = mk(this.close, DEPTH.pathMark); this.hard = mk(this.ground, DEPTH.mark);
    this.kit = new Kit(this.solid, this.wire, lod);
  }
  twice(build: (s: Sink) => void) {
    build(this);
    if (!this.twin) return;
    this.twin.scrap.pos.length = this.twin.scrap.nor.length = this.twin.scrap.uv.length = this.twin.scrap.col.length = this.twin.scrap.aux.length = this.twin.scrap.idx.length = 0;
    build(this.twin);
  }
  twin: Sink | null = null;
  close = new Buf(); closer: Drape;
  withTwin() {
    const t = (this.twin = new Sink(this.M, 1, this.b, false));
    t.mute = true; t.kit = new Kit(t.solid, t.scrap, 1);
    for (const d of [t.g, t.under, t.wear, t.paint, t.closer]) d.muted = true;
  }
  scrap = new Buf();
  owns(p: XZ) { const b = this.b; return !b || (p[0] >= b.minX && p[0] < b.maxX && p[1] >= b.minZ && p[1] < b.maxZ); }
  at(p: XZ, yaw: number, lift = 0.02) {
    if (!this.owns(p)) return false;
    this.kit.frame(p[0], this.M.t.at(p[0], p[1]) + lift, p[1], yaw);
    return true;
  }
  frameUV(o: OBB) {
    const f = (x: number, z: number): [number, number] => { const dx = x - o.cx, dz = z - o.cz; return [dx * o.ux + dz * o.uz, -dx * o.uz + dz * o.ux]; };
    this.g.uvOf = f;
  }
  worldUV() { for (const d of [this.g, this.under, this.wear, this.paint]) d.uvOf = (x, z) => [x, z]; }
}

export const facing = (dx: number, dz: number) => Math.atan2(-dx, -dz);

type Map2 = (u: number, v: number) => XZ;
const local = (o: OBB): Map2 => (u, v) => obbPt(o, u, v);

class Pen {
  d: Drape; at: Map2; alpha: number;
  constructor(d: Drape, at: Map2, alpha = 1) { this.d = d; this.at = at; this.alpha = alpha; }
  path(p: number[][], w: number, closed = false) { stroke(this.d, p.map(([u, v]) => this.at(u, v)), w, this.alpha, closed); }
  ln(u0: number, v0: number, u1: number, v1: number, w: number) { this.path([[u0, v0], [u1, v1]], w); }
  rect(u0: number, v0: number, u1: number, v1: number, w: number) { this.path([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], w, true); }
  arc(cu: number, cv: number, r: number, w: number, a0 = 0, a1 = Math.PI * 2) {
    const n = Math.max(8, Math.ceil(((a1 - a0) * r) / 0.5));
    const p = Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [cu + Math.cos(a) * r, cv + Math.sin(a) * r]; });
    if (a1 - a0 > 6.28) this.path(p.slice(0, -1), w, true); else this.path(p, w);
  }
  dot(u: number, v: number, r: number) { fill(this.d, Array.from({ length: 10 }, (_, i) => this.at(u + Math.cos(i * 0.6283) * r, v + Math.sin(i * 0.6283) * r)), this.alpha); }
  box(u0: number, v0: number, u1: number, v1: number) { fill(this.d, [this.at(u0, v0), this.at(u1, v0), this.at(u1, v1), this.at(u0, v1)], this.alpha); }
}

function base(o: Sink, f: Field, pitch: number) {
  if (o.mute) return;
  const { pts, idx } = zoneTri(f.z), g = o.g;
  o.frameUV(f.o);
  const mow = f.mow && (f.surf === S.grass || f.surf === S.turf) ? pitch : 0;
  g.depth = DEPTH.base + 1 + f.rank; g.lift = f.z.lift;
  g.buf.set(f.surf, f.color, 0, mow, f.mow === 2 ? 1 : 0, f.wear);
  for (let i = 0; i < idx.length; i += 3) g.poly([g.row(pts[idx[i]]), g.row(pts[idx[i + 1]]), g.row(pts[idx[i + 2]])]);
}

function tex(d: Drape, surf: number, hex: number) { d.buf.set(surf, hex); return d; }

export function buildBank(o: Sink, k: Bank) {
  const g = o.g;
  if (!o.solids) {
    o.frameUV(k.o);
    g.depth = DEPTH.base + 3; g.lift = k.fields[0].z.lift + 0.002;
    g.buf.set(k.surf, k.color, 0, 0, 0, k.fields[0].wear);
    g.poly(k.ring.map((p) => g.row(p)));
    o.worldUV();
    if (o.lod === 0) for (const f of k.fields) if (f.game === 'tennis' || f.game === 'pickleball') {
      const L = local(f.o), [l, w] = SIZE[f.game]!;
      tex(o.wear, K.soft, shade(f.color, 1.18));
      for (const s of [-1, 1]) blob(o.wear, L, s * (l + 0.6), 0, 1.8, w * 0.8, 0.2 * (0.3 + f.wear), 0.3, 14, 0.15);
    }
  }
  if (k.surf === S.sand) edging(o, k.ring, 0.1);
  else if (o.lod === 0 && !o.solids && k.fenced) edging(o, k.ring, 0.03, true);
}

function edging(o: Sink, ring: XZ[], h: number, stone = false) {
  if (o.solids || o.lod) return;
  const pts = densify([...ring, ring[0]], 4), k = o.kit;
  k.frame(0, 0, 0, 0);
  let run: V3[] = [];
  const flush = () => {
    if (run.length > 1) {
      k.s.floor = NaN; k.fin(stone ? F.concrete : F.wood, stone ? 0xa09b90 : 0x7a6654, 0.6); k.s.a0 = 0.15;
      const w = stone ? 0.07 : 0.05;
      k.sweep(run, [[-w, -0.15], [w, -0.15], [w, h - 0.012], [w - 0.012, h], [-w + 0.012, h], [-w, h - 0.012]] as P2[]);
    }
    run = [];
  };
  for (const p of pts) { if (o.owns(p) || run.length && o.owns([run[run.length - 1][0], run[run.length - 1][2]])) run.push([p[0], o.M.t.at(p[0], p[1]) + 0.02, p[1]]); else flush(); }
  flush();
}

export function buildField(o: Sink, plan: Plan, f: Field) {
  field(o, plan, f);
  o.under.flush();
}

function field(o: Sink, plan: Plan, f: Field) {
  const draw = !o.solids;
  const covers = coverSize(f);
  if (draw && !f.bank && !f.under) base(o, f, covers);
  o.worldUV();
  for (const d of [o.under, o.wear, o.paint]) d.lift = f.z.lift + 0.008;
  o.under.collect(o.hard, DEPTH.fill, f.wear);
  const at = local(f.o);
  const ink = f.natural ? K.chalk : K.paint;
  const pen = new Pen(o.paint, at, f.natural ? 0.92 - f.wear * 0.2 : 0.95);
  o.paint.buf.set(ink, f.line);
  const R = rng(hashStr(f.z.a.id));
  const yawU = facing(f.o.ux, f.o.uz);
  const stand = (u: number, v: number, yaw: number, r = 0, h = 0, posts: number[][] = [[0, 0]], tag = 0) => {
    const p = at(u, v);
    if (!o.at(p, yaw)) return false;
    if (r) for (const [x, z] of posts) solid(o, x, z, r, h, tag);
    return draw;
  };
  switch (f.game) {
    case 'soccer': case 'hockey': case 'rugby': return soccer(o, plan, f, pen, draw, R, stand, yawU);
    case 'football': return football(o, f, pen, draw, stand, yawU);
    case 'flag': if (draw) flagField(o, f, pen); return;
    case 'tennis': case 'pickleball': return courts(o, f, pen, draw, stand, yawU);
    case 'basketball': return basketball(o, f, pen, draw, R, stand, yawU);
    case 'volley': return volley(o, f, pen, draw, R, stand, yawU);
    case 'four': if (draw) { const a = f.o.hl - 0.1, b = f.o.hw - 0.1; pen.rect(-a, -b, a, b, 0.05); pen.ln(0, -b, 0, b, 0.05); pen.ln(-a, 0, a, 0, 0.05); } return;
    case 'diamond': if (f.diamond) diamond(o, plan, f, f.diamond, draw); return;
    case 'oval': oval(o, f, draw); return;
    case 'runway': runway(o, plan, f, pen, draw, stand, yawU); return;
    case 'pit': if (draw) edging(o, f.z.poly[0], 0.04, true); return;
    case 'circle': case 'sector': throwing(o, f, draw); return;
    case 'wade': case 'plain': return;
  }
}

type Stand = (u: number, v: number, yaw: number, r?: number, h?: number, posts?: number[][], tag?: number) => boolean;
function solid(o: Sink, x: number, z: number, r: number, h: number, tag = 0) {
  if (!o.solids) return;
  const p = o.kit.P(x, 0, z);
  o.solids.push({ x: p[0], y: p[1], z: p[2], r, h, ...(tag ? { tag } : {}) });
}
function lend(o: Sink, stand: Stand, target: XZ, [u, v, yaw, r, h, back]: number[], draw: () => void) {
  const tag = lentTo(target), { s, w } = o.kit;
  if (!stand(u, v, yaw, r, h, [[0, back]], tag)) return;
  const s0 = s.n, w0 = w.n;
  draw();
  if (tag) { s.tag(s0, tag); w.tag(w0, tag); }
}

function fit(f: Field, L: number, Wd: number, margin: number, min = 0.5): [number, number, number] | null {
  const snug = f.o.hl < L + margin && f.o.hl > L * 0.93 && f.o.hw > Wd * 0.93 && f.o.hw < Wd + margin;
  const m = snug ? 0.04 : margin;
  const k = Math.min(1, (f.o.hl - m) / L, (f.o.hw - m) / Wd);
  return k < min ? null : [L * k, Wd * k, k];
}
function coverSize(f: Field) { return f.game === 'football' ? 4.572 : f.game === 'diamond' ? 5 : f.game === 'soccer' ? 5 : 3.5; }

function dims(f: Field): [number, number, number] | null {
  if (f.game === 'hockey') { const hl = Math.min(f.o.hl - 1, 45.7), hw = Math.min(f.o.hw - 1, 27.5); return hl > 10 && hw > 6 ? [hl, hw, hl / 45.7] : null; }
  const hl = Math.min(f.o.hl - 1.5, 55), hw = Math.min(f.o.hw - 1.5, 35);
  return hl < 8 || hw < 5 ? null : [hl, hw, clamp(hl / 50, 0.4, 1)];
}

function soccer(o: Sink, plan: Plan, f: Field, pen: Pen, draw: boolean, R: () => number, stand: Stand, yawU: number) {
  const d = dims(f); if (!d) return;
  const [hl, hw, k] = d, at = pen.at, w = 0.12, rug = f.game === 'rugby', hoc = f.game === 'hockey';
  if (draw) {
    pen.rect(-hl, -hw, hl, hw, w); pen.ln(0, -hw, 0, hw, w);
    if (hoc) for (const s of [-1, 1]) { pen.ln(s * hl * 0.5, -hw, s * hl * 0.5, hw, w); const r = Math.min(14.6 * Math.max(k, 0.7), hw - 2); pen.path([...arcPts(s * hl, 1.83, r, Math.PI / 2, Math.PI * (s > 0 ? 1 : 0)), ...arcPts(s * hl, -1.83, r, s > 0 ? Math.PI : 0, s > 0 ? Math.PI * 1.5 : -Math.PI / 2)], w); }
    else if (rug) { for (const s of [-1, 1]) { pen.ln(s * (hl - 10 * k), -hw, s * (hl - 10 * k), hw, w); pen.ln(s * (hl - 32 * k), -hw, s * (hl - 32 * k), hw, w); } }
    else {
      pen.arc(0, 0, 9.15 * k, w); pen.dot(0, 0, 0.15);
      const bw = Math.min(20.15 * k, hw - 1);
      for (const s of [-1, 1]) {
        pen.path([[s * hl, -bw], [s * (hl - 16.5 * k), -bw], [s * (hl - 16.5 * k), bw], [s * hl, bw]], w);
        pen.path([[s * hl, -9.16 * k], [s * (hl - 5.5 * k), -9.16 * k], [s * (hl - 5.5 * k), 9.16 * k], [s * hl, 9.16 * k]], w);
        pen.dot(s * (hl - 11 * k), 0, 0.15);
        const a = Math.acos(5.5 / 9.15), c = s > 0 ? Math.PI : 0;
        pen.arc(s * (hl - 11 * k), 0, 9.15 * k, w, c - a, c + a);
        if (!o.lod) for (const t of [-1, 1]) { const c0 = Math.atan2(-t, -s); pen.arc(s * hl, t * hw, 1, w, c0 - Math.PI / 4, c0 + Math.PI / 4); }
      }
    }
    worn(o, f, R, at, hl, hw);
  }
  if (f.under) return;
  const strength = Math.max(k, 0.75), gw = hoc ? 3.66 : 7.32 * strength;
  for (const s of [-1, 1]) {
    if (rug) { if (stand(s * (hl - 10 * k), 0, yawU + (s > 0 ? 0 : Math.PI))) kit.goalpost(o.kit, 0x223355); continue; }
    if (stand(s * hl, 0, yawU + (s > 0 ? 0 : Math.PI), 0.1, 2.4, [[-gw / 2, 0], [gw / 2, 0]]) || (o.solids && o.owns(at(s * hl, 0)))) {
      const goal = draw ? kit.goal.bind(null, o.kit) : goalNet.bind(null, o);
      if (hoc) goal(gw, 2.14, 0, 1.2, true); else goal(gw, 2.44 * Math.max(k, 0.8), 1.0, o.M.zones.has(...at(s * (hl + 2.3), 0), 'parking') ? 1.4 : 2.2);
    }
    for (const t of [-1, 1]) if (stand(s * hl, t * hw, yawU + R() * 2)) kit.flag(o.kit, 0xe0601c);
  }
  if (f.game === 'soccer' && hl > 35) for (const s of [-1, 1]) {
    const p = at(s * 12, -(hw + 2.8));
    if (o.owns(p) && free(o.M, plan, f, p, 1.5) && stand(s * 12, -(hw + 2.8), facing(-f.o.uz, f.o.ux))) kit.bench(o.kit, 4.5);
    if (o.solids && o.owns(p) && free(o.M, plan, f, p, 1.5)) benchSolid(o, 4.5);
  }
}

function free(M: Model, plan: Plan, f: Field, p: XZ, r: number) {
  const [x, z] = p;
  for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
    const q = M.zones.at(x + a, z + b);
    if (q && q !== f.z && q.a.kind !== 'grass' && q.a.kind !== 'park') return false;
  }
  return !M.L.onRoad(x, z, r + 1) && !M.F.inBuilding(x, z, r) && !plan.fenceNear(x, z, r) && !M.g.near(x, z, r + 4).some((h) => h.d < h.e.hw + r)
    && !(M.F.byChunk.get(chunkId(x, z)) ?? []).some((it) => Math.abs(it.x - x) < r + 1 && Math.abs(it.z - z) < r + 1);
}
const arcPts = (cu: number, cv: number, r: number, a0: number, a1: number) => Array.from({ length: 13 }, (_, i) => { const a = lerp(a0, a1, i / 12); return [cu + Math.cos(a) * r, cv + Math.sin(a) * r]; });

function worn(o: Sink, f: Field, R: () => number, at: Map2, hl: number, hw: number) {
  if (!f.natural || f.wear < 0.15 || f.under || o.mute) return;
  const w = f.wear, dirt = 0x8a7656;
  for (const s of [-1, 1]) {
    tex(o.wear, S.trail, 0x8d7a5c); blob(o.wear, at, s * (hl - 2.5), 0, 3 + 3 * w, 4 + 3 * w, 0.85 * Math.min(1, w * 1.3), 0.35, 16, 0.2);
    tex(o.wear, S.grass, 0x8a8450); blob(o.wear, at, s * (hl - 8), 0, 10, 12, 0.5 * w, 0.3, 14, 0.25);
    if (w > 0.5) { tex(o.wear, S.trail, dirt); blob(o.wear, at, s * (hl - 11), (R() - 0.5) * 4, 2.2, 2.6, 0.5 * w, 0.3, 10, 0.3); }
  }
  tex(o.wear, S.grass, 0x8f8a55); blob(o.wear, at, 0, 0, hl * 0.3, hw * 0.4, 0.45 * w, 0.25, 16, 0.3);
  tex(o.wear, S.trail, dirt); blob(o.wear, at, 0, 0, 2.5, 3, 0.5 * w, 0.3, 10, 0.3);
  const n = Math.round(w * 10);
  for (let i = 0; i < n; i++) {
    const u = (R() - 0.5) * hl * 1.7, v = (R() - 0.5) * hw * 1.6, r = 2 + R() * 7;
    tex(o.wear, i % 3 ? S.grass : S.trail, i % 3 ? 0x807c4c : dirt); blob(o.wear, at, u, v, r * (0.8 + R()), r, (i % 3 ? 0.45 : 0.35) * w, 0.2, 10, 0.35);
  }
  if (w > 0.6 && !o.lod) { tex(o.wear, S.trail, dirt); blob(o.wear, at, 0, -(hw + 1), 14, 2, 0.6, 0.3, 12, 0.2); }
}

function football(o: Sink, f: Field, pen: Pen, draw: boolean, stand: Stand, yawU: number) {
  const k0 = f.play?.k ?? Math.min(1, (f.o.hl - 0.3) / 54.86, (f.o.hw - 0.3) / 24.4);
  if (k0 < 0.4 && !f.look.fields) return;
  const list = f.look.fields ?? [{ u: 0, v: 0, hl: 54.86 * k0, hw: 24.4 * k0, ends: true }];
  for (const q of list) {
    const wb = o.M.input.bounds, inMap = (u: number, v: number) => { const [x, z] = obbPt(f.o, q.u + u, q.v + v); return x > wb.minX && x < wb.maxX && z > wb.minZ && z < wb.maxZ; };
    const { hl, hw } = q, yd = hl / 60, at: Map2 = (u, v) => obbPt(f.o, q.u + u, q.v + v), p = new Pen(o.paint, at, pen.alpha);
    const inner = hl - 10 * yd;
    if (draw) {
      o.paint.buf.set(f.natural ? K.chalk : K.paint, f.line);
      if (f.accent && q.ends !== false) { tex(o.under, f.surf, f.accent); const u = new Pen(o.under, at); for (const s of [-1, 1]) u.box(s * inner, -hw, s * hl, hw); }
      p.rect(-hl, -hw, hl, hw, 0.2);
      for (let i = -50; i <= 50; i += 5) p.ln(i * yd, -hw, i * yd, hw, i % 50 === 0 && i ? 0.25 : 0.1);
      if (!o.lod) {
        const hash = Math.min(6.1, hw * 0.4);
        for (let i = -49; i < 50; i++) if (i % 5) for (const v of [-hash, hash, -hw + 0.45, hw - 0.45]) p.ln(i * yd, v - 0.3, i * yd, v + 0.3, 0.1);
        if (hw > 15) for (let i = -40; i <= 40; i += 10) for (const s of [-1, 1]) {
          const n = String(50 - Math.abs(i));
          numerals(o.paint, n, 1.0 * yd * 1.1, 1.83 * yd * 1.09, (x, y) => at(i * yd - s * x, s * (hw - 8.2 * yd - y)), p.alpha);
          if (i) { const dir = -Math.sign(i), x = i * yd + dir * 2.4 * yd, y = s * (hw - 9.1 * yd); fill(o.paint, [at(x, y), at(x, y + 0.4), at(x + dir * 0.9, y + 0.2)], p.alpha); }
        }
      }
      if (f.natural && f.wear >= 0.2) { tex(o.wear, S.grass, 0x8a8450); blob(o.wear, at, 0, 0, hl * 0.7, 7, 0.4 * f.wear, 0.3, 16, 0.1); }
    }
    if (q.ends === false) continue;
    for (const s of [-1, 1]) {
      if (!inMap(s * (hl + 2), 0)) continue;
      lend(o, stand, at(s * hl, 0), [q.u + s * hl, q.v, yawU + (s > 0 ? 0 : Math.PI), 0.25, 2, -POST_BACK], () => kit.goalpost(o.kit, f.accent || 0x1d2f52));
      for (const t of [-1, 1]) for (const u of [hl, inner]) if (stand(q.u + s * u, q.v + t * hw, yawU)) kit.pylon(o.kit);
    }
  }
}

function flagField(o: Sink, f: Field, pen: Pen) {
  const hl = Math.min(f.o.hl - 1, 36.6), hw = Math.min(f.o.hw - 1, 13.7);
  if (hl < 12) return;
  pen.alpha = 0.8; o.paint.buf.set(K.paint, f.line);
  pen.rect(-hl, -hw, hl, hw, 0.1);
  for (const i of [-0.75, 0]) for (const s of i ? [-1, 1] : [1]) pen.ln(s * i * hl, -hw, s * i * hl, hw, 0.1);
  if (!o.lod) for (const i of [-0.375, 0.375]) for (let v = -hw; v < hw - 1; v += 3) pen.ln(i * hl, v, i * hl, v + 1.5, 0.1);
}

function courts(o: Sink, f: Field, pen: Pen, draw: boolean, stand: Stand, yawU: number) {
  const [cl, cw] = SIZE[f.game]!, tn = f.game === 'tennis';
  const n = f.bank ? 1 : clamp(Math.floor((f.o.hw * 2 + 2) / (cw * 2 + 4)), 1, 8);
  const d = fit({ ...f, o: { ...f.o, hw: f.o.hw / n } }, cl, cw, f.bank ? 0.04 : 0.5, 0.6);
  if (!d) return;
  const k = f.bank ? Math.min(1, f.o.hl / cl + 0.01, f.o.hw / cw + 0.01) : d[2], l = cl * k, w = cw * k;
  for (let i = 0; i < n; i++) {
    const cv = (i - (n - 1) / 2) * ((f.o.hw * 2) / n);
    if (draw) {
      const u = new Pen(tex(o.under, S.court, f.inner), pen.at);
      u.box(-l, cv - w, l, cv + w);
      const sv = tn ? 6.4 * k : 2.13 * k, sw = tn ? 4.115 * k : w, lw = 0.05;
      if (!tn && f.look.accent) { const a = new Pen(tex(o.under, S.court, f.accent), pen.at); a.box(-sv, cv - w, sv, cv + w); }
      tex(o.wear, K.soft, shade(f.inner, 1.2));
      for (const s of [-1, 1]) blob(o.wear, pen.at, s * (l - 1.2), cv, 2.2, sw, 0.12 + 0.3 * f.wear, 0.3, 12, 0.15);
      o.paint.buf.set(K.paint, f.line);
      pen.rect(-l, cv - w, l, cv + w, lw * 1.3);
      if (tn) { for (const s of [-1, 1]) { pen.ln(-l, cv + s * sw, l, cv + s * sw, lw); pen.ln(s * l, cv, s * (l - 0.2), cv, lw); } pen.ln(-sv, cv, sv, cv, lw); }
      else for (const s of [-1, 1]) pen.ln(s * l, cv, s * sv, cv, lw);
      for (const s of [-1, 1]) pen.ln(s * sv, cv - sw, s * sv, cv + sw, lw);
    }
    const half = w + (tn ? 0.914 : 0.3);
    if (o.solids && o.at(pen.at(0, cv), yawU)) netSolid(o, half);
    if (draw && stand(0, cv, yawU)) kit.courtNet(o.kit, half, tn ? 1.07 : 0.914, tn ? 0.914 : 0.864, !tn, f.look.fence === 'club' ? 0x1c1e20 : 0x1f3a2e);
  }
}
function netSolid(o: Sink, half: number) {
  const p = o.kit.P(0, 0, 0);
  o.solids!.push({ x: p[0], y: p[1], z: p[2], r: 0.05, h: 0.9, len: half * 2, yaw: Math.atan2(o.kit.sn, o.kit.c) });
}

function basketball(o: Sink, f: Field, pen: Pen, draw: boolean, R: () => number, stand: Stand, yawU: number) {
  const G = f.play, full = !!G || f.o.hl > 9.2 && f.o.hl / f.o.hw > 1.3 || (f.o.hl > 8.6 && f.o.hw > 7 && f.o.hl / f.o.hw > 1.35);
  if (f.o.hw < 4 || f.o.hl < 5) return;
  const lw = 0.05;
  let ends = [1, -1];
  if (!full) {
    const score = (s: number) => { const p = pen.at(s * (f.o.hl + 3), 0); return (o.M.F.inBuilding(p[0], p[1], 2) ? 2 : 0) + (o.M.L.onRoad(p[0], p[1], 3) ? -2 : 0) + (o.M.g.near(p[0], p[1], 5).length ? -1 : 0); };
    ends = [score(1) >= score(-1) ? 1 : -1];
  }
  const m = f.bank ? 0.1 : 0.8;
  const hw = G?.hw ?? (full ? Math.min(7.62, f.o.hw - m * 0.6) : Math.min(7.62, f.o.hw - 0.4));
  const hl = G?.hl ?? (full ? Math.min(12.8, f.o.hl - m) : f.o.hl - 0.9), k = Math.min(1, (full ? hl : hl * 1.6) / 12.8, hw / 7.62 * 1.05);
  const lane = 1.83 * (k < 0.8 ? 1.2 * k : 1), ft = 5.8 * Math.max(k, 0.75);
  if (draw) {
    if (f.inner) new Pen(tex(o.under, S.court, f.inner), pen.at).box(-hl, -hw, hl, hw);
    if (!f.accent && !o.lod) {
      tex(o.wear, K.grime, 0x2a2826);
      for (let i = 0; i < 3 + f.wear * 5; i++) {
        let u = (R() - 0.5) * hl * 1.8, v = (R() - 0.5) * hw * 1.8, a = R() * 6.28; const c: XZ[] = [];
        for (let j = 0; j < 10; j++) { c.push(pen.at(clamp(u, -f.o.hl, f.o.hl), clamp(v, -f.o.hw, f.o.hw))); a += (R() - 0.5) * 1.1; u += Math.cos(a) * 0.5; v += Math.sin(a) * 0.5; }
        stroke(o.wear, c, 0.025, 0.55);
      }
    }
    if (!f.accent) { pen.alpha = 0.8; o.paint.buf.set(K.worn, f.line); }
    if (full) { pen.rect(-hl, -hw, hl, hw, lw); pen.ln(0, -hw, 0, hw, lw); pen.arc(0, 0, 1.83 * Math.max(k, 0.8), lw); }
    else { const s = ends[0]; pen.path([[s * hl, -hw], [-s * (f.o.hl - 0.4), -hw], [-s * (f.o.hl - 0.4), hw], [s * hl, hw]], lw, true); }
  }
  for (const s of ends) {
    const rimU = s * (hl - RIM_IN);
    if (draw) {
      if (f.accent) { new Pen(tex(o.under, S.court, f.accent), pen.at).box(s * hl, -lane, s * (hl - ft), lane); }
      if (!f.accent) { tex(o.wear, K.soft, 0x5a5550); blob(o.wear, pen.at, s * (hl - 3), 0, 3, 2.6, 0.3, 0.3, 10, 0.2); }
      pen.path([[s * hl, -lane], [s * (hl - ft), -lane], [s * (hl - ft), lane], [s * hl, lane]], lw);
      const c = s > 0 ? Math.PI : 0;
      pen.arc(s * (hl - ft), 0, 1.83 * Math.max(k, 0.8), lw, c - Math.PI / 2, c + Math.PI / 2);
      if (!o.lod) {
        for (let i = 0; i < 6; i++) { const a = c + Math.PI / 2 + 0.3 + i * 0.46; pen.arc(s * (hl - ft), 0, 1.83 * Math.max(k, 0.8), lw, a, a + 0.25); }
        for (const t of [-1, 1]) for (const q of [2.13, 3.05, 3.96, 4.88]) if (q < ft) pen.ln(s * (hl - q), t * lane, s * (hl - q), t * (lane + 0.2), lw);
      }
      const r3 = G?.arc ?? Math.min(6.75, hw - 0.6, (full ? hl : hl * 2) - 2.5), side = G ? r3 : Math.min(r3 - 0.7, hw - 0.7), a = Math.asin(side / r3);
      const pts: number[][] = [[s * hl, side]];
      for (let i = 0; i <= 24; i++) { const t = lerp(a, -a, i / 24); pts.push([rimU - s * Math.cos(t) * r3, Math.sin(t) * r3]); }
      pts.push([s * hl, -side]);
      pen.path(pts, lw);
    }
    const pole = hl - RIM_IN + POLE_BACK;
    lend(o, stand, pen.at(rimU, 0), [s * pole, 0, yawU + (s > 0 ? Math.PI : 0), 0.12, 3, 0], () => kit.hoop(o.kit, POLE_BACK - 0.4, f.accent ? 0x1e2430 : 0x3a3d40));
  }
}

function volley(o: Sink, f: Field, pen: Pen, draw: boolean, R: () => number, stand: Stand, yawU: number) {
  const n = !f.bank && f.o.hw > 11 && f.o.hl < 16 ? Math.floor((f.o.hw * 2) / 12) : 1;
  const l = Math.min(8, f.o.hl - 0.6), w = Math.min(4, f.o.hw / n - 0.6);
  if (!f.bank && draw && f.surf === S.sand && f.z.poly[0].length < 40) edging(o, f.z.poly[0], 0.1);
  for (let i = 0; i < n; i++) {
    const cv = (i - (n - 1) / 2) * ((f.o.hw * 2) / n);
    if (draw) {
      tex(o.wear, S.sand, shade(f.color, 0.9));
      for (let j = 0; j < 6; j++) blob(o.wear, pen.at, (R() - 0.5) * l * 1.6, cv + (R() - 0.5) * w * 1.5, 1.5 + R() * 2, 1.2 + R() * 1.5, 0.5, 0.3, 10, 0.3);
      o.paint.buf.set(f.surf === S.sand ? K.tape : K.paint, f.line);
      pen.rect(-l, cv - w, l, cv + w, 0.05);
      if (f.surf !== S.sand) { pen.ln(0, cv - w, 0, cv + w, 0.05); for (const s of [-1, 1]) pen.ln(s * 3, cv - w, s * 3, cv + w, 0.05); }
    }
    const half = w + 1;
    const tight = f.bank ? f.bank.fields.length > 1 && f.bank.fields.some((g) => g !== f && dist([g.o.cx, g.o.cz], [f.o.cx, f.o.cz]) < 14) : n > 1 || ![-1, 1].every((t) => !o.M.F.inBuilding(...pen.at(0, t * (half + 2.5)), 1) && !o.M.L.onRoad(...pen.at(0, t * (half + 2.5))));
    if (stand(0, cv, yawU, 0.12, 2, [[-half, 0], [half, 0]])) kit.volleyNet(o.kit, half, w, 2.35, tight || f.surf !== S.sand);
  }
}


function fillShape(d: Drape, z: Zone, ...rings: XZ[][]) {
  if (d.muted) return;
  const { pts, idx } = triangulate(rings);
  for (let i = 0; i < idx.length; i += 3) fillIn(d, z, [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]]);
}

function fillIn(d: Drape, z: Zone, q: XZ[]) {
  if (d.muted) return;
  const { pts, idx } = zoneTri(z);
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of q) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const c0 = d.clip;
  if (c0 && (x1 < c0.minX || x0 > c0.maxX || z1 < c0.minZ || z0 > c0.maxZ)) return;
  for (let i = 0; i < idx.length; i += 3) {
    const T = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]];
    if (Math.max(T[0][0], T[1][0], T[2][0]) < x0 || Math.min(T[0][0], T[1][0], T[2][0]) > x1 || Math.max(T[0][1], T[1][1], T[2][1]) < z0 || Math.min(T[0][1], T[1][1], T[2][1]) > z1) continue;
    let c: number[][] = q;
    const sg = area(T) > 0 ? 1 : -1;
    for (let e = 0; e < 3 && c.length >= 3; e++) {
      const a = T[e], b = T[(e + 1) % 3], nx = -(b[1] - a[1]) * sg, nz = (b[0] - a[0]) * sg;
      c = clipHalf(c, nx, nz, nx * a[0] + nz * a[1]);
    }
    if (c.length >= 3) fill(d, c as XZ[]);
  }
}
const disc = (at: Map2, u: number, v: number, r: number, n = 32) => Array.from({ length: n }, (_, i) => at(u + Math.cos((i / n) * 6.2832) * r, v + Math.sin((i / n) * 6.2832) * r));

function diamond(o: Sink, plan: Plan, f: Field, d: Diamond, draw: boolean) {
  const B = d.base, k = B / 27.43, D = B * Math.SQRT2;
  const at: Map2 = (a, s) => [d.home[0] + d.dx * a - d.dz * s, d.home[1] + d.dz * a + d.dx * s];
  const yaw = facing(d.dx, d.dz);
  const pm = moundDistance(B, d.skinned), arcR = d.skinned ? 18.3 * (B / 18.29) : 28.96 * k;
  const clay = f.look.clay ?? (d.skinned ? 0x96785a : 0x82523c), homeR = 3.96 * Math.max(k, 0.75);
  if (draw && !o.mute) {
    tex(o.under, S.clay, clay);
    const warn = f.look.warning ?? (d.pro ? 3.5 : 0);
    if (warn) band(o.under, f.z, warn, (p) => { const a = (p[0] - d.home[0]) * d.dx + (p[1] - d.home[1]) * d.dz, s = -(p[0] - d.home[0]) * d.dz + (p[1] - d.home[1]) * d.dx; return Math.hypot(a, s) > d.base * 2 && a + 8 > Math.abs(s); });
    const fine = o.lod ? 0.45 : 1, place = (r: XZ[]) => r.map(([a, s]) => at(a, s));
    if (f.look.hub) hubFloor(o.under, d, clay, fine);
    const ring = place(d.skinned ? skinEdge(B, 13.7 * (B / 18.29), arcR, fine) : infieldEdge({ base: B, mound: pm, arc: arcR, home: homeR }, fine));
    if (f.natural && !f.look.hub) {
      const n = ring.length, sg = area(ring) > 0 ? -1 : 1, m = miters([ring[n - 1], ...ring, ring[0]], 1.5).slice(1, -1), spread = d.skinned ? 1.1 : 0.5;
      const out = (i: number): XZ => [ring[i][0] + m[i][0] * spread * sg, ring[i][1] + m[i][1] * spread * sg], u = o.under;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, p = ring[i], q = ring[j], P = out(i), Q = out(j);
        if ([p, q, P, Q].every((v) => inPoly(f.z.poly, v[0], v[1]))) u.poly([u.row(p, 0, 0, 0, 1), u.row(q, 0, 0, 0, 1), u.row(Q, 0, 0, 0, 0), u.row(P, 0, 0, 0, 0)]);
      }
    }
    if (d.skinned) {
      if (!f.look.hub) fillShape(o.under, f.z, ring);
      if (!o.lod && f.natural) {
        const R = rng(hashStr(f.z.a.id));
        for (let i = 0; i < 9; i++) {
          const a = (0.2 + R() * 0.9) * D, s = (R() - 0.5) * a * 1.3, p = at(a, s);
          if (edgeDist(f.z.poly, p[0], p[1]) < 4 || !inPoly(f.z.poly, p[0], p[1]) || (d.mound && Math.hypot(a - pm, s) < 10)) continue;
          tex(o.wear, S.clay, shade(clay, i % 2 ? 1.1 : 0.88)); blob(o.wear, at, a, s, 2 + R() * 3, 2 + R() * 3, 0.4, 0.25, 10, 0.3);
        }
      }
    } else {
      fillShape(o.under, f.z, ring, place(infieldGrass(B, 3.96 * k, homeR, fine)));
      if (!d.mound) fill(o.under, disc(at, pm, 0, MOUND.r, 28));
    }
    if (d.mound && o.owns(at(pm, 0))) mound(o, (a, s) => at(pm + a, s), clay, f.wear, d.skinned);
    tex(o.wear, S.clay, shade(clay, 0.85));
    blob(o.wear, at, 0, 0, homeR, homeR, 0.6, 0.4, 14, 0.1);
    if (!d.mound) blob(o.wear, at, pm, 0, 2.5, 2.5, 0.55, 0.4, 12, 0.1);
    for (const [a, s] of [[D / 2, D / 2], [D, 0], [D / 2, -D / 2]]) blob(o.wear, at, a - 1, s * 0.95, 2.4, 2.4, 0.4, 0.3, 10, 0.2);

    o.paint.buf.set(K.chalk, f.line);
    const p = new Pen(o.paint, at, 0.9);
    for (const [i, s] of [[0, -1], [1, 1]] as const) {
      const len = d.foul[i] - warn - 0.5;
      if (len > 5) p.ln(1.2, s * 1.2, len * Math.SQRT1_2, s * len * Math.SQRT1_2, 0.08);
      if (!o.lod) {
        p.rect(-0.92, s * 0.37, 0.92, s * 1.59, 0.07);
        const c0 = B * 0.75, q = Math.SQRT1_2, Q = (x: number, y: number) => [(x + y) * q, s * (x - y) * q];
        if (d.pro || !d.skinned) p.path([Q(c0, -4.5), Q(c0, -7.5), Q(c0 + 6, -7.5), Q(c0 + 6, -4.5)], 0.07);
        if (s > 0) p.path([Q(B / 2, 0), Q(B / 2, -0.914), Q(B, -0.914), Q(B, 0)], 0.07);
      }
    }
  }
  const on = (a: number, s: number, turn = 0) => o.at(at(a, s), yaw + turn);
  for (const [a, s] of [[D / 2, D / 2], [D, 0], [D / 2, -D / 2]]) if (draw && on(a, s, Math.PI / 4)) kit.bag(o.kit);
  if (draw && on(0, 0)) kit.plate(o.kit);
  if (d.pro && f.look.outfield === 'pad') for (const [i, s] of [[0, -1], [1, 1]] as const) {
    const r = d.foul[i] * Math.SQRT1_2;
    if (on(r, s * r, -s * Math.PI / 4)) { solid(o, 0, 0, 0.1, 6); if (draw) kit.foulPole(o.kit, d.skinned ? 7 : 11, -s); }
  }
  if (f.look.hub) return buildHub(o, d, f.look.hub, draw);
  if (!d.pro) for (const s of [-1, 1]) {
    const p = at(B * 0.35, s * (B * 0.35 + 9));
    if (o.M.F.inBuilding(p[0], p[1], 2) || o.M.L.onRoad(p[0], p[1], 2) || plan.near(p[0], p[1]).some((q) => q !== f && inPoly(q.z.poly, p[0], p[1])) || o.M.g.near(p[0], p[1], 4).some((h) => h.d < h.e.hw + 1.5)) continue;
    if (o.at(p, yaw + (s > 0 ? Math.PI / 4 : -Math.PI / 4))) draw ? kit.bench(o.kit, 4.5) : benchSolid(o, 4.5);
  }
}

function mound(o: Sink, at: Map2, clay: number, wear: number, shared: boolean) {
  const g = tex(o.hard, S.clay, clay), b = g.buf, floor = o.under.lift - 0.003;
  const c = at(0, 0), f = at(1, 0), dx = f[0] - c[0], dz = f[1] - c[1], e = 0.1;
  const rows = moundGrid(o.lod ? 20 : 40, o.lod ? 2 : 1).map((ring) => ring.map(([a, s]) => {
    const p = at(a, s), n = o.M.t.normal(p[0], p[1]), up = moundAt(a, s);
    const lean = 3 / (2 * e), ga = (moundAt(a + e, s) - moundAt(a - e, s)) * lean, gs = (moundAt(a, s + e) - moundAt(a, s - e)) * lean;
    const nx = n[0] - dx * ga + dz * gs, nz = n[2] - dz * ga - dx * gs, l = Math.hypot(nx, n[1], nz);
    const worn = Math.exp(-(((a + 0.75) / 0.6) ** 2) - ((s + 0.1) / 0.35) ** 2), foot = smooth(1.9, MOUND.r, Math.hypot(a, s));
    b.tint(shade(clay, lerp(1.38 - worn * 0.3, shared ? 1 : 0.76, 1 - up / MOUND.h)));
    return g.raised(p, floor + up + (shared ? 0.002 * (1 - foot) : 0), [nx / l, n[1] / l, nz / l], wear);
  }));
  for (let i = 1; i < rows.length; i++) {
    const I = rows[i - 1], O = rows[i];
    for (let j = 0; j < O.length; j++) {
      const q = (j + 1) % O.length;
      if (I.length === 1) b.tri(I[0], O[j], O[q]); else b.quadI(I[j], O[j], O[q], I[q]);
    }
  }
  o.paint.buf.set(K.paint, 0xe6e2da);
  o.paint.strokeAbove(at(MOUND.rubber, -0.305), at(MOUND.rubber, 0.305), 0.15, floor + MOUND.h + 0.01);
}

function band(d: Drape, z: Zone, w: number, want: (p: XZ) => boolean) {
  const r = densify([...z.poly[0], z.poly[0][0]], 6), sg = area(z.poly[0]) > 0 ? 1 : -1;
  const m = [...miters([r[r.length - 2], ...r, r[1]], 2)].slice(1, -1);
  const q = (i: number): XZ => [r[i][0] + m[i][0] * w * sg, r[i][1] + m[i][1] * w * sg];
  for (let i = 0; i < r.length - 1; i++) if (want(r[i]) && want(r[i + 1])) fill(d, [r[i], r[i + 1], q(i + 1), q(i)]);
}


interface Oval { inner: XZ[]; m: XZ[]; lanes: number; line: Line; closed: boolean }
const ovals = new WeakMap<Field, Oval | null>();
function ovalOf(f: Field): Oval | null {
  if (ovals.has(f)) return ovals.get(f)!;
  let res: Oval | null = null;
  const outer = f.z.poly[0];
  const width = (ring: XZ[], other: XZ[]) => { const ds = ring.filter((_, i) => i % 4 === 0).map((p) => edgeDist([other], p[0], p[1])).sort((a, b) => a - b); return ds[Math.floor(ds.length / 2)]; };
  if (f.z.poly.length > 1) {
    const hole = [...f.z.poly.slice(1)].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)))[0];
    const raw = densify([...hole, hole[0]], 3).slice(0, -1), n = raw.length;
    const ring = raw.map((_, i) => { let x = 0, z = 0; for (let j = -2; j <= 2; j++) { const p = raw[(i + j + n) % n]; x += p[0]; z += p[1]; } return [x / 5, z / 5] as XZ; });
    const sg = area(ring) > 0 ? -1 : 1;
    const m = miters([ring[n - 1], ...ring, ring[0]], 1.5).slice(1, -1).map((q) => [q[0] * sg, q[1] * sg] as XZ);
    res = { inner: ring, m, lanes: clamp(Math.round((width(ring, outer) + 0.2) / 1.22), 4, 9), line: new Line([...ring, ring[0]]), closed: true };
    if (res.lanes === 9) res.lanes = 8;
  } else {
    const n = outer.length, o = f.o;
    const inside = (p: XZ) => inRing(outer, p[0], p[1]);
    const c = [o.cx, o.cz]; const turn = area(outer) > 0 ? 1 : -1;
    const flags = outer.map((a, i) => {
      const b = outer[(i + 1) % n], l = dist(a, b) || 1, nx = (-(b[1] - a[1]) / l) * turn, nz = ((b[0] - a[0]) / l) * turn;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const toC = (c[0] - mx) * nx + (c[1] - mz) * nz;
      return toC < 0 && !inside([mx - nx * 6, mz - nz * 6]) ? 1 : 0;
    });
    let bestI = 0, bestL = 0;
    for (let i = 0; i < n; i++) if (flags[i] && !flags[(i + n - 1) % n]) {
      let l = 0, j = i; while (flags[j % n] && j < i + n) { l += dist(outer[j % n], outer[(j + 1) % n]); j++; }
      if (l > bestL) { bestL = l; bestI = i; }
    }
    if (bestL > 80) {
      const ring: XZ[] = [outer[bestI]];
      for (let j = bestI; flags[j % n] && j < bestI + n; j++) ring.push(outer[(j + 1) % n]);
      const r = densify(ring, 3);
      res = { inner: r, m: miters(r, 1.5).map((q) => [q[0] * turn, q[1] * turn] as XZ), lanes: 8, line: new Line(r), closed: false };
    }
  }
  ovals.set(f, res);
  return res;
}

function oval(o: Sink, f: Field, draw: boolean) {
  const v = ovalOf(f); if (!v || !draw || o.mute) return;
  const n = v.inner.length, N = v.closed ? n + 1 : n;
  const off = (i: number, d: number): XZ => { const j = i % n, p = v.inner[j], m = v.m[j]; return [p[0] + m[0] * d, p[1] + m[1] * d]; };
  const LW = 1.22;
  const ok = (i: number, d: number) => { const p = off(i, d); return f.z.index ? f.z.index.has(p[0], p[1]) : inPoly(f.z.poly, p[0], p[1]); };
  const along = (i: number) => Math.abs((v.inner[i % n][0] - f.o.cx) * f.o.ux + (v.inner[i % n][1] - f.o.cz) * f.o.uz);
  const straight = Math.max(0, f.o.hl - f.o.hw);
  const curved = (i: number) => {
    if (v.closed) return along(i) > straight;
    const a = v.m[(i - 3 + n) % n], b = v.m[(i + 3) % n]; return i > 3 && i < n - 4 && a[0] * b[0] + a[1] * b[1] < 0.985;
  };
  const ribbon = (d: Drape, d0: number, d1: number, a0: number, a1: number, want: (i: number) => boolean = () => true) => {
    for (let i = 0; i < N - 1; i++) if (want(i) && ok(i, d0 + 0.2) && ok(i + 1, d0 + 0.2)) d.poly([d.row(off(i, d0), 0, 0, 0, a0), d.row(off(i + 1, d0), 0, 0, 0, a0), d.row(off(i + 1, d1), 0, 0, 0, a1), d.row(off(i, d1), 0, 0, 0, a1)]);
  };
  if (f.look.dzone !== undefined) {
    const g = tex(o.under, S.track, f.color);
    fill(g, clipHalf(v.inner.map((p) => [p[0], p[1]]), f.o.ux, f.o.uz, f.o.cx * f.o.ux + f.o.cz * f.o.uz + f.look.dzone) as XZ[]);
  }
  if (f.accent) {
    const g = tex(o.under, S.track, f.accent);
    for (let i = 0; i < N - 1; i++) {
      const a = clamp((along(i) - straight + 4) / 10, 0, 1), b = clamp((along(i + 1) - straight + 4) / 10, 0, 1);
      if ((a || b) && ok(i, 1) && ok(i + 1, 1)) for (const [d0, d1, k0, k1] of [[0, LW * 4, 1, 1], [LW * 4, LW * 5, 1, 0]])
        g.poly([g.row(off(i, d0), 0, 0, 0, a * k0), g.row(off(i + 1, d0), 0, 0, 0, b * k0), g.row(off(i + 1, d1), 0, 0, 0, b * k1), g.row(off(i, d1), 0, 0, 0, a * k1)]);
    }
  }
  ribbon(tex(o.wear, K.soft, shade(f.color, 0.72)), 0.0, LW * 2, 0.5 * f.wear + 0.1, 0);
  o.paint.buf.set(K.paint, f.line);
  for (let l = 0; l <= v.lanes; l++) {
    const d = Math.max(0.06, l * LW);
    let run: XZ[] = [];
    for (let i = 0; i <= N; i++) {
      if (i < N && ok(i, clamp(d, 0.15, v.lanes * LW - 0.1))) run.push(off(i, d));
      else { if (run.length > 1) stroke(o.paint, run, 0.05, 0.9); run = []; }
    }
  }
  let fin = -1;
  for (let i = 0; i < n; i++) if (!curved((i + n - 1) % n) && curved(i) && (v.inner[i][0] - f.o.cx) * 1 + (v.inner[i][1] - f.o.cz) * 0.1 > 0 && ok(i, LW * 4)) { fin = i; break; }
  if (fin >= 0) {
    const m = v.m[fin], p = v.inner[fin], tx = -m[1], tz = m[0];
    const F2: Map2 = (u, w) => [p[0] + tx * u + m[0] * w, p[1] + tz * u + m[1] * w];
    stroke(o.paint, [F2(-2, 0), F2(-2, v.lanes * LW)], 0.08);
    if (!o.lod) for (let l = 0; l < v.lanes; l++) numerals(o.paint, String(l + 1), 0.45, 0.7, (x, y) => F2(-1.8 + y, (l + 0.5) * LW - x), 0.85);
  }
  if (!o.lod) {
    const total = v.line.len;
    [0xd8b020, 0x3aa060, 0x4080d0, 0xd8d8d8].forEach((c, j) => {
      o.paint.buf.set(K.paint, c);
      for (let l = 0; l < v.lanes; l++) {
        const s = (total * (0.1 + j * 0.23) + l * 7.04 * (j % 2 ? 1 : 0.5)) % total, i = Math.min(n - 1, v.line.seg(s));
        if (ok(i, (l + 1) * LW)) stroke(o.paint, [off(i, l * LW + 0.05), off(i, l * LW + (j === 3 ? LW - 0.05 : 0.6))], 0.05, 0.85);
      }
    });
    if (v.closed) {
      const k = o.kit; k.frame(0, 0, 0, 0);
      let run: V3[] = [];
      const flush = () => { if (run.length > 1) { k.s.floor = NaN; k.fin(F.paint, 0xd8d8d4, 0.4); k.s.a0 = 0.3; k.sweep(run, [[-0.03, -0.05], [0.03, -0.05], [0.025, 0.07], [-0.025, 0.07]]); } run = []; };
      for (let i = 0; i < N; i++) { const p = off(i, 0); if (o.owns(p) || (run.length && o.owns(off(i - 1, 0)))) run.push([p[0], o.M.t.at(p[0], p[1]), p[1]]); else flush(); }
      flush();
    }
  }
}

function runway(o: Sink, plan: Plan, f: Field, pen: Pen, draw: boolean, stand: Stand, yawU: number) {
  const { hl, hw } = f.o; let ends = 0;
  for (const s of [-1, 1]) if ([0.5, -1, 1.5].some((e) => { const p = pen.at(s * (hl + e), 0); return plan.near(p[0], p[1]).some((q) => q.game === 'pit' && inPoly(q.z.poly, p[0], p[1])); })) {
    ends++;
    const u = s * (hl - 3);
    if (stand(u, 0, yawU)) kit.takeoffBoard(o.kit);
    if (draw) { pen.ln(u, -hw, u, hw, 0.2); if (!o.lod) for (let i = 1; i < 5; i++) pen.ln(u - s * i * 6, hw - 0.3, u - s * i * 6, hw, 0.05); }
  }
  if (draw && !ends && hw > 0.8) for (const s of [-1, 1]) pen.ln(-hl, s * (hw - 0.05), hl, s * (hw - 0.05), 0.05);
}

function throwing(o: Sink, f: Field, draw: boolean) {
  if (f.game === 'circle') { if (o.at([f.o.cx, f.o.cz], facing(f.o.ux, f.o.uz))) { if (draw) kit.throwRing(o.kit, Math.min(1.25, f.o.hw - 0.2), f.surf !== S.track); } return; }
  const r = f.z.poly[0];
  let cx = 0, cz = 0, A = 0;
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], c = a[0] * b[1] - b[0] * a[1]; A += c; cx += (a[0] + b[0]) * c; cz += (a[1] + b[1]) * c; }
  const C: XZ = [cx / (3 * A), cz / (3 * A)];
  const u = (p: XZ) => (p[0] - C[0]) * f.o.ux + (p[1] - C[1]) * f.o.uz;
  const spread = (s: number) => { const e = r.map(u); const lim = s > 0 ? Math.max(...e) : Math.min(...e); const vs = r.filter((p) => Math.abs(u(p) - lim) < f.o.hl * 0.2).map((p) => -(p[0] - C[0]) * f.o.uz + (p[1] - C[1]) * f.o.ux); return Math.max(...vs) - Math.min(...vs); };
  const s = spread(1) < spread(-1) ? 1 : -1;
  const apex = r.reduce((a, b) => (u(b) * s > u(a) * s ? b : a));
  const L = dist(apex, C), dx = (C[0] - apex[0]) / L, dz = (C[1] - apex[1]) / L;
  const from: XZ = [apex[0] + dx * 1.3, apex[1] + dz * 1.3];
  const far = Math.max(...r.map((p) => dist(p, from)));
  if (draw) {
    let a0 = 0, a1 = 0;
    for (const p of r) { const ex = p[0] - from[0], ez = p[1] - from[1]; if (Math.hypot(ex, ez) < far * 0.5) continue; const a = Math.atan2(-ex * dz + ez * dx, ex * dx + ez * dz); a0 = Math.min(a0, a); a1 = Math.max(a1, a); }
    const p = new Pen(o.paint, (a, b) => [from[0] + dx * a - dz * b, from[1] + dz * a + dx * b]);
    for (const a of [a0 * 0.97, a1 * 0.97]) p.ln(Math.cos(a) * 2, Math.sin(a) * 2, Math.cos(a) * (far - 0.8), Math.sin(a) * (far - 0.8), 0.06);
    if (!o.lod) for (let d = 10; d < far - 2; d += 10) p.arc(0, 0, d, 0.06, a0 * 0.97, a1 * 0.97);
  }
  if (o.at(from, facing(dx, dz))) {
    if (far > 45) { cageSolid(o); if (draw) kit.cage(o.kit); }
    if (draw) kit.throwRing(o.kit, far > 45 ? 1.25 : 1.07, far <= 45);
  }
}
