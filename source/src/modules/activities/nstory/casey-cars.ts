import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';

export interface Hull { x: number; z: number; fx: number; fz: number; hw: number; hl: number; v: Vehicle }
export interface Ground { blocked?(p: XZ, m?: number): boolean; clearLine?(a: XZ, b: XZ): boolean }

const BODY = 0.3, ROOM = 0.35, CORNER = 0.6;

export function hulls(ctx: Ctx, at: XZ, r = 20, y?: number): Hull[] {
  const V = ctx.services.vehicles, out: Hull[] = [];
  if (!V) return out;
  const list = V.near?.(at[0], at[1], r) ?? V.all ?? [];
  for (const v of list) {
    const p = v.position;
    if (!p || Math.abs(v.speed ?? 0) > 2.2 || v.kind === 'bike' || v.kind === 'scooter') continue;
    if (y !== undefined && Math.abs((p.y ?? y) - y) > 2.5) continue;
    if (Math.hypot(p.x - at[0], p.z - at[1]) > r) continue;
    const yaw = v.yaw ?? 0;
    out.push({ x: p.x, z: p.z, fx: -Math.sin(yaw), fz: -Math.cos(yaw), hw: (v.size?.x || 1.9) / 2, hl: (v.size?.z || 4.5) / 2, v });
  }
  return out;
}

const local = (h: Hull, p: XZ): XZ => { const dx = p[0] - h.x, dz = p[1] - h.z; return [dx * h.fx + dz * h.fz, dz * h.fx - dx * h.fz]; };
const world = (h: Hull, f: number, s: number): XZ => [h.x + h.fx * f - h.fz * s, h.z + h.fz * f + h.fx * s];

export const holds = (h: Hull, p: XZ, m = BODY) => { const [f, s] = local(h, p); return Math.abs(f) < h.hl + m && Math.abs(s) < h.hw + m; };
export const inCar = (l: readonly Hull[], p: XZ, m = BODY) => l.find((h) => holds(h, p, m));

function enters(h: Hull, a: XZ, b: XZ, m: number) {
  const [f0, s0] = local(h, a), [f1, s1] = local(h, b);
  let t0 = 0, t1 = 1;
  for (const [o, d, e] of [[f0, f1 - f0, h.hl + m], [s0, s1 - s0, h.hw + m]]) {
    if (Math.abs(d) < 1e-6) { if (Math.abs(o) >= e) return -1; continue; }
    const u = (-e - o) / d, w = (e - o) / d;
    t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
    if (t0 >= t1) return -1;
  }
  return t0;
}
export const crosses = (l: readonly Hull[], a: XZ, b: XZ, m = BODY) => l.some((h) => enters(h, a, b, m) >= 0);

export function clearOf(l: readonly Hull[], p: XZ, g?: Ground, m = ROOM): XZ {
  const h = inCar(l, p, m);
  if (!h) return p;
  const [f, s] = local(h, p), k = m + 0.15, side = s < 0 ? -1 : 1, end = f < 0 ? -1 : 1;
  const tries: XZ[] = [world(h, f, side * (h.hw + k)), world(h, f, -side * (h.hw + k)), world(h, end * (h.hl + k), s), world(h, -end * (h.hl + k), s)];
  tries.sort((a, b) => dist(a, p) - dist(b, p));
  for (const q of tries) if (!inCar(l, q, m) && !g?.blocked?.(q, 0.25)) return q;
  for (const r of [2, 3, 4, 5, 7]) for (let i = 0; i < 16; i++) {
    const q: XZ = [p[0] + Math.cos(i * 0.39) * r, p[1] + Math.sin(i * 0.39) * r];
    if (!inCar(l, q, m) && !g?.blocked?.(q, 0.25)) return q;
  }
  return tries[0];
}

export function besideCar(l: readonly Hull[], v: Vehicle, p: XZ, g?: Ground): XZ {
  const h = l.find((q) => q.v === v);
  if (!h) return clearOf(l, p, g);
  const [f, s] = local(h, p), side = s < 0 ? -1 : 1, along = Math.max(-h.hl * 0.5, Math.min(h.hl * 0.5, f));
  for (const k of [side, -side]) for (const gap of [0.8, 1.2]) {
    const q = world(h, along, k * (h.hw + gap));
    if (!inCar(l, q, ROOM) && !g?.blocked?.(q, 0.25)) return q;
  }
  return clearOf(l, world(h, along, side * (h.hw + 0.8)), g);
}

