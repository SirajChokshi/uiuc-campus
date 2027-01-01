import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { areaOf, readInset, type InsetVolume } from '../../../core/insets.ts';
import type { Collider } from '../build.ts';
import type { Fixture, Spot } from '../fixtures.ts';
import { shift, sliceX, sliceY, vec } from '../kit/spec.ts';
import type { Piece } from './frontsolid.ts';

export interface Tread { x0: number; x1: number; d0: number; d1: number; top: number; foot: number }

const CELL = 0.1, MOST_CELLS = 8000;
const LEAST = 0.04, HIGHEST = 1.5, RISE = 0.4;
const ROOM = 1.5, FLAT = 0.03;
const LEVEL = 0.06;
const APRON = 1;
const SINK = 0.6, MOST_GIVEN = 32;
const MOST_AREA = 60, MOST_HEIGHT = 12, MOST_VOLUMES = 8, NEAR = 30;

type Raw = Record<string, unknown>;
const specOf = (fx: Fixture) => (fx.entry.extra?.storefront ?? {}) as Raw;

export const stepped = (fx: Fixture) => { const x = specOf(fx); return fx.oneOff && (!!x.wall_cut || Array.isArray(x.steps)); };

function given(s: Spot, list: unknown[]): Tread[] {
  const k = s.fx.kit!, [sx, sy, sz] = s.scale, out: Tread[] = [];
  for (const q of list.slice(0, MOST_GIVEN) as (Raw | null)[]) {
    if (!q || !vec(q.center, 3) || !vec(q.size, 3) || !q.size.slice(0, 3).every((v) => v > 0.01)) continue;
    const [x, y, z] = shift(q.center, s.fx.pivot), [w, h, t] = q.size;
    out.push({ x0: sliceX(k, x - w / 2, sx), x1: sliceX(k, x + w / 2, sx), d0: (-z - t / 2) * sz, d1: (-z + t / 2) * sz, foot: sliceY(k, y - h / 2, sy), top: sliceY(k, y + h / 2, sy) });
  }
  return out;
}

function cutsOf(s: Spot): InsetVolume[] {
  const cut = readInset(specOf(s.fx).wall_cut);
  if (!cut) return [];
  return cut.volumes.filter((v) => Math.abs(areaOf(v.polygon)) <= MOST_AREA && v.top - v.bottom <= MOST_HEIGHT).slice(0, MOST_VOLUMES)
    .filter((v) => v.polygon.some(([x, z]) => Math.hypot(x - s.x, z - s.z) <= NEAR));
}

