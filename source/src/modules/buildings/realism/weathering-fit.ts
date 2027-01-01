
import type { MeshBuf } from '../mesh.ts';
import { layCladding } from './fvl/save-tex/clad-fit.ts';
import type { Model, Wall } from '../model.ts';
import { deferFaces, fitLoose } from './fvl/save-tex/loose-fit.ts';
import { isConvex, type Edge } from '../poly.ts';
import { MODE } from '../style.ts';
import { storeWear } from '../storefronts/wear.ts';
import { SHORTEST, packDrip, writeHollow, type Drip } from './facades-drip.ts';
import { isSkin } from './roofwork-kit.ts';
import { isChosen } from './fvl/save-tex/finish-tag.ts';
import { characterOf } from './mf-wear-scan.ts';

export const STRIDE = 8, UNIT = 128, FULL = 1024;
const FAR = 250;
export const FLAG = { skin: 1, outL: 2, inL: 4, outR: 8, inR: 16, top: 32, shade: 64, trim: 128, ledge: 256,   drip: 512,   reveal: 1024 } as const;

const fix = (m: number) => (m > FAR ? FAR : m < -FAR ? -FAR : m) * UNIT + (m < 0 ? -0.5 : 0.5);

export function wearOf(m: Model): number {
  const kept = storeWear(m.id);
  if (kept !== undefined) return kept;
  const typical: Record<string, number> = { georgian: 1915, classical: 1910, gothic: 1920, storefront: 1925, house: 1940, brutalist: 1968, midcentury: 1962, dorm: 1962, utility: 1965, shed: 1965, parking: 1978, arena: 1975, modern: 2005, apartment: 1975, tower: 1985, strip: 1990 };
  const y = m.b.yearBuilt && m.b.yearBuilt > 1700 ? m.b.yearBuilt : typical[m.arch] ?? 1975;
  let k = 0.25 + 0.65 * Math.min(1, Math.max(0, (2022 - y) / 100));
  if (m.arch === 'parking' || m.arch === 'utility' || m.arch === 'shed') k += 0.2;
  if (m.arch === 'brutalist') k += 0.1;
  if (m.arch === 'house') k -= 0.1;
  k += (((m.seed * 37) % 11) / 10 - 0.5) * 0.16;
  return Math.max(0.15, Math.min(1, k));
}

interface Ledge { s0: number; s1: number; y: number; top: number }
interface Side { id: number; e: Edge; w: Wall; lip: number; sheltered: boolean; grounded: boolean; floor: number; left: number; right: number; profile?: Float32Array; ledges: Ledge[];   top: number;   stack?: Side[] }
interface Face { v0: number; v1: number; nx: number; ny: number; nz: number; x0: number; x1: number; y0: number; y1: number; rect: boolean; side?: Side; span?: [number, number]; drip?: Drip | null; behind?: boolean }

const along = (f: Float32Array, i: number, tx: number, tz: number) => f[i] * tx + f[i + 2] * tz;

