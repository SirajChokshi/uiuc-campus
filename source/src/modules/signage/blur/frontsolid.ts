import { levelOff } from '../../interiors/hillclimb/walkin-dh-seat2-hook.ts';
import type * as THREE from 'three/webgpu';
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Collider } from '../build.ts';
import { boxesOf, type Fixture, type Fixtures, type Spot } from '../fixtures.ts';
import { declaresDoor, modelDoor, portalsOf } from '../kit/model-door.ts';
import { num, shift, sliceX, sliceY, vec } from '../kit/spec.ts';
import { frontPoint, type Frontage } from '../layout.ts';
import { stepBoxes, stepped } from './frontsteps.ts';

export interface Slab { x0: number; x1: number; d: number; top: number }
export interface Way { at: XZ; yaw?: number; width?: number; y?: number; shop?: Frontage; guessed?: boolean }
export interface Piece { geo: THREE.BufferGeometry; m: THREE.Matrix4 }
type Raw = Record<string, unknown>;

const CELL = 0.2, ROW = 0.1, FOOT = 0.25, ROWS = 16, KNEE = 2, WAIST = 9;
const PLINTH = 0.5;
const LEAST = 0.2, MOST = 2;
const TALL = 2.6, BACK = 0.3, SINK = 0.6, STEP = 0.15;
const GAP = 0.6;
const SAME = 1.5, SHALLOW = 1, WIDEST = 3;

const list = (v: unknown): Raw[] => (Array.isArray(v) ? v : v ? [v] : []).filter((q): q is Raw => !!q && typeof q === 'object');
const specOf = (fx: Fixture) => (fx.entry.extra?.storefront ?? {}) as Raw;

export const bare = (fx: Fixture) => fx.kit?.type === 'storefront' && !boxesOf(fx).length;

export function measure(fx: Fixture, pieces: Piece[]): Slab[] {
  const k = fx.kit!, x0 = -k.w / 2, n = Math.max(1, Math.min(400, Math.round(k.w / CELL))), w = k.w / n;
  const grid = new Float32Array(n * ROWS);
  const put = (i: number, j: number, d: number) => { if (d > grid[j * n + i] && d <= MOST) grid[j * n + i] = d; };
  const col = (x: number) => (x - x0) / w - 0.5, row = (y: number) => (y - FOOT) / ROW;
  const span = (a: number, b: number, c: number, d: number, at: (x: number, y: number) => number | undefined) => {
    const i0 = Math.max(0, Math.ceil(col(a) - 1e-6)), i1 = Math.min(n - 1, Math.floor(col(b) + 1e-6));
    const j0 = Math.max(0, Math.ceil(row(c) - 1e-6)), j1 = Math.min(ROWS - 1, Math.floor(row(d) + 1e-6));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const v = at(x0 + (i + 0.5) * w, FOOT + j * ROW);
      if (v !== undefined) put(i, j, v);
    }
  };
  for (const { geo, m } of pieces) {
    const p = geo.attributes.position, idx = geo.index;
    if (!p?.array) continue;
    const e = m.elements, P = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      P[i * 3 + 2] = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
    }
    const count = idx ? idx.count : p.count;
    for (let t = 0; t + 2 < count; t += 3) {
      const a = (idx ? idx.getX(t) : t) * 3, b = (idx ? idx.getX(t + 1) : t + 1) * 3, c = (idx ? idx.getX(t + 2) : t + 2) * 3;
      const ax = P[a], ay = P[a + 1], bx = P[b], by = P[b + 1], cx = P[c], cy = P[c + 1];
      const lo = Math.min(ay, by, cy), hi = Math.max(ay, by, cy);
      if (hi < FOOT || lo > FOOT + ROWS * ROW) continue;
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-8) continue;
      span(Math.min(ax, bx, cx), Math.max(ax, bx, cx), lo, hi, (x, y) => {
        const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, s = 1 - u - v;
        return u < -1e-5 || v < -1e-5 || s < -1e-5 ? undefined : u * P[a + 2] + v * P[b + 2] + s * P[c + 2];
      });
    }
  }
  const x = specOf(fx);
  for (const g of list(x.glass_faces ?? x.glass_face)) {
    if (!vec(g.center, 3) || !vec(g.size, 2)) continue;
    const [gx, gy, gz] = shift(g.center, fx.pivot), yaw = num(g.yaw) ?? 0, co = Math.cos(yaw), si = Math.sin(yaw), half = (g.size[0] / 2) * Math.abs(co);
    if (Math.abs(co) < 0.3) continue;
    span(gx - half, gx + half, gy - g.size[1] / 2, gy + g.size[1] / 2, (px) => -gz + ((px - gx) / co) * si);
  }

  const tall = new Float32Array(n), low = new Float32Array(n), top = new Float32Array(n), band: number[] = [];
  const held = (i: number, j0: number, j1: number, rows: number) => {
    band.length = 0;
    for (let j = j0; j < j1; j++) band.push(grid[j * n + i]);
    return band.sort((p, q) => q - p)[rows - 1];
  };
  for (let i = 0; i < n; i++) {
    const up = held(i, WAIST, ROWS, 3), down = held(i, KNEE, WAIST, 2);
    if (down - up > 0.25 && down >= LEAST) {
      tall[i] = up; low[i] = down;
      let j = WAIST - 1;
      while (j > KNEE && grid[j * n + i] < down - 0.15) j--;
      top[i] = Math.max(0.9, FOOT + (j + 1) * ROW);
    } else {
      tall[i] = Math.max(up, down);
      const foot = held(i, 0, KNEE, KNEE);
      if (foot - tall[i] <= PLINTH) tall[i] = Math.max(tall[i], foot);
    }
  }
  for (let i = 0; i < n; i++) if (low[i] && !low[i - 1] && !low[i + 1] && Math.max(tall[i - 1] ?? 0, tall[i + 1] ?? 0) > low[i] - 0.15) { tall[i] = low[i]; low[i] = 0; }
  return [...runs(close(tall), () => Math.min(TALL, Math.max(2, k.h)), x0, w), ...runs(close(low), (i) => top[i], x0, w)];
}

