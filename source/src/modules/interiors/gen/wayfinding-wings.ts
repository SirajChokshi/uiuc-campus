import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { Grid, clamp, polyArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Plan } from '../plan.ts';

export const WING_COLORS = [0x1f6fb2, 0xd07a1e, 0x23877a, 0x7a4fa3, 0x5d8a2a, 0xb0476f];

export interface Wing {
  key: string;
  name: string;
  color: number;
  at: XZ;
  area: number;
  rooms: number[];
}
export interface Wings {
  list: Wing[];
  of: Int16Array;
  at(x: number, z: number, room?: number): number;
}

const NONE: Wings = { list: [], of: new Int16Array(0), at: () => -1 };

const compass = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
const BEARING: Record<string, number> = { North: WING_COLORS[0], East: WING_COLORS[1], South: WING_COLORS[2], West: WING_COLORS[3], Northeast: WING_COLORS[4], Southwest: WING_COLORS[5], Southeast: WING_COLORS[4], Northwest: WING_COLORS[5], Central: WING_COLORS[4] };

interface Split { name: string; color: number; at: XZ }
type Tree = { leaf: number } | { ax: 0 | 1; v: number; lo: Tree; hi: Tree };
interface Cut { frame: Plan['frame']; tree: Tree; leaves: Split[] }
const seeded = new WeakMap<InteriorLayout, Cut | null>();
const leafAt = (t: Tree, x: number, z: number): number => { while (!('leaf' in t)) t = (t.ax ? z : x) < t.v ? t.lo : t.hi; return t.leaf; };

function cutFor(L: InteriorLayout, frame: Plan['frame']): Cut | null {
  if (seeded.has(L)) return seeded.get(L)!;
  let best: Polygon[] = [], most = 0;
  for (const f of L.floors) {
    const polys = f.rooms.filter((r) => r?.kind !== 'void' && r?.polygon?.[0]?.length > 2).map((r) => r.polygon);
    const a = polys.reduce((s, p) => s + polyArea(p), 0) * (f.level === 0 ? 1.15 : 1);
    if (a > most) { most = a; best = polys; }
  }
  let out: Cut | null = null;
  if (most > 1100) {
    const local = best.map((p) => frame.polyToLocal(p)), box = rectOf(local.flatMap((p) => p[0]));
    const long = Math.max(rw(box), rd(box)), diag = Math.hypot(rw(box), rd(box)), cell = Math.max(2, Math.sqrt((rw(box) * rd(box)) / 8000));
    const g = new Grid(box, cell, 1), m = new Uint8Array(g.n);
    for (const p of local) g.fill(p, (k) => (m[k] = 1));
    const cells: number[] = [];
    for (let k = 0; k < g.n; k++) if (m[k]) cells.push(k);
    const area = cells.length * cell * cell, fill = area / Math.max(1, rw(box) * rd(box));
    if (area > 1000 && long > 40 && !(area < 1800 && Math.min(rw(box), rd(box)) > long * 0.75)) {
      const want = clamp(Math.max(Math.round(area / 2000 + (fill < 0.65 ? 0.6 : 0)), long > 80 ? 3 : 2), 2, 5);
      type Part = { cells: number[]; node: { leaf: number } };
      const root = { leaf: 0 }, parts: Part[] = [{ cells, node: root }];
      let tree: Tree = root;
      const holders: { set: (t: Tree) => void; node: Tree }[] = [{ node: root, set: (t) => (tree = t) }];
      const I = (k: number, ax: 0 | 1) => (ax ? Math.floor(k / g.w) : k % g.w);
      while (parts.length < want) {
        parts.sort((a, b) => b.cells.length - a.cells.length);
        const part = parts[0], set = new Set(part.cells);
        let pick: { ax: 0 | 1; v: number; s: number } | null = null;
        for (const ax of [0, 1] as const) {
          const n = ax ? g.h : g.w, hist = new Int32Array(n + 1), cross = new Int32Array(n + 1), step = ax ? g.w : 1;
          for (const k of part.cells) { hist[I(k, ax)]++; if (set.has(k - step)) cross[I(k, ax)]++; }
          let acc = 0, a0 = -1, a1 = 0;
          for (let v = 0; v < n; v++) if (hist[v]) { if (a0 < 0) a0 = v; a1 = v; }
          const widest = Math.max(...hist);
          if ((a1 - a0) * cell < 36) continue;
          for (let v = a0; v <= a1; v++) {
            const share = acc / part.cells.length;
            acc += hist[v];
            if (share < 0.28 || share > 0.72) continue;
            const s = cross[v] / widest + Math.abs(share - 0.5) * 1.2 - ((a1 - a0) * cell) / 200;
            if (!pick || s < pick.s) pick = { ax, v, s };
          }
        }
        if (!pick) break;
        const { ax, v } = pick, lo = { leaf: 0 }, hi = { leaf: 0 };
        const node = { ax, v: (ax ? g.z0 : g.x0) + v * cell, lo: lo as Tree, hi: hi as Tree };
        holders.find((h) => h.node === part.node)!.set(node);
        holders.push({ node: lo, set: (t) => (node.lo = t) }, { node: hi, set: (t) => (node.hi = t) });
        parts.shift();
        parts.push({ cells: part.cells.filter((k) => I(k, ax) < v), node: lo }, { cells: part.cells.filter((k) => I(k, ax) >= v), node: hi });
      }
      if (parts.length > 1) {
        const mid = (l: number[]): XZ => [l.reduce((s, k) => s + g.cx(k), 0) / l.length, l.reduce((s, k) => s + g.cz(k), 0) / l.length];
        const leaves = name(parts.map((q) => mid(q.cells)), mid(cells), frame.angle, diag);
        parts.forEach((q, n) => (q.node.leaf = n));
        out = { frame, tree, leaves };
      }
    }
  }
  seeded.set(L, out);
  return out;
}