function sidesOf(m: Model): Side[] {
  const out: Side[] = [];
  m.masses.forEach((q, i) => {
    const d = m.detail?.[i];
    if (!d || d.style.arch === 'canopy') return;
    const st = d.style, flat = d.roof.shape === 'flat';
    let lip = q.y1 + (flat ? st.parapet : 0);
    if (d.roof.slab) lip = d.roof.slab.y0 - 0.05;
    else if (st.cornice > 0) lip = (flat ? lip - 0.25 : q.y1 - 0.05) - st.cornice * 1.5;
    else if (flat && st.parapet > 0) lip -= 0.18;
    d.walls.forEach((w, k) => {
      const prev = d.walls[k - 1]?.ring === w.ring ? d.walls[k - 1] : d.walls.findLast((o) => o.ring === w.ring)!;
      const next = d.walls[k + 1]?.ring === w.ring ? d.walls[k + 1] : d.walls.find((o) => o.ring === w.ring)!;
      const end = (a: Wall, b: Wall, onLeft: boolean) => {
        if (a.e.tx * b.e.tx + a.e.tz * b.e.tz > 0.85 || w.arc) return 0;
        return isConvex(a.e, b.e) ? (onLeft ? FLAG.outL : FLAG.outR) : (onLeft ? FLAG.inL : FLAG.inR);
      };
      const glass = w.style.win.mode === MODE.curtain && (w.style.win.lift ?? 0) > -0.5;
      out.push({ id: out.length, e: w.e, w, lip, sheltered: !flat || !!d.roof.slab || glass, grounded: q.grounded, floor: q.y0, left: end(prev, w, true), right: end(w, next, false), ledges: [], top: q.y1 });
    });
  });
  if (m.masses.length > 1) for (const s of out) for (const o of out) {
    if (o.floor < s.top - 0.3 && s.floor < o.top - 0.3) continue;
    const e = s.e, g = o.e;
    if (e.nx * g.nx + e.nz * g.nz < 0.99) continue;
    const dx = g.a[0] - e.a[0], dz = g.a[1] - e.a[1], t = dx * e.tx + dz * e.tz;
    if (Math.abs(dx * e.nx + dz * e.nz) > 0.1 || t > e.len - 0.1 || t + g.len < 0.1) continue;
    (s.stack ??= []).push(o);
  }
  return out;
}

function stacked(s: Side, x: number, y: number, z: number): Side {
  if (y >= s.floor && y <= s.top) return s;
  let best = s, gap = Math.max(s.floor - y, y - s.top);
  for (const o of s.stack!) {
    const d = Math.max(0, o.floor - y, y - o.top);
    if (d >= gap) continue;
    const t = (x - o.e.a[0]) * o.e.tx + (z - o.e.a[1]) * o.e.tz;
    if (t > -0.3 && t < o.e.len + 0.3) { best = o; gap = d; }
  }
  return best;
}

const CELL = 8, cellKey = (i: number, j: number) => i * 65536 + j;
function bucket(sides: Side[]) {
  const cells = new Map<number, Side[]>();
  for (const s of sides) {
    const { a, b } = s.e, pad = 2;
    for (let i = Math.floor((Math.min(a[0], b[0]) - pad) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + pad) / CELL); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - pad) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + pad) / CELL); j++) {
        const l = cells.get(cellKey(i, j)); if (l) l.push(s); else cells.set(cellKey(i, j), [s]);
      }
  }
  return cells;
}

const BATCH = 3000;
const WORK = 16000, EACH = 6;
const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

function* facesOf(buf: MeshBuf, i0: number, i1: number, all = false): Generator<void, Face[]> {
  const later = all ? undefined : deferFaces<Face>(i0, i1);
  if (later) return later;
  const f = buf.f, idx = buf.idx, faces: Face[] = [];
  const close = (v0: number, v1: number, area: number) => {
    const a = v0 * 10, z = (v1 - 1) * 10, l = 1 / (len3(f[a + 3], f[a + 4], f[a + 5]) || 1), lz = 1 / (len3(f[z + 3], f[z + 4], f[z + 5]) || 1);
    const nx = f[a + 3] * l, ny = f[a + 4] * l, nz = f[a + 5] * l, h = Math.sqrt(nx * nx + nz * nz);
    const tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let v = v0; v < v1; v++) {
      const i = v * 10, x = along(f, i, tx, tz), y = Math.abs(ny) < 0.7 ? f[i + 1] : f[i] * ny * tz - f[i + 2] * ny * tx;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const box = (x1 - x0) * (y1 - y0);
    faces.push({ v0, v1, nx, ny, nz, x0, x1, y0, y1, rect: Math.abs(f[z + 3] * lz - nx) < 1e-3 && Math.abs(f[z + 5] * lz - nz) < 1e-3 && area > box * 0.97, side: undefined, span: undefined, drip: undefined, behind: false });
  };
  let v0 = -1, v1 = -1, area = 0, pause = i0 + BATCH * 9;
  for (let k = i0; k < i1; k += 3) {
    if (k > pause) { pause = k + BATCH * 9; yield; }
    const a = idx[k], b = idx[k + 1], c = idx[k + 2], lo = Math.min(a, b, c), hi = Math.max(a, b, c);
    if (v0 >= 0 && (lo > v1 || hi < v0)) { close(v0, v1 + 1, area); v0 = -1; area = 0; }
    v0 = v0 < 0 ? lo : Math.min(v0, lo); v1 = Math.max(v1, hi);
    const A = a * 10, B = b * 10, C = c * 10, ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], wx = f[C] - f[A], wy = f[C + 1] - f[A + 1], wz = f[C + 2] - f[A + 2];
    area += 0.5 * len3(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
  }
  if (v0 >= 0) close(v0, v1 + 1, area);
  return faces;
}

