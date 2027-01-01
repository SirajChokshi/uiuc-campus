

import { finishBase } from '../../../core/building-garden.ts';
import type { LaidCover } from '../../../core/building-grounds.ts';
import type { Bounds, XZ } from '../../../core/data.ts';
import { triangulate, zoneBox, type Zone } from '../areas.ts';
import { CURB_W, PATH_Y, hwAt } from '../layout.ts';
import { tintBytes, type Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { CROWN, at, frontAt, widthAt, type Opening } from '../realism/curbs-plan.ts';
import { L, SLAB } from '../surfaces.ts';
import { offLaid } from '../underpass.ts';
import { area, bbox, cleanRing, clipHalf, inPoly } from '../util.ts';
import { finishOn } from './finish.ts';

type Sides = [number, number, number][];
interface Piece { b: Bounds; sides: Sides }
interface Coat { b: Bounds; pieces: Piece[]; layer: number; c: number[]; uv: (x: number, z: number) => [number, number] }
interface Paved { finish: string; z: Zone;   own: boolean }
interface Plan { coats: Coat[]; paved: Paved[]; pads: Map<Opening, Coat | null> }

const B_HARD = 2, B_PATH = 3, B_ROAD = 4;
const SPILL = 64;
const MEETS = 1;
const PAVING = new Set<number>([L.asphalt, L.concrete, L.sidewalk, L.pavers, L.pavers_grey, L.stone]);
const plans = new WeakMap<Model, Plan | null>();

const meets = (a: Bounds, b: Bounds, m = 0) => a.minX - m < b.maxX && a.maxX + m > b.minX && a.minZ - m < b.maxZ && a.maxZ + m > b.minZ;
const size = (p: number[][]) => (p.length < 3 ? 0 : Math.abs(area(p as XZ[])));
const within = (p: Piece, q: number[][]) => p.sides.reduce((r, [nx, nz, d]) => (r.length < 3 ? r : clipHalf(r, nx, nz, d)), q);

function piece(ring: XZ[]): Piece {
  const r = area(ring) < 0 ? [...ring].reverse() : ring, sides: Sides = [];
  r.forEach(([ax, az], i) => {
    const [bx, bz] = r[(i + 1) % r.length], l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) return;
    const nx = (az - bz) / l, nz = (bx - ax) / l;
    sides.push([nx, nz, nx * ax + nz * az]);
  });
  return { b: bbox(r), sides };
}
const convex = (r: XZ[]) => {
  const turn = Math.sign(area(r));
  return r.every((a, i) => { const b = r[(i + 1) % r.length], c = r[(i + 2) % r.length]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * turn >= -1e-9; });
};
const same = (a: XZ, b: XZ) => a[0] === b[0] && a[1] === b[1];
function join(p: XZ[], q: XZ[]) {
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], j = q.findIndex((c, k) => same(c, b) && same(q[(k + 1) % q.length], a));
    if (j < 0) continue;
    const r = [...p.slice(i + 1), ...p.slice(0, i + 1), ...q.slice(j + 2), ...q.slice(0, j)];
    return convex(r) ? r : undefined;
  }
  return undefined;
}
function piecesOf(poly: XZ[][]): Piece[] {
  if (poly.length === 1 && convex(poly[0])) return [piece(poly[0])];
  const { pts, idx } = triangulate(poly), rings: XZ[][] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]], s = area(t);
    if (Math.abs(s) < 1e-6) continue;
    const r = s < 0 ? t.reverse() : t;
    let joined = false;
    for (let k = rings.length - 1; k >= Math.max(0, rings.length - 12) && !joined; k--) {
      const m = rings[k].length < 16 ? join(rings[k], r) : undefined;
      if (m) { rings[k] = m; joined = true; }
    }
    if (!joined) rings.push(r);
  }
  return rings.map(piece);
}

function coat(g: Mesh, z: Zone, finish: string | undefined, poly: XZ[][], whole = false): Coat {
  const box = zoneBox(z), keep = { layer: g.layer, c: g.c, bias: g.bias }, s = z.s;
  const on = finish ? finishOn(g, finish, box, B_HARD) : undefined;
  const shape = { b: bbox(poly[0]), pieces: whole ? [] : piecesOf(poly) };
  const out: Coat = on
    ? { ...shape, layer: g.layer, c: [...g.c], uv: (x, zz) => { const v = on([x, zz], 0); return [v[2], v[3]]; } }
    : { ...shape, layer: s.layer, c: tintBytes(s.tint), uv: (x, zz) => [x * box.ux + zz * box.uz, -x * box.uz + zz * box.ux] };
  Object.assign(g, keep);
  return out;
}

const pavedFinish = (c: LaidCover) => finishBase(c.finish) === 'concrete';