export function roundCars(l: readonly Hull[], a: XZ, b: XZ, g?: Ground): XZ[] {
  const to = clearOf(l, b, g), from = clearOf(l, a, g, BODY);
  if (!crosses(l, from, to)) return from === a ? [to] : [from, to];
  const len = dist(from, to);
  const near = l.filter((h) => dist([h.x, h.z], from) + dist([h.x, h.z], to) < len + 14)
    .sort((u, w) => dist([u.x, u.z], from) - dist([w.x, w.z], from)).slice(0, 10);
  const nodes: XZ[] = [from, to];
  for (const h of near) for (const f of [1, -1]) for (const s of [1, -1]) {
    const q = world(h, f * (h.hl + CORNER), s * (h.hw + CORNER));
    if (!inCar(l, q, BODY + 0.05) && !g?.blocked?.(q, 0.25)) nodes.push(q);
  }
  const n = nodes.length, cost = new Array<number>(n).fill(Infinity), back = new Array<number>(n).fill(-1), done = new Array<boolean>(n).fill(false);
  cost[0] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && cost[i] < Infinity && (u < 0 || cost[i] < cost[u])) u = i;
    if (u < 0 || u === 1) break;
    done[u] = true;
    for (let i = 1; i < n; i++) {
      if (done[i]) continue;
      const c = cost[u] + dist(nodes[u], nodes[i]);
      if (c >= cost[i] || crosses(l, nodes[u], nodes[i], BODY - 0.02) || g?.clearLine?.(nodes[u], nodes[i]) === false) continue;
      cost[i] = c; back[i] = u;
    }
  }
  if (back[1] < 0) return from === a ? [to] : [from, to];
  const out: XZ[] = [];
  for (let i = 1; i > 0; i = back[i]) out.unshift(nodes[i]);
  if (from !== a) out.unshift(from);
  return out;
}

export function bendRound(l: readonly Hull[], pts: readonly XZ[], g?: Ground): XZ[] {
  if (!l.length || pts.length < 2) return [...pts];
  const out: XZ[] = [pts[0]];
  let a = pts[0];
  for (let i = 1; i < pts.length; i++) {
    let b = pts[i];
    if (inCar(l, b, BODY)) {
      if (i < pts.length - 1) continue;
      b = clearOf(l, b, g);
    }
    if (crosses(l, a, b)) out.push(...roundCars(l, a, b, g));
    else out.push(b);
    a = b;
  }
  return out;
}

export function stepClear(l: readonly Hull[], a: XZ, b: XZ, dt: number, g?: Ground): XZ {
  if (!l.length) return b;
  if (inCar(l, a, BODY - 0.05)) {
    const to = clearOf(l, a, g), d = dist(a, to), k = Math.min(1, (3 * dt) / (d || 1));
    return [a[0] + (to[0] - a[0]) * k, a[1] + (to[1] - a[1]) * k];
  }
  const h = inCar(l, b, BODY) ?? l.find((q) => enters(q, a, b, BODY - 0.05) >= 0);
  if (!h) return b;
  const [f0, s0] = local(h, a), [f1, s1] = local(h, b), m = BODY + 0.01;
  let f = f1, s = s1;
  if (Math.abs(s0) >= h.hw + BODY - 0.06) {
    s = Math.sign(s0) * (h.hw + m);
    if (Math.abs(f1 - f0) < 0.01) f = f0 + (f0 < 0 ? -1 : 1) * Math.max(0.03, Math.hypot(f1 - f0, s1 - s0) * 0.7);
  } else {
    f = Math.sign(f0) * (h.hl + m);
    if (Math.abs(s1 - s0) < 0.01) s = s0 + (s0 < 0 ? -1 : 1) * Math.max(0.03, Math.hypot(f1 - f0, s1 - s0) * 0.7);
  }
  const q = world(h, f, s);
  return inCar(l, q, BODY - 0.05) || g?.blocked?.(q, 0.2) ? a : q;
}
