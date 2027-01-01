

import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Trim } from '../arch.ts';
import { clamp, inset, rCenter, rd, rw, type Rect } from '../geom.ts';
import { KINDS } from '../kinds.ts';
import type { Fixture } from '../lightmap.ts';
import type { Finish } from '../looks/stage.ts';
import { rgb, shade, type Buf, type Mat, type Mesher } from '../mesher.ts';
import { woody, type Face } from '../ornament.ts';
import { HALF, type Cut, type Plan, type Wall } from '../plan.ts';
import type { Band } from '../wall-finishes.ts';
import { clearWells } from './sidegrade-fit.ts';
import { bevelsOf, depthOf, footingOf, guarded, wellAt, wellsOf, without, type Rim, type Tread, type Well } from './sidegrade-well.ts';

type V = [number, number, number];
type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;

const GUARD = 1.0, RAIL = 0.9;
const ownOf = (w: Well) => (w as Well & { own?: { draw?(D: Dressing, usual: () => void): void; solid?(put: Solid, deep: number): void } }).own;

const sunkIn = (plan: Plan) => wellsOf(plan).filter((w) => w.drop > 0);

export function layFloor(plan: Plan, solid: Solid): Solid {
  const wells = wellsOf(plan);
  if (!wells.length) return solid;
  clearWells(plan);
  const deep = Math.max(1, depthOf(plan) + 0.5), holes = sunkIn(plan).flatMap((w) => w.legs);
  const note = footingOf(plan), own: Solid = (x, y0, z, w, h, d, yaw, grp, kind) => { note(x, y0, z, w, h, d); solid(x, y0, z, w, h, d, yaw, grp, kind); };
  for (const w of wells) {
    const base = w.drop > 0 ? -deep : 0;
    ownOf(w)?.solid?.(solid, deep);
    for (const t of w.treads) { const [x, z] = rCenter(t.r); own(x, base, z, rw(t.r), t.y - base, rd(t.r), 0, GROUP.static, 'interior_floor'); }
    for (const e of runs(w)) {
      const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2, yaw = Math.atan2(-(e.b[1] - e.a[1]), e.b[0] - e.a[0]);
      if (e.walled) { if (w.drop > 0) solid(mx + e.out[0] * 0.1, -deep, mz + e.out[1] * 0.1, len + 0.04, deep, 0.2, yaw); }
      else if (e.head || !guarded(w)) continue;
      else if (w.drop > 0) own(mx + e.out[0] * 0.05, -deep, mz + e.out[1] * 0.05, len, deep + GUARD, 0.1, yaw, GROUP.prop);
      else own(mx - e.out[0] * 0.05, 0, mz - e.out[1] * 0.05, len, Math.max(e.y0, e.y1) + GUARD, 0.1, yaw, GROUP.prop);
    }
  }
  if (!holes.length) return solid;
  return (x, y0, z, sx, h, sz, yaw, grp, kind) => {
    const R = { x0: x - sx / 2, z0: z - sz / 2, x1: x + sx / 2, z1: z + sz / 2 }, left = without(R, holes);
    if (left.length === 1 && left[0] === R) { solid(x, y0, z, sx, h, sz, yaw, grp, kind); return; }
    for (const r of left) { const [a, b] = rCenter(r); solid(a, -deep, b, rw(r), deep, rd(r), 0, grp, kind); }
  };
}

type Corner = number[];
export function openFloor(plan: Plan, M: Mesher) {
  const wells = sunkIn(plan);
  if (!wells.length) return;
  const holes = wells.flatMap((w) => w.legs);
  for (const [m, b] of M.bufs) if (m !== 'glass' && m !== 'glow') clip(b, holes);
}