function planOf(M: Model, g: Mesh): Plan | null {
  const known = plans.get(M);
  if (known !== undefined) return known;
  const list = (M.input.cover ?? []).filter((c) => c.over || pavedFinish(c));
  let plan: Plan | null = null;
  if (list.length) {
    const zones = new Map<string, Zone>();
    for (const z of M.zones.list) if (z.patch && !z.front) zones.set(z.patch.id, z);
    plan = { coats: [], paved: [], pads: new Map() };
    for (const c of list) {
      const z = zones.get(c.id);
      if (!z) continue;
      if (c.over) plan.coats.push(coat(g, z, c.finish, [z.poly[0], ...c.holes.map(cleanRing)]));
      if (pavedFinish(c)) plan.paved.push({ finish: c.finish!, z, own: /\/a\d+$/.test(c.id) });
    }
  }
  plans.set(M, plan);
  return plan;
}

function padCoat(M: Model, g: Mesh, P: Plan, o: Opening): Coat | null {
  if (P.pads.has(o)) return P.pads.get(o)!;
  let out: Coat | null = null;
  const sd = o.host.side[o.side];
  const band = !o.depth && sd.verge > 0;
  if (o.kind === 'drive' && !o.inlaid && (o.depth > 0 || band) && P.paved.length) {
    const back = o.depth || CURB_W + sd.verge;
    let hit: Paved | undefined;
    for (let i = P.paved.length - 1; i >= 0 && !hit; i--) {
      const q = P.paved[i];
      if (q.own !== (o.key === -1)) continue;
      for (let v = Math.max(0, back - 0.5); v <= back + MEETS + 1e-6 && !hit; v += 0.25) for (const k of [0, -0.6, 0.6]) {
        const [x, z] = at(o, k * o.back, v);
        if (inPoly(q.z.poly, x, z)) { hit = q; break; }
      }
    }
    if (hit) {
      const w = o.half + 0.1, v0 = -1.7, v1 = back + 0.1;
      out = coat(g, hit.z, hit.finish, [[at(o, -w, v0), at(o, w, v0), at(o, w, v1), at(o, -w, v1)]], true);
    }
  }
  P.pads.set(o, out);
  return out;
}

function padShift(g: Mesh, i: number, o: Opening): number {
  const x = g.pos[i * 3] - o.x, z = g.pos[i * 3 + 2] - o.z, v = x * o.nx + z * o.nz, u = x * o.tx + z * o.tz - o.skew * v;
  if (!o.depth) return g.col[i * 4 + 3] === L.concrete * 8 + B_ROAD && Math.abs(u) <= o.half + 0.05 && v > CURB_W - 0.05 && v < CURB_W + o.host.side[o.side].verge + 0.05 ? 0 : NaN;
  if (g.col[i * 4 + 3] !== L.sidewalk * 8 + B_ROAD || v > o.depth + 0.05 || Math.abs(u) > widthAt(o, Math.max(0, v)) + 0.05) return NaN;
  const f0 = frontAt(o, 0), run = Math.max(0.3, o.depth - f0 - CROWN);
  const ku = Math.max(1, Math.round((2 * o.back) / 2)) * SLAB, kv = Math.max(1, Math.round(run / 3)) * SLAB;
  const off = g.uv[i * 2] - (u / o.back / 2 + 0.5) * ku, k = Math.round(off / (8 * SLAB));
  return k >= 0 && k < 97 && Math.abs(off - k * 8 * SLAB) < 0.02 && Math.abs(g.uv[i * 2 + 1] - ((v - f0 - CROWN) / run) * kv) < 0.02 ? k : NaN;
}
const ofPad = (g: Mesh, A: number, B: number, C: number, o: Opening) => { const k = padShift(g, A, o); return k === padShift(g, B, o) && k === padShift(g, C, o); };

function onStreet(M: Model, x: number, z: number) {
  for (const h of M.g.near(x, z, 24, (e) => e.cls === 'drive' && !e.hidden)) {
    const st = M.L.streets[h.e.i];
    if (st.minor) continue;
    const sd = st.side[h.off > 0 ? 1 : 0];
    if (h.d < hwAt(st, h.s) + (sd.curb ? CURB_W : 0)) return true;
  }
  return M.L.jGrid.at(x, z).some((j) => inPoly([j.ring], x, z));
}

const row = (g: Mesh, i: number) => [g.pos[i * 3], g.pos[i * 3 + 2], g.pos[i * 3 + 1], g.nor[i * 3], g.nor[i * 3 + 1], g.nor[i * 3 + 2], g.uv[i * 2], g.uv[i * 2 + 1], g.col[i * 4], g.col[i * 4 + 1], g.col[i * 4 + 2]];
function emit(g: Mesh, out: number[], p: number[][], code: number, coat?: Coat) {
  if (size(p) < 1e-5) return;
  const i0 = g.n;
  for (const q of p) {
    g.pos.push(q[0], q[2], q[1]); g.nor.push(q[3], q[4], q[5]);
    if (coat) { const [u, v] = coat.uv(q[0], q[1]); g.uv.push(u, v); g.col.push(coat.c[0], coat.c[1], coat.c[2], coat.layer * 8 + (code & 7)); }
    else { g.uv.push(q[6], q[7]); g.col.push(q[8], q[9], q[10], code); }
  }
  for (let k = 1; k < p.length - 1; k++) out.push(i0, i0 + k, i0 + k + 1);
}

