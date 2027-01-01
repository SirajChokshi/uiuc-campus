

import type { BalconySpec, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { hardGrounds, quadsOutline } from '../../../core/hard-ground.ts';
import { at, pt2, SURF, type MeshBuf, type Surf } from '../mesh.ts';
import { compass, type Door, type Model, type Wall } from '../model.ts';
import type { Balcony } from '../place.ts';
import type { Edge } from '../poly.ts';

type Span = [number, number];
interface Flight { foot: number; dir: 1 | -1; run: number; tail: number; head: number; o0: number; o1: number; inline?: boolean; levels: number[]; ground: number }

const HEAD = 1.2;
const PAD = 0.3;
const APRON = 1.3, LIP = 0.25;
const CONCRETE: Surf = { s: SURF.concrete, c: 0xa8a49b };

const ordered = (a: number, b: number): Span => (a < b ? [a, b] : [b, a]);
const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);


const found = new WeakMap<Model, BalconySpec[]>();
const facing = (m: Model, p: { side?: string; yaw?: number }): XZ => (typeof p.side === 'string' && compass(p.side)) || (Number.isFinite(p.yaw) ? yawForward(p.yaw!) : m.front ?? [0, 1]);
const same = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1] > 0.8;

export function walkUps(m: Model): BalconySpec[] {
  let out = found.get(m);
  if (out) return out;
  if (!m.doors) return [];
  found.set(m, (out = []));
  const { balconies, columns } = m.b;
  if (!Array.isArray(balconies) || !Array.isArray(columns) || m.b.kind !== 'residential' || balconies.some((p) => p?.kind === 'gallery' || p?.kind === 'stair')) return out;
  for (const p of balconies) {
    if (!p || (p.kind && p.kind !== 'balcony') || p.curved || !((p.width ?? 0) >= 12) || !Array.isArray(p.storeys) || p.storeys[0] !== 2 || p.storeys[1] !== 2 || p.side === 'all') continue;
    const d = facing(m, p);
    if (!columns.some((c) => c?.kind === 'porch_posts' && (c.count ?? 0) >= 4 && same(d, facing(m, c)))) continue;
    const doors = (m.doors ?? []).filter((o) => o.kind !== 'garage' && o.w <= 1.6 && same(d, [o.wall.e.nx, o.wall.e.nz]));
    if (doors.length < 3) continue;
    out.push({ ...p, kind: 'gallery' }, { kind: 'stair', side: p.side, yaw: p.yaw, part: p.part, along: 0 });
  }
  return out;
}

export const isWalkUp = (m: Model, src: BalconySpec) => walkUps(m).some((p) => p.kind === 'gallery' && p.side === src.side && p.yaw === src.yaw && p.width === src.width);


export const SHUT = 30;

export function shapes(doors: Door[], run: number): { run: number; head: number; cost: number }[] {
  const out = [{ run, head: HEAD, cost: 0 }];
  if (!doors.length) return out;
  for (const head of [2, 2.6, 3.2, 3.8]) out.push({ run, head, cost: (head - HEAD) * 0.8 });
  if (run > 3) out.push({ run: Math.max(2.8, run * 0.85), head: HEAD, cost: 5 });
  return out;
}

export function stairCost(doors: Door[], foot: number, dir: number, run: number, head: number, tail: number) {
  let cost = 0;
  const [a, b] = ordered(foot, foot + dir * run), [p, q] = ordered(foot - dir * Math.max(tail, 0.6), foot + dir * (run + head));
  const legs = [foot + dir * (run + head - 0.07), ...(tail ? [foot - dir * (tail - 0.07)] : [])];
  for (const o of doors) {
    const x = o.s - o.w / 2 - PAD, y = o.s + o.w / 2 + PAD, hit = over(a, b, x, y);
    if (hit > 0) cost += SHUT + hit * 4;
    else if (over(p, q, x, y) > 0) cost += 0.5;
    if (legs.some((s) => Math.abs(s - o.s) < o.w / 2 + 0.15)) cost += 8;
  }
  return cost;
}

export function sharePosts(spots: number[], stairs: Flight[], doors: Door[], r: number): number[] {
  if (spots.length < 2) return spots;
  const out = [...spots], fixed = new Set<number>();
  const clear = (s: number) => !doors.some((o) => Math.abs(o.s - s) < o.w / 2 + r + 0.15);
  const pin = (s: number, reach: number) => {
    if (!clear(s) || s - spots[0] < 1.2 || spots[spots.length - 1] - s < 1.2) return;
    let i = -1;
    for (let k = 1; k < out.length - 1; k++) if (!fixed.has(k) && Math.abs(out[k] - s) < reach && (i < 0 || Math.abs(out[k] - s) < Math.abs(out[i] - s))) i = k;
    if (i < 0) return;
    if (out.some((o, k) => k !== i && fixed.has(k) && Math.abs(o - s) < 1.2)) return;
    out[i] = s; fixed.add(i);
  };
  for (const t of stairs) {
    if (t.inline) continue;
    const edge = Math.max(0.07, r + 0.07 - 0.1);
    pin(t.foot + t.dir * (t.run + t.head - edge), 2.6);
    if (t.tail) pin(t.foot - t.dir * (t.tail - edge), 2.6);
  }
  if (!fixed.size) return spots;
  const order = out.map((s, i) => ({ s, f: fixed.has(i) || i === 0 || i === out.length - 1 })).sort((a, b) => a.s - b.s);
  for (let i = 0, j = 1; j < order.length; j++) {
    if (!order[j].f) continue;
    const moved = order.slice(i, j + 1).some((o, k) => Math.abs(o.s - spots[i + k]) > 0.01);
    if (moved) for (let k = i + 1; k < j; k++) {
      const s = order[i].s + ((order[j].s - order[i].s) * (k - i)) / (j - i), o = doors.find((o) => Math.abs(o.s - s) < o.w / 2 + r + 0.15);
      order[k].s = o ? o.s + (o.w / 2 + r + 0.2) * (s < o.s ? -1 : 1) : s;
    }
    i = j;
  }
  return order.map((o) => o.s).sort((a, b) => a - b);
}


