
import type { Bounds, WorldData, XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import { EASE, FRONT_Y, sectAt, type Paving, type Sect } from '../../fronts.ts';
import type { Patch } from '../../grounds.ts';
import { CURB_H, CURB_W, ROAD_Y } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { surf, type Surf } from '../../surfaces.ts';
import { Grid, PolyIndex, area, bbox, cellKey, inPoly, inRing, lerp } from '../../util.ts';

export const WALK = 0, BRICK = 1, GREY = 2, SLAB = 3, ASPHALT = 4, CONCRETE = 5;
export const LEVEL = 0, CURB = 1, FREE = 2;

export type Fill = [building: string, look: number, x: number, z: number, nx: number, nz: number, ribs: number[], lean?: [number, number]];
export type Under = [building: string, look: number, ring: number[]];
export interface FillPlan { fills: Fill[]; under: Under[] }
export type WithFills = WorldData & { wallFills?: FillPlan };

export const FILL_ID = 'wallfill:';
const LOOKS: Surf[] = [surf('sidewalk'), surf('pavers'), surf('pavers_grey'), surf('sidewalk'), surf('asphalt', 'asphalt', 0xf0f0f0), surf('concrete')];
const LIFT = 0.016, PRI = 5.7;
const TUCK = 0.5, OVER = 0.25;

export const spot = (f: Fill, u: number, v: number): XZ => [f[2] - f[5] * u + f[4] * v, f[3] + f[4] * u + f[5] * v];
export const pairs = (r: number[]): XZ[] => { const out: XZ[] = []; for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]]); return out; };

const outer = (f: Fill, r: number[], i: number, lean: number, more = 0): XZ => {
  const d = r[i + 1], k = (d + more) / Math.max(d, 0.1);
  return spot(f, r[i] + lean * k, d + more);
};
function ringOf(f: Fill, r: number[], back: number, over: number, lean: [number, number] = [0, 0]): XZ[] {
  const a: XZ[] = [], b: XZ[] = [];
  for (let i = 0; i < r.length; i += 3) { a.push(spot(f, r[i], -back)); b.push(outer(f, r, i, i === 0 ? lean[0] : i === r.length - 3 ? lean[1] : 0, over)); }
  return [...a, ...b.reverse()];
}
export const fillRing = (f: Fill) => ringOf(f, f[6], 0, 0, f[7]);

export interface Laid { foot?: [XZ, XZ]; nx: number; nz: number; deep: number }
const laid = new WeakMap<Model, { by: Map<Zone, Laid>; grid: Grid<Zone> }>();
export const fillOf = (M: Model, z: Zone) => laid.get(M)?.by.get(z);
export function onFill(M: Model, x: number, z: number) {
  const l = laid.get(M)?.grid.at(x, z);
  if (l) for (let i = 0; i < l.length; i++) { const q = l[i], b = q.b; if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inRing(q.poly[0], x, z)) return true; }
  return false;
}

const meets = (a: Bounds, b: Bounds) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