function clip(b: Buf, holes: Rect[]) {
  const P = b.pos, keep: number[] = [];
  let hit = false;
  const get = (i: number): Corner => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2], b.nor[i * 3], b.nor[i * 3 + 1], b.nor[i * 3 + 2], b.uv[i * 2], b.uv[i * 2 + 1], b.col[i * 3], b.col[i * 3 + 1], b.col[i * 3 + 2]];
  for (let i = 0; i < b.idx.length; i += 3) {
    const A = b.idx[i] * 3, B = b.idx[i + 1] * 3, C = b.idx[i + 2] * 3;
    let over: Rect[] | null = null;
    if (P[A + 1] > -0.03 && P[A + 1] < 0.2 && P[B + 1] > -0.03 && P[B + 1] < 0.2 && P[C + 1] > -0.03 && P[C + 1] < 0.2 && Math.abs(b.nor[A + 1]) > 0.9) {
      const x0 = Math.min(P[A], P[B], P[C]), x1 = Math.max(P[A], P[B], P[C]), z0 = Math.min(P[A + 2], P[B + 2], P[C + 2]), z1 = Math.max(P[A + 2], P[B + 2], P[C + 2]);
      for (const h of holes) if (h.x0 < x1 - 1e-4 && h.x1 > x0 + 1e-4 && h.z0 < z1 - 1e-4 && h.z1 > z0 + 1e-4) (over ??= []).push(h);
    }
    if (!over) { keep.push(A / 3, B / 3, C / 3); continue; }
    hit = true;
    let parts: Corner[][] = [[get(A / 3), get(B / 3), get(C / 3)]];
    for (const h of over) parts = parts.flatMap((q) => outside(q, h));
    for (const q of parts) {
      const base = b.n;
      for (const c of q) { b.pos.push(c[0], c[1], c[2]); b.nor.push(c[3], c[4], c[5]); b.uv.push(c[6], c[7]); b.col.push(c[8], c[9], c[10]); }
      for (let k = 1; k + 1 < q.length; k++) keep.push(base, base + k, base + k + 1);
    }
  }
  if (hit) b.idx = keep;
}

function half(q: Corner[], ax: number, at: number, s: number): Corner[] {
  const out: Corner[] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i], c = q[(i + 1) % q.length], da = (a[ax] - at) * s, dc = (c[ax] - at) * s;
    if (da >= 0) out.push(a);
    if ((da > 0 && dc < 0) || (da < 0 && dc > 0)) { const t = da / (da - dc); out.push(a.map((v, k) => v + (c[k] - v) * t)); }
  }
  return out;
}
export function outside(q: Corner[], h: Rect): Corner[][] {
  const out: Corner[][] = [];
  let rest = q;
  for (const [ax, at, s] of [[0, h.x0, 1], [0, h.x1, -1], [2, h.z0, 1], [2, h.z1, -1]]) {
    const o = half(rest, ax, at, -s);
    if (o.length > 2) out.push(o);
    rest = half(rest, ax, at, s);
    if (rest.length < 3) break;
  }
  return out;
}

 
interface Run { a: XZ; b: XZ; out: XZ; walled: boolean; head: boolean; door: boolean; y0: number; y1: number; low: number; flat: boolean; len: number }
const merged = new WeakMap<Well, Run[]>();
function runs(w: Well): Run[] {
  const had = merged.get(w);
  if (had) return had;
  const lines = new Map<string, { r: Rim; p: number; q: number }[]>();
  for (const r of w.rims) {
    const ax = r.out[0] ? 1 : 0, k = `${r.out[0]},${r.out[1]},${r.a[1 - ax].toFixed(3)},${+r.walled}${+r.head}${+r.door}`;
    const e = { r, p: Math.min(r.a[ax], r.b[ax]), q: Math.max(r.a[ax], r.b[ax]) }, l = lines.get(k);
    if (l) l.push(e); else lines.set(k, [e]);
  }
  const out: Run[] = [];
  for (const l of lines.values()) {
    l.sort((m, n) => m.p - n.p);
    for (let i = 0; i < l.length;) {
      const f = l[i], T = w.treads[f.r.of], ax = f.r.out[0] ? 1 : 0, at = f.r.a[1 - ax];
      let j = i;
      while (j + 1 < l.length) {
        const g = l[j + 1], U = w.treads[g.r.of], V0 = w.treads[l[j].r.of];
        if (g.p - l[j].q > 1e-3 || U.flat !== T.flat) break;
        if (T.flat ? Math.abs(U.y - T.y) > 1e-3 : Math.abs(g.r.of - l[j].r.of) !== 1 || U.up[0] !== V0.up[0] || U.up[1] !== V0.up[1]) break;
        j++;
      }
      const e = l[j], P = (c: number): XZ => (ax ? [at, c] : [c, at]);
      let a = P(f.p), b = P(e.q), y0 = f.r.y, y1 = e.r.y;
      const low = Math.min(y0, y1);
      if (!T.flat) {
        if ((w.drop > 0 ? T.up[ax] : -T.up[ax]) < 0) { [a, b] = [b, a]; [y0, y1] = [y1, y0]; }
        if (T.up[ax]) y1 += w.rise;
      }
      out.push({ a, b, out: f.r.out, walled: f.r.walled, head: f.r.head, door: f.r.door, y0, y1, low, flat: T.flat, len: e.q - f.p });
      i = j + 1;
    }
  }
  merged.set(w, out);
  return out;
}