export function measureTreads(s: Spot, pieces: Piece[], ground: (x: number, z: number) => number): Tread[] {
  const cuts = cutsOf(s);
  if (!cuts.length) return [];
  const co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  const local = (x: number, z: number): XZ => [(x - s.x) * co - (z - s.z) * si, -((x - s.x) * si + (z - s.z) * co)];
  const rings = cuts.map((v) => ({ ring: [v.polygon.map(([x, z]) => local(x, z))], lo: v.bottom - s.y, hi: v.top - s.y }));
  const pts = rings.flatMap((r) => r.ring[0]);
  const X0 = Math.min(...pts.map((p) => p[0])), X1 = Math.max(...pts.map((p) => p[0])), D0 = Math.min(...pts.map((p) => p[1])), D1 = Math.max(...pts.map((p) => p[1])) + APRON;
  const size = Math.max(CELL, Math.sqrt(((X1 - X0) * (D1 - D0)) / MOST_CELLS));
  const nx = Math.max(1, Math.round((X1 - X0) / size)), nd = Math.max(1, Math.round((D1 - D0) / size)), cx = (X1 - X0) / nx, cd = (D1 - D0) / nd, n = nx * nd;

  const zone = new Uint8Array(n), base = new Float32Array(n), ceil = new Float32Array(n);
  for (let i = 0; i < nx; i++) {
    let before = false;
    for (let j = 0; j < nd; j++) {
      const c = j * nx + i, x = X0 + (i + 0.5) * cx, d = D0 + (j + 0.5) * cd, r = rings.find((q) => inPolygon(q.ring, x, d));
      if (r) { zone[c] = 2; ceil[c] = r.hi; before = true; } else if (before) { zone[c] = 1; ceil[c] = Infinity; } else continue;
      base[c] = ground(s.x + x * co - d * si, s.z - x * si - d * co) - s.y;
    }
  }

  const faces: (number[] | undefined)[] = new Array(n);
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
      const ax = P[a], ay = P[a + 1], ad = P[a + 2], ux = P[b] - ax, uy = P[b + 1] - ay, ud = P[b + 2] - ad, vx = P[c] - ax, vy = P[c + 1] - ay, vd = P[c + 2] - ad;
      const den = ux * vd - ud * vx;
      if (Math.abs(den) < 1e-8 || Math.abs(den) < 0.8 * Math.hypot(uy * vd - ud * vy, den, ux * vy - uy * vx)) continue;
      const i0 = Math.max(0, Math.ceil((ax + Math.min(0, ux, vx) - X0) / cx - 0.5)), i1 = Math.min(nx - 1, Math.floor((ax + Math.max(0, ux, vx) - X0) / cx - 0.5));
      const j0 = Math.max(0, Math.ceil((ad + Math.min(0, ud, vd) - D0) / cd - 0.5)), j1 = Math.min(nd - 1, Math.floor((ad + Math.max(0, ud, vd) - D0) / cd - 0.5));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = j * nx + i;
        if (!zone[q]) continue;
        const px = X0 + (i + 0.5) * cx - ax, pd = D0 + (j + 0.5) * cd - ad, u = (px * vd - pd * vx) / den, v = (ux * pd - ud * px) / den;
        if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
        const y = ay + u * uy + v * vy;
        if (y > base[q] + LEAST && y < base[q] + HIGHEST + ROOM) (faces[q] ??= []).push(y);
      }
    }
  }

  const floor = new Float32Array(n).fill(NaN);
  for (let c = 0; c < n; c++) {
    const l = faces[c];
    if (!l) continue;
    l.sort((a, b) => a - b);
    for (let i = 0; i < l.length; i++) {
      if (l[i] > base[c] + HIGHEST || l[i] > ceil[c]) break;
      if (i + 1 === l.length || l[i + 1] - l[i] >= ROOM) { floor[c] = l[i]; break; }
    }
  }

  const thin = new Uint8Array(n);
  const even = (c: number, o: number) => Math.abs(floor[o] - floor[c]) <= LEVEL;
  const broad = (c: number) => {
    const i = c % nx;
    for (const [a, b] of [[1, nx], [1, -nx], [-1, nx], [-1, -nx]]) {
      if (i + a < 0 || i + a >= nx || c + b < 0 || c + b >= n) continue;
      if (even(c, c + a) && even(c, c + b) && even(c, c + a + b)) return true;
    }
    return false;
  };
  for (let c = 0; c < n; c++) if (!Number.isNaN(floor[c]) && !broad(c)) thin[c] = 1;
  for (let c = 0; c < n; c++) {
    if (!thin[c]) continue;
    const under = faces[c]!.filter((y) => y < floor[c] - LEVEL).pop();
    floor[c] = under ?? NaN;
  }
  for (let c = 0; c < n; c++) if (thin[c] && (Number.isNaN(floor[c]) || broad(c))) thin[c] = 0;
  for (let c = 0; c < n; c++) if (thin[c]) floor[c] = NaN;

  const reached = new Uint8Array(n), queue: number[] = [];
  const beside = (c: number) => { const i = c % nx, o: number[] = []; if (i > 0) o.push(c - 1); if (i < nx - 1) o.push(c + 1); if (c >= nx) o.push(c - nx); if (c + nx < n) o.push(c + nx); return o; };
  const take = (c: number, from: number) => { if (!reached[c] && Math.abs(floor[c] - from) <= RISE) { reached[c] = 1; queue.push(c); } };
  for (let c = 0; c < n; c++) {
    if (Number.isNaN(floor[c])) continue;
    if (c + nx >= n || beside(c).some((o) => zone[o] && !faces[o]?.some((y) => y < base[o] + HIGHEST))) take(c, base[c]);
  }
  while (queue.length) { const c = queue.pop()!; for (const o of beside(c)) take(o, floor[c]); }
  const leads = new Uint8Array(n);
  for (let c = 0; c < n; c++) if (reached[c] && zone[c] === 2) { leads[c] = 1; queue.push(c); }
  while (queue.length) { const c = queue.pop()!; for (const o of beside(c)) if (reached[o] && !leads[o] && Math.abs(floor[o] - floor[c]) <= RISE) { leads[o] = 1; queue.push(o); } }

  const out: Tread[] = [], used = new Uint8Array(n);
  for (let c = 0; c < n; c++) {
    if (!leads[c] || used[c]) continue;
    let lo = floor[c], hi = lo, foot = base[c];
    const fits = (q: number) => leads[q] && !used[q] && Math.max(hi, floor[q]) - Math.min(lo, floor[q]) <= FLAT;
    const add = (q: number) => { used[q] = 1; lo = Math.min(lo, floor[q]); hi = Math.max(hi, floor[q]); foot = Math.min(foot, base[q]); };
    const i0 = c % nx, j0 = (c - i0) / nx;
    let i1 = i0 + 1, j1 = j0 + 1;
    add(c);
    while (i1 < nx && fits(j0 * nx + i1)) add(j0 * nx + i1++);
    for (; j1 < nd; j1++) {
      let i = i0;
      while (i < i1 && fits(j1 * nx + i)) i++;
      if (i < i1) break;
      for (i = i0; i < i1; i++) add(j1 * nx + i);
    }
    out.push({ x0: X0 + i0 * cx, x1: X0 + i1 * cx, d0: D0 + j0 * cd, d1: D0 + j1 * cd, top: (lo + hi) / 2, foot: foot - SINK });
  }
  return out;
}

export function stepBoxes(s: Spot, id: string, piecesOf: (s: Spot[]) => Piece[], ground: (x: number, z: number) => number): Collider[] {
  if (!stepped(s.fx)) return [];
  const list = specOf(s.fx).steps;
  const treads = Array.isArray(list) ? given(s, list) : cutsOf(s).length ? measureTreads(s, piecesOf([{ ...s, x: 0, y: 0, z: 0, yaw: 0 }]), ground) : [];
  const co = Math.cos(s.yaw), si = Math.sin(s.yaw);
  return treads.map((t) => {
    const x = (t.x0 + t.x1) / 2, z = -(t.d0 + t.d1) / 2;
    return { c: { x: s.x + x * co + z * si, y: s.y + (t.top + t.foot) / 2, z: s.z - x * si + z * co }, s: { x: t.x1 - t.x0, y: t.top - t.foot, z: t.d1 - t.d0 }, yaw: s.yaw, owner: s.owner, id, step: true };
  });
}