function close(v: Float32Array) {
  return Array.from(v, (d, i) => {
    const f = Math.max(d, Math.min(v[i - 1] ?? 0, v[i + 1] ?? 0));
    return f >= LEAST ? f : 0;
  });
}

function runs(v: number[], top: (i: number) => number, x0: number, w: number): Slab[] {
  const out: Slab[] = [];
  for (let i = 0; i < v.length;) {
    if (!v[i]) { i++; continue; }
    let j = i + 1, lo = v[i], hi = v[i], sum = v[i], t = top(i);
    while (j < v.length && v[j] && Math.max(hi, v[j]) - Math.min(lo, v[j]) <= STEP) {
      lo = Math.min(lo, v[j]); hi = Math.max(hi, v[j]); sum += v[j]; t = Math.max(t, top(j)); j++;
    }
    out.push({ x0: x0 + i * w, x1: x0 + j * w, d: sum / (j - i), top: t });
    i = j;
  }
  return out;
}

const measured = new WeakMap<Fixture, Slab[]>();

export function solidFronts(spots: Spot[], fronts: Frontage[], piecesOf: (s: Spot[]) => Piece[], waysNear: (x: number, z: number, r: number, f: Frontage) => Way[], ground?: (x: number, z: number) => number): Collider[] {
  const out: Collider[] = [];
  for (const s of spots) {
    const fx = s.fx, f = fronts[s.owner];
    if (!f || s.far || !bare(fx)) continue;
    if (stepped(fx)) out.push(...stepBoxes(s, f.id, piecesOf, ground ?? (() => s.y)));
    let slabs = measured.get(fx);
    if (!slabs) {
      const pieces = piecesOf([{ ...s, x: 0, y: 0, z: 0, yaw: 0, scale: [1, 1, 1] }]);
      if (!pieces.length) continue;
      measured.set(fx, (slabs = measure(fx, pieces)));
    }
    if (!slabs.length) continue;
    const k = fx.kit!, [sx, sy, sz] = s.scale, co = Math.cos(s.yaw), si = Math.sin(s.yaw), [nx, nz] = yawForward(s.yaw);
    const gaps: [number, number][] = [];
    const half = (width = 1) => Math.max(GAP, Math.min(width, 6) / 2 + 0.1);
    const open = (x: number, width = 1) => { const h = half(width); gaps.push([x - h, x + h]); };
    const drawn: number[] = [];
    if (k.doorX !== undefined) { open(sliceX(k, k.doorX, sx)); drawn.push(sliceX(k, k.doorX, sx)); }
    for (const p of portalsOf(fx)) { open(sliceX(k, p.x, sx), p.width); drawn.push(sliceX(k, p.x, sx)); }
    const own = declaresDoor(fx), reach = (k.w * sx) / 2 + 4, follows = own && !stepped(fx);
    const served = (x: number, width = 1) => {
      if (!follows || width > WIDEST || !drawn.some((m) => Math.abs(m - x) <= SAME)) return false;
      const h = half(width);
      return slabs.every((b) => b.d * sz <= SHALLOW || sliceX(k, b.x1, sx) <= x - h || sliceX(k, b.x0, sx) >= x + h);
    };
    for (const q of waysNear(s.x, s.z, reach, f)) {
      if (own && q.shop === f) continue;
      const dx = q.at[0] - s.x, dz = q.at[1] - s.z, x = dx * co - dz * si, d = dx * nx + dz * nz;
      if (Math.abs(x) > reach - 3 || d < -3 || d > 3 || (q.y !== undefined && Math.abs(q.y - s.y) > 3)) continue;
      if (q.yaw !== undefined && Number.isFinite(q.yaw)) { const [qx, qz] = yawForward(q.yaw); if (qx * nx + qz * nz < 0.5) continue; }
      if (!(q.guessed && served(x, q.width))) open(x, q.width);
    }
    for (const b of slabs) {
      let parts: [number, number][] = [[sliceX(k, b.x0, sx), sliceX(k, b.x1, sx)]];
      for (const [g0, g1] of gaps) parts = parts.flatMap(([a, c]): [number, number][] => (g1 <= a || g0 >= c ? [[a, c]] : [[a, g0], [g1, c]].filter(([m, o]) => o - m > 0.05) as [number, number][]));
      const d = b.d * sz, z = (BACK - d) / 2, y1 = sliceY(k, b.top, sy);
      for (const [a, c] of parts) {
        const x = (a + c) / 2;
        out.push({ c: { x: s.x + x * co + z * si, y: s.y + (y1 - SINK) / 2, z: s.z - x * si + z * co }, s: { x: c - a, y: y1 + SINK, z: d + BACK }, yaw: s.yaw, owner: s.owner, id: f.id });
      }
    }
  }
  return out;
}