const STEP = 2;
function groundOn(s: Side, t: number, groundY: (x: number, z: number) => number) {
  const e = s.e;
  if (!s.profile) {
    const n = Math.max(1, Math.ceil(e.len / STEP));
    s.profile = Float32Array.from({ length: n + 1 }, (_, i) => { const u = (i / n) * e.len; return groundY(e.a[0] + e.tx * u + e.nx * 0.5, e.a[1] + e.tz * u + e.nz * 0.5); });
  }
  const n = s.profile.length - 1, x = Math.max(0, Math.min(n - 1e-4, (t / e.len) * n)), i = Math.floor(x);
  return s.profile[i] + (s.profile[i + 1] - s.profile[i]) * (x - i);
}

function divide(buf: MeshBuf, F: Face, y: number): Face | undefined {
  const { v0, y0, y1 } = F, f = buf.f, a = v0 * 10, top = y1;
  if (Math.abs(f[a + 1] - y0) > 1e-4 || Math.abs(f[a + 11] - y0) > 1e-4 || Math.abs(f[a + 21] - y1) > 1e-4 || Math.abs(f[a + 31] - y1) > 1e-4) return undefined;
  const src = f.slice(a, a + 40), c = buf.c.subarray(v0 * 4, v0 * 4 + 4);
  const kv = isChosen(src[9]) ? (src[37] - src[7]) / (top - y0) : 1;
  const keep = [buf.col, buf.surf, buf.style, buf.bay];
  buf.paint({ c: (c[0] << 16) | (c[1] << 8) | c[2], s: c[3] }, src[9], src[8]);
  const at = [0, 1, 2, 3].map((k) => {
    const o = k * 10, dy = k < 2 ? 0 : y - top;
    return buf.v(src[o], k < 2 ? y0 : y, src[o + 2], src[o + 3], src[o + 4], src[o + 5], src[o + 6], src[o + 7] + dy * kv);
  });
  buf.q(at[0], at[1], at[2], at[3]);
  [buf.col, buf.surf, buf.style, buf.bay] = keep;
  for (const o of [a, a + 10]) { buf.f[o + 1] = y; buf.f[o + 7] += (y - y0) * kv; }
  F.y0 = buf.f[a + 1];
  return { ...F, v0: at[0], v1: at[0] + 4, y0, y1: buf.f[a + 1] };
}

export class Fit {
  data = new Int16Array(STRIDE * 4096);
  private groundY: (x: number, z: number) => number;
  private varied: boolean;
  constructor(groundY: (x: number, z: number) => number, varied = false) { this.groundY = groundY; this.varied = varied; }

  take(nv: number) { return this.data.slice(0, nv * STRIDE); }

  add(m: Model, buf: MeshBuf, v0: number, i0: number, split = false) { const g = this.steps(m, buf, v0, i0, split); while (!g.next().done); }
  *steps(m: Model, buf: MeshBuf, v0: number, i0: number, split = false): Generator<void> { yield* this.measure(m, buf, v0, i0, split); layCladding(m, buf, i0); }