const onWall = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const offWall = (w: Wall, p: XZ) => -(p[0] - w.a[0]) * w.dz + (p[1] - w.a[1]) * w.dx;

function beside(plan: Plan, w: Wall, sg: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const well of sunkIn(plan)) {
    if (well.room !== (sg > 0 ? w.left : w.right)) continue;
    for (const r of runs(well)) {
      if (!r.walled || r.door || Math.abs(offWall(w, r.a)) > 0.3 || Math.abs(offWall(w, r.b)) > 0.3) continue;
      const s = onWall(w, r.a), t = onWall(w, r.b), a = Math.max(-0.1, Math.min(s, t)), b = Math.min(w.len + 0.1, Math.max(s, t));
      if (b - a > 0.01) out.push([a, b, well.drop]);
    }
  }
  out.sort((m, n) => m[0] - n[0]);
  const all: [number, number, number][] = [];
  for (const q of out) { const l = all[all.length - 1]; if (l && q[0] - l[1] < 0.05) { l[1] = Math.max(l[1], q[1]); l[2] = Math.max(l[2], q[2]); } else all.push([...q]); }
  return all;
}

export function splitSpans(plan: Plan, w: Wall, spans: [number, number, number, number][]) {
  if (!depthOf(plan)) return spans;
  const cuts = [...beside(plan, w, 1), ...beside(plan, w, -1)].flatMap(([a, b]) => [a, b]);
  if (!cuts.length) return spans;
  return spans.flatMap(([a, b, y0, y1]) => {
    if (y0 > 0.01) return [[a, b, y0, y1] as [number, number, number, number]];
    const at = [a, ...cuts.filter((c) => c > a + 0.03 && c < b - 0.03).sort((m, n) => m - n), b], out: [number, number, number, number][] = [];
    for (let i = 0; i + 1 < at.length; i++) if (at[i + 1] - at[i] > 1e-3) out.push([at[i], at[i + 1], y0, y1]);
    return out;
  });
}
export function footOf(plan: Plan, w: Wall, sg: number, a: number, b: number) {
  if (!depthOf(plan)) return 0;
  const m = (a + b) / 2;
  return beside(plan, w, sg).find((q) => m > q[0] && m < q[1])?.[2] ?? 0;
}

export function raisedCuts(plan: Plan, w: Wall, cuts: Cut[]): Cut[] {
  const up = wellsOf(plan).filter((q) => q.drop < 0 && q.exit.door.wall === w);
  return up.length ? cuts.map((c) => { const q = up.find((k) => k.cut === c); return q ? { ...c, y1: q.head } : c; }) : cuts;
}