export function doorsForWindows(d: { s0: number; s1: number }, n: number, bw: number, a: number, cells: Span[], wide: boolean): number[] {
  const inside: number[] = [];
  for (let i = 0; i < n; i++) { const s = a + (i + 0.5) * bw; if (s > d.s0 + 0.8 && s < d.s1 - 0.8) inside.push(s); }
  if (inside.length < 3 || bw < 1.3) return [];
  const count = wide ? 1 : Math.max(1, Math.min(Math.floor(inside.length / 3), Math.round((d.s1 - d.s0) / 7))), out: number[] = [];
  for (let k = 0; k < count; k++) {
    const want = d.s0 + ((d.s1 - d.s0) * (k + 0.5)) / count, s = inside.reduce((p, q) => (Math.abs(q - want) < Math.abs(p - want) ? q : p));
    if (out.includes(s)) continue;
    out.push(s); cells.push([s - bw / 2, s + bw / 2]);
  }
  return out;
}

export function emptyCells(w: Wall, cells: { s0: number; s1: number; y0: number; y1: number; coat: Surf }[]) {
  for (const c of cells) w.fit!.cuts.push({ ...c, blank: true });
}


interface Paving { e: Edge; s0: number; s1: number; o0: number; o1: number;   ys: number[]; lo: number; owner: string; quads: number[] }
const paved = new WeakMap<object, Paving>();
const STEP = 2.5;

export function pave(m: Model, key: object, e: Edge, s0: number, s1: number, depth: number, stairs: Flight[], ground: (x: number, z: number) => number) {
  const strips: { key: object; s0: number; s1: number; o0: number; o1: number; lift: number }[] = [{ key, s0, s1, o0: 0, o1: depth + LIP, lift: 0.05 }];
  for (const t of stairs) {
    const [a, b] = ordered(t.foot - t.dir * Math.max(APRON, t.tail + 0.3), t.foot + t.dir * (t.run + t.head + 0.2));
    strips.push(t.inline ? { key: t, s0: a, s1: b, o0: 0, o1: depth + LIP, lift: 0.04 } : { key: t, s0: a, s1: b, o0: depth, o1: t.o1 + LIP, lift: 0.04 });
  }
  const quads = strips.flatMap((p) => [...pt2(e, p.s0, p.o0), ...pt2(e, p.s1, p.o0), ...pt2(e, p.s1, p.o1), ...pt2(e, p.s0, p.o1)]);
  const [x, z] = pt2(e, s0), owner = `gallery:${m.id}:${x.toFixed(1)},${z.toFixed(1)}`;
  for (const p of strips) {
    const n = Math.max(1, Math.ceil((p.s1 - p.s0) / STEP)), ys: number[] = [];
    for (let i = 0; i <= n; i++) {
      const s = p.s0 + ((p.s1 - p.s0) * i) / n, g0 = ground(...pt2(e, s, Math.max(p.o0, 0.3))), g1 = ground(...pt2(e, s, p.o1));
      ys.push(Math.max(g0, g1 - 0.1) + p.lift, g1 + p.lift);
    }
    paved.set(p.key, { e, s0: p.s0, s1: p.s1, o0: p.o0, o1: p.o1, ys, lo: Math.min(...ys) - 0.6, owner, quads });
  }
}

export function drawPaving(buf: MeshBuf, b: Balcony, lod: number) {
  const P = b.access && paved.get(b.access);
  if (!P || lod > 1) return;
  if (lod === 0 && hardGrounds.claim(P.owner)) hardGrounds.add(quadsOutline(P.quads));
  const { e, s0, s1, o0, o1, ys, lo } = P, n = ys.length / 2 - 1, S = (i: number) => s0 + ((s1 - s0) * i) / n;
  const I = (i: number) => at(e, S(i), ys[i * 2], o0), O = (i: number) => at(e, S(i), ys[i * 2 + 1], o1);
  buf.paint(CONCRETE);
  for (let i = 0; i < n; i++) {
    buf.faceTo([I(i), I(i + 1), O(i + 1), O(i)], 0, 1, 0);
    buf.faceTo([at(e, S(i), lo, o1), at(e, S(i + 1), lo, o1), O(i + 1), O(i)], e.nx, 0, e.nz);
  }
  for (const [i, k] of [[0, -1], [n, 1]]) buf.faceTo([at(e, S(i), lo, o0), at(e, S(i), lo, o1), O(i), I(i)], e.tx * k, 0, e.tz * k);
}