export function resurface(o: { g: Mesh; lod: number; kerbs?: unknown }, M: Model, b: Bounds) {
  if (o.lod > 1 || !M.input.cover?.length) return;
  const g = o.g, P = planOf(M, g);
  if (!P) return;
  const coats = P.coats.filter((c) => meets(c.b, b, SPILL));
  const pads: { o: Opening; c: Coat }[] = [];
  if (o.kerbs && M.kerbs) {
    const seen = new Set<Opening>();
    for (const { z: { b: q } } of P.paved) {
      if (!meets(q, b, SPILL)) continue;
      const r = Math.hypot(q.maxX - q.minX, q.maxZ - q.minZ) / 2;
      for (const op of M.kerbs.near((q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2, r)) {
        if (seen.has(op)) continue;
        seen.add(op);
        const c = padCoat(M, g, P, op);
        if (c) pads.push({ o: op, c });
      }
    }
  }
  if (!coats.length && !pads.length) return;
  const all: Bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const { b: q } of [...coats, ...pads.map((p) => p.c)]) { all.minX = Math.min(all.minX, q.minX); all.minZ = Math.min(all.minZ, q.minZ); all.maxX = Math.max(all.maxX, q.maxX); all.maxZ = Math.max(all.maxZ, q.maxZ); }

  const idx = g.idx, pos = g.pos, col = g.col, added: number[] = [], low = coats.length ? B_HARD : B_ROAD;
  const tb: Bounds = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
  const split = (A: number, B: number, C: number) => {
    const code = col[A * 4 + 3], bias = code & 7;
    if (bias < low || bias > B_ROAD || !PAVING.has(code >> 3)) return false;
    const ax = pos[A * 3], az = pos[A * 3 + 2], bx = pos[B * 3], bz = pos[B * 3 + 2], cx = pos[C * 3], cz = pos[C * 3 + 2];
    tb.minX = Math.min(ax, bx, cx); tb.maxX = Math.max(ax, bx, cx); tb.minZ = Math.min(az, bz, cz); tb.maxZ = Math.max(az, bz, cz);
    if (!meets(tb, all) || g.nor[A * 3 + 1] < 90 || g.uv[A * 2 + 1] < -7000) return false;
    const lift = pos[A * 3 + 1] - g.t.at(ax, az);
    if (lift > 0.8 || (bias === B_HARD && Math.abs(lift - (PATH_Y - 0.002)) > 0.0005)) return false;

    const pad = bias === B_ROAD ? pads.find((p) => meets(p.c.b, tb) && ofPad(g, A, B, C, p.o)) : undefined;
    let rest: number[][][] | undefined;
    if (pad) {
      for (const i of [A, B, C]) {
        const [u, v] = pad.c.uv(pos[i * 3], pos[i * 3 + 2]);
        g.uv[i * 2] = u; g.uv[i * 2 + 1] = v;
        g.col[i * 4] = pad.c.c[0]; g.col[i * 4 + 1] = pad.c.c[1]; g.col[i * 4 + 2] = pad.c.c[2]; g.col[i * 4 + 3] = pad.c.layer * 8 + bias;
      }
      return false;
    }
    const hits = coats.filter((c) => meets(c.b, tb));
    if (!hits.length || (bias === B_ROAD && onStreet(M, (ax + bx + cx) / 3, (az + bz + cz) / 3))) return false;
    for (let k = hits.length - 1; k >= 0; k--) {
      const c = hits[k];
      for (const p of c.pieces) {
        if (!meets(p.b, tb)) continue;
        const next: number[][][] = [];
        for (const q of rest ?? [[row(g, A), row(g, B), row(g, C)]]) {
          const inn = within(p, q);
          if (size(inn) < 1e-5) { next.push(q); continue; }
          rest = next;
          emit(g, added, inn, code, c);
          for (const r of offLaid([p.sides], q)) next.push(r);
        }
        if (rest) rest = next;
      }
    }
    if (!rest) return false;
    for (const q of rest) emit(g, added, q, code);
    return true;
  };
  let n = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const A = idx[t], B = idx[t + 1], C = idx[t + 2];
    if (split(A, B, C)) continue;
    idx[n++] = A; idx[n++] = B; idx[n++] = C;
  }
  idx.length = n;
  for (let i = 0; i < added.length; i++) idx.push(added[i]);
}