  private *measure(m: Model, buf: MeshBuf, v0: number, i0: number, split = false): Generator<void> {
    let f = buf.f;
    const wear = wearOf(m), who = this.varied ? characterOf(m.seed) : 0;
    const sides = sidesOf(m), faces = yield* facesOf(buf, i0, buf.ni), drips = buf.drips, cutAt = new Map<number, number>();
    drips?.settle();

    const cells = bucket(sides), loose = yield* fitLoose(faces, sides, cells, m, buf, v0, wear, this.groundY, stacked);
    if (!loose && !faces.length) for (const F of yield* facesOf(buf, i0, buf.ni, true)) faces.push(F);
    let due = WORK - ((buf.ni - i0) % (BATCH * 9)) / 2;
    if (!loose) for (const F of faces) {
      if ((due -= EACH) < 0) { due = WORK; yield; }
      if (Math.abs(F.ny) > 0.3) continue;
      const i = F.v0 * 10, j = (F.v0 + 2) * 10, cx = (f[i] + f[j]) / 2, cz = (f[i + 2] + f[j + 2]) / 2, cy = (F.y0 + F.y1) / 2;
      let best = Infinity;
      const near = cells.get(cellKey(Math.floor(cx / CELL), Math.floor(cz / CELL)));
      if (!near) continue;
      due -= near.length / 8;
      for (const s of near) {
        const e = s.e, dx = cx - e.a[0], dz = cz - e.a[1], o = dx * e.nx + dz * e.nz;
        if (o < -1.5 || o > 0.7) continue;
        const t = dx * e.tx + dz * e.tz;
        if (t < -0.3 || t > e.len + 0.3) continue;
        const facing = F.nx * e.nx + F.nz * e.nz;
        if (facing < -0.5) continue;
        const score = Math.abs(o) + (facing > 0.95 ? 0 : 1) + (cy < s.floor - 3 || cy > s.lip + 3 ? 5 : 0);
        if (score < best) { best = score; F.side = s; if (score < 0.01) break; }
      }
      if (F.side?.stack) F.side = stacked(F.side, cx, cy, cz);
    }
    for (const F of faces) {
      const s = F.side;
      if (!s || F.nx * s.e.nx + F.nz * s.e.nz < 0.98 || f[F.v0 * 10 + 9] > 0.5 || isSkin(f[F.v0 * 10 + 9])) continue;
      const i = F.v0 * 10, o = (f[i] - s.e.a[0]) * s.e.nx + (f[i + 2] - s.e.a[1]) * s.e.nz;
      if (o < 0.07 || F.x1 - F.x0 < 4 || F.y1 - F.y0 > 1.2) continue;
      const k = s.e.a[0] * s.e.tx + s.e.a[1] * s.e.tz;
      s.ledges.push({ s0: F.x0 - k, s1: F.x1 - k, y: F.y0, top: F.y1 });
    }

    if (split) {
      const count = faces.length;
      for (let n = 0; n < count; n++) {
        if ((due -= 2) < 0) { due = WORK; yield; }
        const F = faces[n], s = F.side;
        if (!s?.ledges.length || !F.rect || F.v1 - F.v0 !== 4 || F.y1 - F.y0 < 2 || Math.abs(F.ny) > 1e-3 || F.nx * s.e.nx + F.nz * s.e.nz < 0.98) continue;
        const i = F.v0 * 10;
        if (Math.abs((f[i] - s.e.a[0]) * s.e.nx + (f[i + 2] - s.e.a[1]) * s.e.nz) > 0.03) continue;
        const t0 = F.x0 - (s.e.a[0] * s.e.tx + s.e.a[1] * s.e.tz), t1 = t0 + F.x1 - F.x0;
        const cuts = s.ledges.filter((l) => l.y > F.y0 + 0.8 && l.y < F.y1 - 0.8 && l.s0 < t0 + 0.2 && l.s1 > t1 - 0.2).map((l) => l.y).sort((a, b) => a - b);
        for (const y of cuts) {
          if (y < F.y0 + 0.8) continue;
          const lower = divide(buf, F, y);
          if (!lower) break;
          f = buf.f; faces.push(lower); if (drips) cutAt.set(lower.v0, F.v0);
        }
      }
    }
    if (this.data.length < buf.nv * STRIDE) { const d = new Int16Array(Math.max(buf.nv * STRIDE, this.data.length * 2)); d.set(this.data); this.data = d; }
    const out = this.data;
    out.fill(0, v0 * STRIDE, buf.nv * STRIDE);

    const groups = new Map<string, [number, number]>();
    for (const F of faces) {
      const i = F.v0 * 10;
      if ((due -= 2) < 0) { due = WORK; yield; }
      if (f[i + 9] < 0.5) continue;
      due -= EACH * 4;
      if (drips) {
        const v = cutAt.get(F.v0) ?? F.v0;
        if (drips.behind(v, f[i + 9])) { F.behind = true; continue; }
        let u = 0;
        for (let k = F.v0; k < F.v1; k++) u += f[k * 10 + 6];
        F.drip = drips.over(v, f[i + 9], f[i + 8], u / (F.v1 - F.v0), f[i + 1], f[i + 7], F.y0, F.y1);
        if (F.drip !== undefined) continue;
      }
      if (!F.side) continue;
      const k = `${F.side.id}|${f[i + 9]}|${Math.round((along(f, i, F.nz, -F.nx) - f[i + 6]) * 20)}|${Math.round((f[i + 1] - f[i + 7]) * 20)}|${Math.round(F.x0 * 10)}|${Math.round(F.x1 * 10)}`;
      const g = groups.get(k); if (g) { g[0] = Math.min(g[0], F.y0); g[1] = Math.max(g[1], F.y1); F.span = g; } else groups.set(k, (F.span = [F.y0, F.y1]));
    }

    const spot = new Map<number, number>();
    const groundAt = (x: number, z: number) => {
      const k = Math.round(x / 2) * 100000 + Math.round(z / 2);
      let y = spot.get(k); if (y === undefined) spot.set(k, (y = this.groundY(Math.round(x / 2) * 2, Math.round(z / 2) * 2)));
      return y;
    };

    if (drips) { due = WORK; yield; }
    for (const F of loose ? loose.rest(faces, out) : faces) {
      if ((due -= EACH + F.v1 - F.v0) < 0) { due = WORK; yield; }
      const upright = Math.abs(F.ny) < 0.3, h = Math.sqrt(F.nx * F.nx + F.nz * F.nz), tx = h > 0.05 ? F.nz / h : 1, tz = h > 0.05 ? -F.nx / h : 0;
      const s = F.side, W = F.x1 - F.x0, H = F.y1 - F.y0, i = F.v0 * 10;
      const pieced = !!drips && drips.holds(cutAt.get(F.v0) ?? F.v0);
      let eased = false, flags = 0, k = wear, lip = F.y1, lo = F.y0, hi = F.y1, onSkin = false, reveal = false, floorY = s && !s.grounded ? s.floor - 20 : NaN;
      if (F.ny < -0.5) k *= 0.7;
      if (s && upright) {
        const e = s.e, o = (f[i] - e.a[0]) * e.nx + (f[i + 2] - e.a[1]) * e.nz, base = e.a[0] * tx + e.a[1] * tz;
        due -= EACH + s.ledges.length / 4;
        const parallel = F.nx * e.nx + F.nz * e.nz > 0.98;
        const along0 = (f[i] - e.a[0]) * e.tx + (f[i + 2] - e.a[1]) * e.tz;
        eased = !!drips && !parallel && F.nx * e.nx + F.nz * e.nz > 0.8 && Math.abs(o) < 0.1 && W < 0.15 && ((along0 < 0.12 && !!(s.left & FLAG.outL)) || (along0 > e.len - 0.12 && !!(s.right & FLAG.outR)));
        const t0 = eased ? along0 : F.x0 - base, t1 = eased ? along0 : F.x1 - base, tm = (t0 + t1) / 2;
        const run = s.w.runs.find((r) => tm >= r.s0 - 0.01 && tm <= r.s1 + 0.01);
        if (run && run.hide > (s.grounded ? run.g0 : -Infinity) && F.y1 > run.hide) floorY = run.hide;
        if (!s.w.front && !run?.street && s.w.ring === 0) k = Math.min(1, k * 1.15);
        onSkin = !F.behind && (F.drip !== undefined || eased || parallel && (Math.abs(o) < 0.03 || (f[i + 9] > 0.5 && o < 1) || (o < 0.1 && F.y0 < s.floor - 0.2)));
        if (onSkin) {
          flags |= FLAG.skin | s.left | s.right;
          lip = s.lip;
          if (s.sheltered) flags |= FLAG.shade;
          if (F.y1 > s.lip + 1.2 && F.y0 > s.lip - 0.5) { lip = F.y1; flags |= FLAG.shade; }
          const least = pieced ? (F.y0 + F.y1) / 2 : F.y0 + 0.5;
          for (const l of s.ledges) if (l.y < (pieced && (flags & FLAG.ledge) ? lip : lip - 0.3) && l.y >= F.y1 - 0.35 && l.y > least && l.s0 < t0 + 0.2 && l.s1 > t1 - 0.2) { lip = l.y; flags = (flags & ~FLAG.shade) | FLAG.ledge; }
          if (F.span) [lo, hi] = F.span;
        } else if (pieced && !parallel && !(f[i + 9] > 0.5)) {
          const j = (F.v0 + 2) * 10, o2 = (f[j] - e.a[0]) * e.nx + (f[j + 2] - e.a[1]) * e.nz;
          reveal = Math.min(o, o2) < -0.08 && Math.max(o, o2) < 0.01;
        }
      }
      let run: number | undefined;
      const D = F.drip;
      if (D) {
        let reach = D.reach;
        const tm = s ? (F.x0 + F.x1) / 2 - (s.e.a[0] * tx + s.e.a[1] * tz) : 0;
        if (s && onSkin) for (const l of s.ledges) if (l.top < D.lip - 0.05 && l.s0 < tm && l.s1 > tm) reach = Math.min(reach, D.lip - l.top);
        if (reach >= SHORTEST && D.lip - reach < F.y1) { flags |= FLAG.drip; run = packDrip(reach, D.over); }
      }
      const hollow = drips && !onSkin && F.ny > -0.5 && !(f[i + 9] > 0.5) ? drips.hollows?.at(F.v0) : undefined;
      if (hollow) { flags = 0; reveal = true; }
      reveal ||= !!F.behind;
      if (reveal) flags |= FLAG.reveal;
      else if (!onSkin && F.rect && !isSkin(f[i + 9]) && Math.max(W, H) > 0.25 && Math.min(W, H) > 0.04) {
        if (upright || (F.ny > 0.9 && Math.min(W, H) < 6)) flags |= FLAG.trim | FLAG.outL | FLAG.outR | FLAG.top;
      }
      if (!onSkin && !(flags & FLAG.trim)) lip = F.y1 + 60;
      const ex = eased ? s!.e.tx : tx, ez = eased ? s!.e.tz : tz;
      const e0 = onSkin ? s!.e.a[0] * ex + s!.e.a[1] * ez : F.x0, e1 = onSkin ? e0 + s!.e.len : F.x1;
      const flatEdges = !!(flags & FLAG.trim) || onSkin;
      for (let v = F.v0; v < F.v1; v++) {
        const p = v * 10, q = v * STRIDE, x = f[p], y = f[p + 1], z = f[p + 2], u = x * ex + z * ez;
        const w = Math.abs(F.ny) < 0.7 ? y : x * F.ny * tz - z * F.ny * tx;
        let g = floorY;
        if (Number.isNaN(g)) g = s ? groundOn(s, (x - s.e.a[0]) * s.e.tx + (z - s.e.a[1]) * s.e.tz, this.groundY) : upright && F.y0 < m.base + 4 ? groundAt(x, z) : -1e3;
        out[q] = fix(g < -999 ? 100 : y - g);
        out[q + 1] = fix(upright ? lip - y : 100);
        out[q + 2] = fix(flatEdges ? u - e0 : 100); out[q + 3] = fix(flatEdges ? e1 - u : 100);
        if (run !== undefined) { out[q + 4] = fix(D!.lip - y); out[q + 5] = fix(run); }
        else { out[q + 4] = fix(flatEdges ? w - lo : 100); out[q + 5] = fix(flatEdges ? hi - w : 100); }
        out[q + 6] = flags; out[q + 7] = Math.round(k * FULL) + (upright ? who : 0);
      }
      if (hollow) writeHollow(hollow, f, F.v0, F.v1, out, STRIDE, fix);
    }
  }
}