function name(c: XZ[], [mx, mz]: XZ, angle: number, diag: number): Split[] {
  const co = Math.cos(angle), si = Math.sin(angle);
  const want = c.map((p, i) => {
    const dx = p[0] - mx, dz = p[1] - mz, wx = dx * co + dz * si, wz = -dx * si + dz * co;
    return { i, p, r: Math.hypot(dx, dz), b: ((Math.atan2(wx, -wz) * 180) / Math.PI + 360) % 360 };
  }).sort((a, b) => b.r - a.r);
  const used = new Set<string>(), taken = new Set<number>();
  const out: Split[] = [];
  want.forEach((w, n) => {
    let pick = '';
    const [A, B] = want, between = c.length === 3 && n === 2 && (() => {
      const dx = B.p[0] - A.p[0], dz = B.p[1] - A.p[1], l = Math.hypot(dx, dz), t = ((w.p[0] - A.p[0]) * dx + (w.p[1] - A.p[1]) * dz) / (l * l);
      return t > 0.3 && t < 0.7 && Math.abs(((w.p[0] - A.p[0]) * dz - (w.p[1] - A.p[1]) * dx) / l) < l * 0.35;
    })();
    if (between || (c.length >= 4 && n === c.length - 1 && w.r < diag * 0.12)) pick = 'Central';
    else if (c.length <= 3 && n === 1) {
      const dx = w.p[0] - A.p[0], dz = w.p[1] - A.p[1], b = ((Math.atan2(dx * co + dz * si, -(dz * co - dx * si)) * 180) / Math.PI + 360) % 360;
      pick = best(b, used);
    } else if (c.length <= 3 && n === 0) {
      const dx = A.p[0] - B.p[0], dz = A.p[1] - B.p[1];
      pick = best(((Math.atan2(dx * co + dz * si, -(dz * co - dx * si)) * 180) / Math.PI + 360) % 360, used);
    } else pick = best(w.b, used);
    used.add(pick);
    const color = taken.has(BEARING[pick]) ? WING_COLORS.find((q) => !taken.has(q))! : BEARING[pick];
    taken.add(color);
    out[w.i] = { at: w.p, name: `${pick} Wing`, color };
  });
  return out;
}

function best(b: number, used: Set<string>) {
  let pick = '', bs = Infinity;
  compass.forEach((nm, j) => {
    const s = Math.abs(((b - j * 45 + 540) % 360) - 180) + (j % 2 ? 25 : 0);
    if (!used.has(nm) && s < bs) { bs = s; pick = nm; }
  });
  return pick;
}

const span = (r: Rect) => Math.max(rw(r), rd(r));

export function wingsOf(plan: Plan, L: InteriorLayout): Wings {
  const rooms = plan.rooms;
  const cut = cutFor(L, plan.frame), none = { ...NONE, of: new Int16Array(rooms.length).fill(-1) };
  if (!cut) return none;
  const same = cut.frame === plan.frame || (cut.frame.ox === plan.frame.ox && cut.frame.oz === plan.frame.oz && cut.frame.angle === plan.frame.angle);
  const raw = (x: number, z: number) => { if (same) return leafAt(cut.tree, x, z); const q = cut.frame.toLocal(...plan.frame.toWorld(x, z)); return leafAt(cut.tree, q[0], q[1]); };
  const where = rooms.map((r) => raw(...rCenter(r.inner))), area = cut.leaves.map(() => 0);
  rooms.forEach((r, i) => { if (r.kind !== 'reserved') area[where[i]] += r.area; });
  const live = cut.leaves.map((_, i) => i).filter((i) => area[i] > 120).sort((p, q) => cut.leaves[p].name.localeCompare(cut.leaves[q].name));
  if (live.length < 2) return none;
  const c = live.map((i) => plan.frame.toLocal(...cut.frame.toWorld(...cut.leaves[i].at)));
  const map = cut.leaves.map((l, i) => {
    const j = live.indexOf(i);
    if (j >= 0) return j;
    const d = (q: number) => Math.hypot(cut.leaves[q].at[0] - l.at[0], cut.leaves[q].at[1] - l.at[1]);
    return live.map((q, n) => [d(q), n]).sort((p, q) => p[0] - q[0])[0][1];
  });
  const split = rooms.map((r) => isCirculation(r.kind) && span(r.box) > 24);
  const list: Wing[] = live.map((i, j) => ({ key: cut.leaves[i].name, name: cut.leaves[i].name, color: cut.leaves[i].color, at: c[j], area: 0, rooms: [] }));
  const of = Int16Array.from(where, (q) => map[q]);
  rooms.forEach((r, i) => { list[of[i]].rooms.push(i); list[of[i]].area += r.area; });
  return { list, of, at: (x, z, room = plan.roomAt(x, z)) => (room >= 0 && !split[room] ? of[room] : map[raw(x, z)]) };
}