export function waysAround(ctx: Pick<Ctx, 'geo' | 'services' | 'assets'>, fronts: Frontage[], fixtures?: Fixtures) {
  const shops: Way[] = [], served = new Set<string>(), offered = new Map<string, Entrance[]>();
  let ready = false;
  const exits: Way[] = [];
  const prepare = () => {
    ready = true;
    try { for (const a of ctx.services.interiors?.authoredSites?.() ?? []) if (a.doors.length) for (const id of a.owners ?? []) served.add(id); } catch (err) { console.warn('storefront collision', err); }
    for (const f of fronts) {
      if (f.truck || (f.mode !== 'full' && f.mode !== 'office')) continue;
      const u = (fixtures && modelDoor(fixtures, f)) ?? (f.door >= 0 && !served.has(f.id) ? f.door : undefined);
      if (u !== undefined) shops.push({ at: frontPoint(f, u, 0), yaw: f.yaw, shop: f });
    }
    for (const h of ctx.services.interiors?.heroInteriors ?? []) {
      const spec = (ctx.assets?.get?.(h.id)?.extra?.interior ?? {}) as Raw, [ox, oy, oz] = h.origin;
      const levels = new Map(list(spec.levels).map((l) => [l.level, num(l.y)]));
      for (const e of list(spec.exits)) for (const q of [e, Array.isArray(e.outside) ? { at: e.outside } : e.outside as Raw | undefined]) {
        const at = q?.at;
        if (!q || !Array.isArray(at) || (at.length !== 2 && at.length !== 3) || !at.every(Number.isFinite)) continue;
        const y = at.length === 3 ? at[1] : num(q.y) ?? levels.get(q.level ?? e.level);
        exits.push({ at: [at[0] + ox, at[at.length - 1] + oz], yaw: q === e ? num(e.yaw) : undefined, width: num(e.width), y: y === undefined ? undefined : y + oy + levelOff(h.origin, q.level ?? e.level) });
      }
    }
  };
  const plain = new Set<string>();
  const way = (e: Entrance & { doorY?: number }, guessed: boolean): Way => ({ at: e.at, yaw: e.yaw, width: e.door === 'overhead' ? 4 : num(e.width), y: num(e.doorY), guessed });
  const waysInto = (b: Building): Entrance[] => {
    const { buildings, interiors } = ctx.services, routed = interiors?.waysIn?.(b.id, true), open = interiors?.offeredDoors?.(b.id);
    if (!open && !routed) plain.add(b.id);
    if (!open) return routed ?? buildings?.entrances?.(b) ?? b.entrances ?? [];
    return routed ? [...new Set([...open, ...routed])] : open;
  };
  return (x: number, z: number, r: number, f: Frontage): Way[] => {
    const near = (q: Way) => Math.abs(q.at[0] - x) < r + 4 && Math.abs(q.at[1] - z) < r + 4;
    if (!ready) prepare();
    const out = [...shops, ...exits].filter(near);
    const around = new Set<Building>(ctx.geo.buildingsNear(x, z, r + 4));
    if (f.building) around.add(f.building);
    for (const b of around) {
      let doors: Entrance[] = [];
      try { doors = offered.get(b.id) ?? waysInto(b); offered.set(b.id, doors); } catch { doors = b.entrances ?? []; }
      for (const e of doors) if (e?.at && near(e)) out.push(way(e, plain.has(b.id)));
    }
    return out;
  };
}

let known: { fronts: Frontage[]; ways: ReturnType<typeof waysAround> } | undefined;

export function addSolidFronts(ctx: Ctx, cb: { spots: Spot[]; colliders: Collider[] }, fronts: Frontage[], models: { piecesOf(s: Spot[]): Piece[] } | undefined, list?: Fixtures, ground?: (x: number, z: number) => number) {
  if (!models || !cb.spots.some((s) => bare(s.fx))) return;
  if (known?.fronts !== fronts) known = { fronts, ways: waysAround(ctx, fronts, list) };
  try { cb.colliders.push(...solidFronts(cb.spots, fronts, (s) => models.piecesOf(s), known.ways, ground)); } catch (err) { console.warn('storefront collision', err); }
}