export const overWell = (plan: Plan, p: XZ, pad = 0.3) => !!wellAt(plan, p[0], p[1], pad);

 
function face(M: Mesher, m: Mat, col: number, a: XZ, b: XZ, n: XZ, lo0: number, lo1: number, hi0: number, hi1: number, k0 = 1, k1 = k0) {
  if (hi0 - lo0 < 1e-3 && hi1 - lo1 < 1e-3) return;
  let dx = b[0] - a[0], dz = b[1] - a[1];
  if (-dz * n[0] + dx * n[1] < 0) { [a, b] = [b, a]; [lo0, lo1] = [lo1, lo0]; [hi0, hi1] = [hi1, hi0]; dx = -dx; dz = -dz; }
  const len = Math.hypot(dx, dz);
  if (len < 1e-3) return;
  const B = M.buf(m), c = rgb(col), u0 = (a[0] * dx + a[1] * dz) / len;
  const i = M.vert(B, a[0], lo0, a[1], n[0], 0, n[1], u0, lo0, c, k0);
  M.vert(B, b[0], lo1, b[1], n[0], 0, n[1], u0 + len, lo1, c, k0);
  M.vert(B, b[0], hi1, b[1], n[0], 0, n[1], u0 + len, hi1, c, k1);
  M.vert(B, a[0], hi0, a[1], n[0], 0, n[1], u0, hi0, c, k1);
  B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
function lid(M: Mesher, m: Mat, col: number, r: Rect, y: number, k = 1) {
  const B = M.buf(m), c = rgb(col), i = B.n;
  for (const [x, z] of [[r.x0, r.z1], [r.x1, r.z1], [r.x1, r.z0], [r.x0, r.z0]]) M.vert(B, x, y, z, 0, 1, 0, x, -z, c, k);
  B.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
const off = (p: XZ, n: XZ, d: number): XZ => [p[0] + n[0] * d, p[1] + n[1] * d];
const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dir = (a: XZ, b: XZ): XZ => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const v3 = (p: XZ, y: number): V => [p[0], y, p[1]];
function bar(M: Mesher, m: Mat, col: number, a: XZ, b: XZ, y: number, h: number, t: number, skip = '') {
  const w = Math.abs(b[0] - a[0]), d = Math.abs(b[1] - a[1]);
  M.box(m, col, (a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, w > d ? w : t, h, w > d ? t : d, skip);
}

interface Style { step: Mat; sc: number; riser: Mat; rc: number; nose: number; side: Mat; wc: number; rail: Mat; railc: number; post: Mat; postc: number; glass: boolean; skirt: number }
function styleOf(plan: Plan, w: Well, f: Finish): Style {
  const r = plan.rooms[w.room], K = KINDS[r.kind], name = `${f.floor} ${r.src.floorMaterial ?? ''} ${f.look.floor ?? ''}`.toLowerCase();
  const works = /storage|workshop|mechanical|garage|warehouse|barn/.test(`${r.kind} ${plan.host}`);
  const old = !!f.look.classic || plan.family === 'historic' || (!works && K.warm >= 0.6 && /wood|plank|oak|parquet/.test(name));
  const wood = /wood|plank|oak|parquet|maple/.test(name), soft = /carpet/.test(name);
  const wall: Mat = f.wall, wc = f.wc;
  if (works) return { step: 'concrete', sc: 0xa4a29c, riser: 'concrete', rc: 0x8e8c86, nose: 0xc8a028, side: 'concrete', wc: 0xa09e98, rail: 'metal', railc: 0xb89a30, post: 'metal', postc: 0x6a6c70, glass: false, skirt: 0x5a5a58 };
  if (old || wood) return { step: 'wood', sc: 0x8a6040, riser: 'paint', rc: 0xe6e0d4, nose: 0x6e4a30, side: wall, wc, rail: 'wood', railc: 0x6a4630, post: old ? 'paint' : 'metal', postc: old ? 0xe8e2d6 : 0x3a3a3c, glass: false, skirt: f.trim };
  const hard = !soft && f.floor !== 'floor_carpet';
  return { step: hard ? f.floor : 'stone', sc: hard ? f.fc : 0xc8c2b6, riser: hard ? f.floor : 'stone', rc: hard ? shade(f.fc, 0.82) : 0xa8a296, nose: 0x5e5c58, side: wall, wc, rail: 'metal', railc: 0xb4b6b8, post: 'metal', postc: 0x8e9094, glass: !hard || /lobby|lounge|library/.test(r.kind), skirt: f.trim };
}

function nosing(t: Tread, up: XZ): [XZ, XZ] {
  const r = t.r;
  if (up[0]) { const x = up[0] > 0 ? r.x0 : r.x1; return [[x, r.z0], [x, r.z1]]; }
  const z = up[1] > 0 ? r.z0 : r.z1;
  return [[r.x0, z], [r.x1, z]];
}

export interface Dressing { M: Mesher; fin: Finish[]; fixtures: Fixture[]; lamp: (x: number, y: number, z: number, room: number) => void; trim?: Trim; low: boolean;   under?: (room: number) => { mat: Mat; col: number } | undefined }

export function drawWells(plan: Plan, D: Dressing) {
  const wells = wellsOf(plan);
  for (const { exit, cut, up } of bevelsOf(plan)) {
    const w = exit.door.wall, sg = w.left >= 0 ? 1 : -1, cw = cut.t1 - cut.t0;
    D.M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    D.M.box('stone', 0x8c8880, (cut.t0 + cut.t1) / 2, 0, -sg * 0.1, cw, up, 0.4, 'b');
    D.M.quad('stone', 0x8c8880, [sg > 0 ? cut.t1 : cut.t0, 0.002, sg * 0.4], [-sg * cw, 0, 0], [0, up - 0.002, -sg * 0.3]);
    D.M.place();
  }
  if (!wells.length) return;
  openFloor(plan, D.M);
  D.M.place();
  for (const list of D.trim?.placed.values() ?? []) for (let i = list.length - 1; i >= 0; i--) {
    const it = list[i];
    if (it.y < 0.5 && it.y > -0.05 && wellAt(plan, it.x, it.z, 0.02)) list.splice(i, 1);
  }
  for (const w of wells) { const own = ownOf(w)?.draw; if (own) own(D, () => drawWell(plan, w, D)); else drawWell(plan, w, D); }
}

function drawWell(plan: Plan, w: Well, D: Dressing) {
  const { M, low } = D, f = D.fin[w.room], S = styleOf(plan, w, f), r = plan.rooms[w.room];
  const under = D.under?.(w.room) ?? (f.wainscot && S.side === f.wall ? { mat: ((f.wainscot >> 16) - (f.wainscot & 255) > 40 ? 'wood' : 'paint') as Mat, col: f.wainscot } : undefined), side = under?.mat ?? S.side, wc = under?.col ?? S.wc;
  const door = w.exit.door, inn = door.n, across: XZ = [-inn[1], inn[0]];

  const riser = (a: XZ, b: XZ, up: XZ, y0: number, y1: number) => {
    const n: XZ = [-up[0], -up[1]];
    face(M, S.riser, S.rc, a, b, n, y0, y0, y1, y1, 0.7, 0.95);
    const p = off(a, up, 0.015), q = off(b, up, 0.015);
    bar(M, S.step, S.sc, p, q, y1 - 0.035, 0.037, 0.07);
    bar(M, 'paint', S.nose, off(off(a, up, 0.06), dir(a, b), 0.06), off(off(b, up, 0.06), dir(a, b), -0.06), y1, 0.004, 0.035, 'b');
  };
  const raised = w.drop < 0, guard = guarded(w), back = (u: XZ): XZ => [-u[0], -u[1]];
  w.treads.forEach((t, i) => {
    lid(M, S.step, S.sc, t.r, t.y, 0.96);
    const prev = w.treads[i - 1];
    if (prev && t.y > prev.y + 1e-3) riser(...nosing(t, t.up), t.up, prev.y, t.y);
    else if (prev && t.y < prev.y - 1e-3) riser(...nosing(t, t.up), back(t.up), t.y, prev.y);
  });
  const last = w.treads[w.treads.length - 1];
  for (const e of runs(w)) if (e.head) { if (raised) riser(e.a, e.b, back(last.up), 0, last.y); else riser(e.a, e.b, last.up, last.y, 0); }

  const pad = w.treads[0].r, deep = inn[0] ? rw(pad) : rd(pad), mw = Math.min(door.w - 0.1, 2.2) / 2, md = Math.min(1.1, deep - 0.35);
  const m0 = off(off(door.at, inn, 0.12), across, -mw), m1 = off(off(door.at, inn, 0.12 + md), across, mw);
  const mat = { x0: Math.max(pad.x0 + 0.1, Math.min(m0[0], m1[0])), x1: Math.min(pad.x1 - 0.1, Math.max(m0[0], m1[0])), z0: Math.max(pad.z0 + 0.1, Math.min(m0[1], m1[1])), z1: Math.min(pad.z1 - 0.1, Math.max(m0[1], m1[1])) };
  if (rw(mat) > 0.4 && rd(mat) > 0.4) { const [x, z] = rCenter(mat); M.box('fabric', 0x3e3c3a, x, -w.drop, z, rw(mat), 0.012, rd(mat), 'b'); }

  let lit = false;
  const posts = new Set<string>();
  const post = (p: XZ, y: number, h: number, t: number) => {
    const k = `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    if (posts.has(k)) return;
    posts.add(k);
    M.box(S.post, S.postc, p[0], y, p[1], t, h, t, 'b');
  };

  const rail = (e: Run, A: XZ, B: XZ, n: XZ, along: XZ, goes: (p: XZ, k: number) => boolean) => {
    const a = off(off(A, along, 0.05), n, 0.08), b = off(off(B, along, -0.05), n, 0.08);
    M.rod(S.rail, S.railc, v3(a, e.y0 + RAIL), v3(b, e.y1 + RAIL), 0.045);
    for (const [p, y, k] of [[a, e.y0 + RAIL, -0.25], [b, e.y1 + RAIL, 0.25]] as [XZ, number, number][]) {
      const q = goes(p, k * 1.4) ? off(p, along, k) : p;
      if (q !== p) M.rod(S.rail, S.railc, v3(p, y), v3(q, y), 0.045);
      M.rod(S.rail, S.railc, v3(q, y), v3(off(q, n, -0.08), y), 0.045);
    }
    const k = Math.max(2, Math.round(e.len / 1.2) + 1);
    for (let i = 0; i < k; i++) {
      const t = 0.1 + (0.8 * i) / (k - 1), p = mix(A, B, t), y = e.y0 + (e.y1 - e.y0) * t + RAIL - 0.04;
      M.rod('metal', 0x8a8a8a, v3(p, y), v3(off(p, n, 0.08), y), 0.02);
    }
  };
  const all = runs(w), meets = (p: XZ, q: XZ) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01;

  for (const e of all) {
    if (e.head || e.door) continue;
    const n: XZ = [-e.out[0], -e.out[1]], along: XZ = [(e.b[0] - e.a[0]) / e.len, (e.b[1] - e.a[1]) / e.len];
    if (e.walled) {
      const wall = r.walls.find((q) => Math.abs(offWall(q, mix(e.a, e.b, 0.5))) < 0.2 && onWall(q, mix(e.a, e.b, 0.5)) > -0.1 && onWall(q, mix(e.a, e.b, 0.5)) < q.len + 0.1 && Math.abs(q.dx * along[0] + q.dz * along[1]) > 0.9);
      const zf = wall && wall.left >= 0 && wall.right >= 0 ? Math.max(0, HALF - offWall(wall, e.a) * (-wall.dz * n[0] + wall.dx * n[1])) : 0;
      const A = off(e.a, n, zf), B = off(e.b, n, zf);
      if (zf > 0.005 && !raised) for (const [p, q, k] of [[e.a, A, -1], [e.b, B, 1]] as [XZ, XZ, number][]) {
        if (all.some((o) => o !== e && !o.walled && !o.head && (meets(o.a, p) || meets(o.b, p)))) face(M, side, wc, p, q, [along[0] * k, along[1] * k], e.low - 0.02, e.low - 0.02, 0, 0, 0.8, 1);
      }
      const skirt: Mat = woody(S.skirt) ? 'wood' : 'paint';
      if (e.flat) face(M, skirt, S.skirt, off(A, n, 0.012), off(B, n, 0.012), n, e.low, e.low, e.low + 0.11, e.low + 0.11);
      else for (const q of w.rims) {
        if (q.out[0] !== e.out[0] || q.out[1] !== e.out[1] || w.treads[q.of].flat) continue;
        const m = mix(q.a, q.b, 0.5), t = ((m[0] - e.a[0]) * along[0] + (m[1] - e.a[1]) * along[1]);
        if (t < 0 || t > e.len || Math.abs((m[0] - e.a[0]) * n[0] + (m[1] - e.a[1]) * n[1]) > 0.01) continue;
        face(M, skirt, S.skirt, off(q.a, n, zf + 0.012), off(q.b, n, zf + 0.012), n, q.y, q.y, q.y + 0.11, q.y + 0.11);
      }
      if (guard && !e.flat && e.len > 0.7) rail(e, A, B, n, along, (p, k) => { const q = off(p, along, k); return plan.roomAt(...off(q, n, 0.2)) === w.room && plan.roomAt(...off(q, n, -0.3 - zf)) !== w.room; });
      const p = mix(A, B, 0.5), y = -w.drop + 2.0, t = wall ? onWall(wall, p) : 0;
      if (w.drop > 0.8 && e.flat && !lit && e.low < -w.drop + 1e-3 && e.len > 0.9 && Math.abs(e.out[0] * inn[0] + e.out[1] * inn[1]) < 0.5
        && !wall?.cuts.some((c) => c.t0 < t + 0.3 && c.t1 > t - 0.3 && c.y0 < y + 0.3 && c.y1 > y - 0.3)
        && !plan.items.some((it) => it.room === w.room && it.y < y + 0.3 && it.y + it.h > y - 0.3 && Math.hypot(it.x - p[0], it.z - p[1]) < Math.max(it.w, it.d) / 2 + 0.3)) {
        lit = true;
        bar(M, 'metal', 0x4a4a4c, off(off(p, along, -0.07), n, 0.015), off(off(p, along, 0.07), n, 0.015), y - 0.14, 0.28, 0.03);
        const c = off(p, n, 0.1);
        M.cyl('glow', 0xffe2b8, c[0], y - 0.1, c[1], 0.07, 0.2, 0.07, 12);
        M.cyl('metal', 0x4a4a4c, c[0], y + 0.1, c[1], 0.075, 0.02, 0.075, 12);
        M.cyl('metal', 0x4a4a4c, c[0], y - 0.12, c[1], 0.075, 0.02, 0.075, 12);
      }
      continue;
    }
    if (raised || !guard) {
      for (const q of w.rims) {
        if (q.walled || q.head || q.out[0] !== e.out[0] || q.out[1] !== e.out[1]) continue;
        const m = mix(q.a, q.b, 0.5), t = (m[0] - e.a[0]) * along[0] + (m[1] - e.a[1]) * along[1];
        if (t < 0 || t > e.len || Math.abs((m[0] - e.a[0]) * n[0] + (m[1] - e.a[1]) * n[1]) > 0.01) continue;
        if (raised) face(M, S.riser, S.rc, q.a, q.b, e.out, 0, 0, q.y, q.y, 0.7, 0.95);
        else face(M, S.riser, S.rc, q.a, q.b, n, q.y, q.y, 0, 0, 0.7, 0.95);
      }
      if (!guard || e.len < 0.25) continue;
      const A = off(e.a, n, 0.06), B = off(e.b, n, 0.06), k = Math.max(1, Math.ceil(e.len / 1.4));
      M.rod(S.rail, S.railc, v3(A, e.y0 + GUARD), v3(B, e.y1 + GUARD), 0.055);
      M.rod(S.post, S.postc, v3(A, e.y0 + 0.14), v3(B, e.y1 + 0.14), 0.03);
      for (let i = 0; i <= k; i++) { const y = e.y0 + ((e.y1 - e.y0) * i) / k; post(mix(A, B, i / k), Math.max(0, y - w.rise), GUARD + Math.min(w.rise, y), 0.05); }
      if (S.glass) for (const s of [n, e.out]) face(M, 'glass', 0xffffff, A, B, s, e.y0 + 0.14, e.y1 + 0.14, e.y0 + GUARD - 0.06, e.y1 + GUARD - 0.06);
      else {
        const m = Math.max(1, Math.round(e.len / (low ? 0.3 : 0.14)));
        for (let i = 1; i < m; i++) { const p = mix(A, B, i / m); M.box(S.post, S.postc, p[0], e.y0 + ((e.y1 - e.y0) * i) / m + 0.14, p[1], 0.022, GUARD - 0.14, 0.022, 'tb'); }
      }
      continue;
    }
    face(M, side, wc, e.a, e.b, n, e.low, e.low, Math.min(0, e.low + 0.5), Math.min(0, e.low + 0.5), 0.7, 0.95);
    face(M, side, wc, e.a, e.b, n, Math.min(0, e.low + 0.5), Math.min(0, e.low + 0.5), 0, 0, 0.95, 1);
    if (!e.flat && e.y0 + RAIL < -0.8) {
      const t = Math.min(1, (-0.12 - RAIL - e.y0) / (e.y1 - e.y0));
      if (e.len * t > 0.6) rail({ ...e, len: e.len * t, y1: e.y0 + (e.y1 - e.y0) * t }, e.a, mix(e.a, e.b, t), n, along, () => false);
    }
    const A = off(e.a, e.out, 0.05), B = off(e.b, e.out, 0.05);
    bar(M, S.step === 'wood' ? 'wood' : 'stone', S.step === 'wood' ? S.sc : 0xbdb7ac, A, B, -0.04, 0.08, 0.13);
    if (e.len < 0.25) continue;
    M.rod(S.rail, S.railc, v3(A, GUARD), v3(B, GUARD), 0.055);
    const k = Math.max(1, Math.ceil(e.len / 1.4));
    for (let i = 0; i <= k; i++) post(mix(A, B, i / k), 0.04, GUARD - 0.04, 0.05);
    if (S.glass) {
      face(M, 'glass', 0xffffff, A, B, n, 0.12, 0.12, GUARD - 0.06, GUARD - 0.06);
      face(M, 'glass', 0xffffff, A, B, e.out, 0.12, 0.12, GUARD - 0.06, GUARD - 0.06);
      M.rod(S.post, S.postc, v3(A, 0.12), v3(B, 0.12), 0.03);
    } else {
      M.rod(S.post, S.postc, v3(A, 0.14), v3(B, 0.14), 0.035);
      const m = Math.max(1, Math.round(e.len / (low ? 0.3 : 0.14)));
      for (let i = 1; i < m; i++) { const p = mix(A, B, i / m); M.box(S.post, S.postc, p[0], 0.14, p[1], 0.022, GUARD - 0.14, 0.022, 'tb'); }
    }
  }
  if (w.drop < 0.8) return;
  const [x, z] = rCenter(pad);
  D.fixtures.push({ x, z, room: w.room, step: 3 });
  D.lamp(x, clamp(-w.drop + 2.6, 1.2, 2.4), z, w.room);
}

export function lowerExit(M: Mesher, c: Cut, drop: number, tall: number, z0: number, z1: number, sg: number, mat: Mat, col: number) {
  const w = c.t1 - c.t0, zf = sg > 0 ? z1 : z0;
  const hi = c.y1 + drop;
  if (hi > tall) M.quad(mat, col, [sg > 0 ? c.t0 : c.t1, tall, zf], [sg * w, 0, 0], [0, hi - tall, 0]);
  M.quad(mat, col, [c.t0, tall, z0], [w, 0, 0], [0, 0, z1 - z0], undefined, 0.8);
  M.quad(mat, col, [c.t0, 0, z1], [0, 0, z0 - z1], [0, tall, 0], undefined, 0.85);
  M.quad(mat, col, [c.t1, 0, z0], [0, 0, z1 - z0], [0, tall, 0], undefined, 0.85);
  M.box('metal', 0x8a8a88, (c.t0 + c.t1) / 2, -0.05, (z0 + z1) / 2, w, 0.062, z1 - z0, 'b');
}

export function lineWall(F: Face, f: Finish, a: number, b: number, y1: number, foot: number, band?: Band) {
  if (band && !band.pad) {
    const k = band.tile / band.top, x0 = F.sg > 0 ? a : -b, low = -foot - 0.02, mid = Math.min(0, -foot + 0.6);
    F.flat(band.mat, band.colour, a, b, low, mid, 0, 0.75, 1, [x0, low * k, x0 + b - a, mid * k]);
    F.flat(band.mat, band.colour, a, b, mid, 0, 0, 1, 1, [x0, mid * k, x0 + b - a, 0]);
    return;
  }
  const mat: Mat = band ? 'wall_paint' : f.wall, col = band?.above ?? f.wc;
  if (f.wainscot && !band && y1 > 1) {
    const wm: Mat = (f.wainscot >> 16) - (f.wainscot & 255) > 40 ? 'wood' : 'paint';
    F.flat(mat, col, a, b, 0.9, Math.min(y1, 0.95), 0);
    F.flat(wm, f.wainscot, a, b, -foot - 0.02, Math.min(0, -foot + 0.8), 0.004, 0.75, 0.95);
    F.flat(wm, f.wainscot, a, b, Math.min(0, -foot + 0.8), 0.95, 0.004, 0.95, 1);
    F.bar(wm, shade(f.wainscot, 1.1), a, b, 0.95, 0.04, 0.03);
    return;
  }
  F.flat(mat, col, a, b, -foot - 0.02, Math.min(0, -foot + 0.7), 0, 0.75, 1);
  F.flat(mat, col, a, b, Math.min(0, -foot + 0.7), 0, 0);
  if (f.look.rail !== undefined && y1 > 1.1) F.run(woody(f.look.rail) ? 'wood' : 'paint', f.look.rail, a, b, 0.95, 0.08, 0.03);
}