export function layFills(M: Model, plan: FillPlan | undefined) {
  if (!plan || !(plan.fills.length || plan.under.length)) return;
  const kept = new Grid<{ r: XZ[][]; b: Bounds }>(32);
  for (const q of M.patches) if (!q.id.startsWith('front:') && !(q.clear && q.surface)) { const b = bbox(q.polygon[0]); kept.addB({ r: q.polygon, b }, b); }
  const asked = M.input.frontage ?? {};
  const taken = (x: number, z: number) => {
    const q = M.zones.at(x, z);
    if (q && (q.patch ? !q.front : q.water || q.pri >= 3)) return true;
    for (const k of kept.at(x, z)) if (x > k.b.minX && x < k.b.maxX && z > k.b.minZ && z < k.b.maxZ && inPoly(k.r, x, z)) return true;
    return !!M.cuts?.any && M.cuts.probe(x, z);
  };
  const L = { by: new Map<Zone, Laid>(), grid: new Grid<Zone>(16) }, raised: Zone[] = [], flat: Zone[] = [];
  const zone = (id: string, ring: XZ[], s: Surf, ux: number, uz: number, front?: Paving): Zone => {
    const poly = [ring], b = bbox(ring), half = Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
    const patch: Patch = { id: FILL_ID + id, polygon: poly, clear: true, border: 0, order: 0, ...(front ? { trees: true } : { surface: s.key }) };
    const z: Zone = { a: { id: `patch:${patch.id}`, kind: 'plaza', polygon: poly, tags: { surface: s.key } }, poly, b, size: Math.abs(area(ring)), s, pri: front ? 6.5 : PRI, lift: front ? FRONT_Y : LIFT,
      water: false, level: NaN, hard: true, sport: '', patch, box: { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, ux, uz, hl: half, hw: half } };
    if (front) z.front = front;
    if (ring.length > 24) z.index = new PolyIndex(poly, b.minZ, b.maxZ);
    return z;
  };

  plan.fills.forEach((f, n) => {
    const [id, look, x, zz, nx, nz, r, lean] = f;
    if (asked[id] === 'lawn' || asked[id] === 'verge') return;
    const up = look < SLAB;
    const free = (u: number, d: number, edge: number) => (edge === FREE ? [0.25] : [0.3, 0.7]).every((k) => {
      const [px, pz] = spot(f, u, Math.max(Math.min(d * k, d - 0.1), Math.min(0.1, d / 2)));
      return !taken(px, pz) && !(up && M.fronts.lift(px, pz) >= 0);
    });
    let run: number[] = [], part = 0;
    const flush = () => {
      const len = run.length ? run[run.length - 3] - run[0] : 0;
      if (len >= 0.8) {
        const name = `${id}:${n}:${part++}`;
        const tilt: [number, number] = [lean && run[0] === r[0] ? lean[0] : 0, lean && run[run.length - 3] === r[r.length - 3] ? lean[1] : 0];
        if (up) {
          const ribs: Sect[] = [];
          for (let i = 0; i < run.length; i += 3) {
            const sh = i === 0 ? tilt[0] : i === run.length - 3 ? tilt[1] : 0, d = Math.hypot(run[i + 1], sh), [px, pz] = outer(f, run, i, sh), curb = run[i + 2] === CURB;
            const [fx, fz] = spot(f, run[i], 0), sx = sh ? (fx - px) / d : -nx, sz = sh ? (fz - pz) / d : -nz;
            ribs.push({ x: px, z: pz, nx: sx, nz: sz, d, len: d + TUCK, top: curb ? ROAD_Y + CURB_H : FRONT_Y, ease: curb ? Math.min(EASE, d) : 0, back: curb ? 0.5 : run[i + 2] === FREE ? 0 : OVER, ...(curb ? { lip: { w: CURB_W, nx: sx, nz: sz } } : {}) });
          }
          const ring = [...ribs.map((q) => sectAt(q, -q.back)), ...ribs.map((q) => sectAt(q, q.len)).reverse()];
          raised.push(zone(name, ring, LOOKS[look], -nz, nx, { ribs, s: LOOKS[look], ring, ux: -nz, uz: nx, ox: x, oz: zz, open: [true, true] }));
        } else {
          let deep = Infinity;
          for (let i = 1; i < run.length; i += 3) deep = Math.min(deep, run[i]);
          const q = zone(name, ringOf(f, run, TUCK, OVER, tilt), LOOKS[look], -nz, nx);
          L.by.set(q, { foot: [spot(f, run[0], 0), spot(f, run[run.length - 3], 0)], nx, nz, deep });
          flat.push(q);
        }
      }
      run = [];
    };
    for (let i = 0; i + 3 < r.length; i += 3) {
      const u0 = r[i], u1 = r[i + 3], d0 = r[i + 1], d1 = r[i + 4], k = Math.max(1, Math.ceil((u1 - u0) / 1));
      for (let j = 0; j < k; j++) {
        const t0 = j / k, t1 = (j + 1) / k, tm = (t0 + t1) / 2;
        if (!free(lerp(u0, u1, tm), lerp(d0, d1, tm), r[i + 5])) { flush(); continue; }
        if (!run.length) run.push(lerp(u0, u1, t0), lerp(d0, d1, t0), r[i + 2]);
        else run.length -= 3 * (j ? 1 : 0);
        run.push(lerp(u0, u1, t1), lerp(d0, d1, t1), r[i + 5]);
      }
    }
    flush();
  });
  for (const [id, look, r] of plan.under) {
    const ring = pairs(r), b = bbox(ring);
    let all = 0, hit = 0;
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
      const x = lerp(b.minX, b.maxX, (i + 0.5) / 6), z = lerp(b.minZ, b.maxZ, (j + 0.5) / 6);
      if (!inRing(ring, x, z)) continue;
      all++;
      const q = M.zones.at(x, z);
      if (q?.patch && !q.front || kept.at(x, z).some((k) => inPoly(k.r, x, z))) hit++;
    }
    if (hit > all * 0.2) continue;
    const l = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]) || 1;
    const q = zone(id, ring, LOOKS[look], (ring[1][0] - ring[0][0]) / l, (ring[1][1] - ring[0][1]) / l);
    L.by.set(q, { nx: 0, nz: 0, deep: 0 });
    flat.push(q);
  }
  if (!raised.length && !flat.length) return;

  const mine = new Grid<Zone>(32), every = new Grid<Zone>(32), seated: [{ x: number; y: number; z: number }, number][] = [];
  for (const q of raised) mine.addB(q, q.b);
  for (const q of [...raised, ...flat]) every.addB(q, q.b);
  for (const q of flat) if (q.s !== LOOKS[SLAB] || L.by.get(q)!.deep < 2.5) L.grid.addB(q, q.b);
  laid.set(M, L);
  for (const it of [...M.F.items, ...M.F.poles, ...M.F.peds]) if (every.at(it.x, it.z).some((q) => inRing(q.poly[0], it.x, it.z))) seated.push([it, M.ground(it.x, it.z, -1e9).y]);
  const G = M.zones.grid;
  for (const q of flat) {
    M.zones.list.push(q); M.patches.push(q.patch!);
    for (let a = Math.floor(q.b.minX / G.size); a <= Math.floor(q.b.maxX / G.size); a++) for (let e = Math.floor(q.b.minZ / G.size); e <= Math.floor(q.b.maxZ / G.size); e++) {
      const k = cellKey(a, e), cell = G.cells.get(k) ?? G.cells.set(k, []).get(k)!;
      let at = cell.length;
      while (at > 0 && cell[at - 1].pri >= 6) at--;
      cell.splice(at, 0, q);
    }
  }
  for (const q of raised) { M.fronts.add(q.front!); M.zones.list.push(q); G.addB(q, q.b); M.patches.push(q.patch!); }
  for (const [it, y] of seated) it.y += M.ground(it.x, it.z, -1e9).y - y;
  if (!raised.length) return;
  for (const st of M.L.streets) {
    const e = st.e, whole = st.vis;
    if (e.cls !== 'walk' || !whole?.length || st.prof || e.kind === 'steps' || e.bridge || (e.kind === 'cycleway' && st.s.key === 'asphalt')) continue;
    const bb = bbox(e.line.p);
    if (!mine.box(bb.minX, bb.minZ, bb.maxX, bb.maxZ).some((q) => meets(q.b, bb))) continue;
    const keep = Math.min(e.hw * 0.6, 1), under = (s: number) => [-keep, 0, keep].every((o) => { const [x, z] = e.line.pt(s, o); return M.fronts.lift(x, z) >= 0; });
    const now = whole.flatMap(([a, b]): [number, number][] => {
      const out: [number, number][] = [], n = Math.max(1, Math.ceil((b - a) / 0.75));
      let from = a, prev = a, was = under(a);
      for (let i = 1; i <= n; i++) {
        const s = lerp(a, b, i / n), on = under(s);
        if (on !== was) {
          let lo = prev, hi = s;
          for (let k = 0; k < 5; k++) { const m = (lo + hi) / 2; if (under(m) === was) lo = m; else hi = m; }
          if (on) { if (hi - from > 0.3) out.push([from, hi]); } else from = lo;
          was = on;
        }
        prev = s;
      }
      if (!was && (b - from > 0.3 || from === a)) out.push([from, b]);
      return out;
    });
    if (now.length === whole.length && now.every((v, i) => v[0] === whole[i][0] && v[1] === whole[i][1])) continue;
    if (!M.fronts.hidden.has(st)) M.fronts.hidden.set(st, whole);
    st.vis = now;
  }
}
