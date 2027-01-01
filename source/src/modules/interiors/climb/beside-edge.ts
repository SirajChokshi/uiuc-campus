import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { edgeDist, inPoly, inRect, overlaps, polyArea, rectOf, type Frame2, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import type { Plan, Wall } from '../plan.ts';
import { fittedOf } from './beside-plan.ts';
import { coredOf, endsOn } from './staircore-plan.ts';
import { without } from './tall-plan.ts';
import { landOf } from './walkstair-fit.ts';
import { wellsOn } from './walkstair-plan.ts';

const OUTER = 0.3, INNER = 0.1;
const SHARE = 0.4;
const SPLIT = 1.5;

const boxes = new WeakMap<Polygon[], Rect[]>();
const boxOf = (list: Polygon[]) => { let b = boxes.get(list); if (!b) boxes.set(list, (b = list.map((p) => rectOf(p[0])))); return b; };
const inside = (list: Polygon[], x: number, z: number) => { const b = boxOf(list); return list.some((p, i) => inRect(b[i], x, z) && inPoly(p, x, z)); };
const square = ([x, z]: XZ, r: number): XZ[] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];

const strip = (at: XZ, n: XZ, from: number, to: number, half: number): XZ[] => {
  const q = (a: number, s: number): XZ => [at[0] + n[0] * a - n[1] * s, at[1] + n[1] * a + n[0] * s];
  return [q(from, -half), q(to, -half), q(to, half), q(from, half)];
};

export function waysIn(f: InteriorFloor): Polygon[] {
  const m = fittedOf(f), own = m?.outlines ?? [];
  return [
    ...wellsOn(f).flatMap((w) => [w.well, landOf(w), strip(w.at, w.n, -0.3, 0.5, w.width / 2 + 0.1)]),
    ...(coredOf(f)?.doors ?? []).map((d) => strip(d.at, d.n, -0.3, Math.max(1, Math.hypot(d.stand[0] - d.at[0], d.stand[1] - d.at[1]) + 0.3), d.width / 2 + 0.1)),
    ...(m?.landings ?? []).filter((p) => inside(own, ...p)).map((p) => square(p, 0.6)),
    ...(m?.exits ?? []).map((p) => square(p, 1)),
  ].map((r) => [r]).concat(endsOn(f).map((e) => e.outline));
}

const keptIn = new WeakSet<Polygon>();

export function edgeBeside(f: InteriorFloor, polys: Polygon[], frame: Frame2, skip: (i: number) => boolean): Polygon[] {
  const own = fittedOf(f)?.outlines;
  if (!own?.length) return polys;
  const cut = own.map((p) => frame.polyToLocal(p)), b = boxOf(cut), open = waysIn(f).map((r) => frame.polyToLocal(r));
  const links = f.links ?? [], doors = f.openings.filter((o) => o.kind === 'door' || o.kind === 'open' || o.kind === 'exit').map((o) => frame.toLocal(...o.at));
  const holds = (q: Polygon) => links.some((l) => inPoly(q, ...frame.toLocal(...l.at))) || (fittedOf(f)?.landings ?? []).some((l) => inPoly(q, ...frame.toLocal(...l)));
  return polys.map((poly, i) => {
    if (skip(i)) return poly;
    const box = rectOf(poly[0]), near = cut.filter((_, k) => overlaps(b[k], box));
    if (!near.length) return poly;
    const left = without(poly, near, open.filter((q) => overlaps(rectOf(q[0]), box))).sort((p, q) => polyArea(q) - polyArea(p));
    if (left.length === 1 && left[0] === poly) return poly;
    const all = polyArea(poly), got = left.length ? polyArea(left[0]) : 0, rest = left.slice(1);
    if (got > 0 && all - got < 0.002) return poly;
    const lost = rest.some((q) => polyArea(q) > SPLIT || holds(q) || (polyArea(q) > 0.3 && doors.some((d) => edgeDist(q, ...d) < 0.3) && !doors.some((d) => edgeDist(left[0], ...d) < 0.3)));
    if (!got || all - got > all * SHARE || lost) { keptIn.add(poly); return poly; }
    return left[0];
  });
}

const local = new WeakMap<Plan, Polygon[]>();
const authoredIn = (p: Plan) => {
  let l = local.get(p);
  if (!l) local.set(p, (l = (fittedOf(p.floor)?.outlines ?? []).map((q) => p.frame.polyToLocal(q))));
  return l;
};

export function facesAuthored(p: Plan, w: Wall) {
  const list = authoredIn(p);
  if (!list.length || (w.left >= 0 && w.right >= 0)) return false;
  const sg = w.left < 0 ? 1 : -1, n = Math.max(2, Math.ceil(w.len / 0.5));
  for (let i = 0; i < n; i++) {
    const t = (w.len * (i + 0.5)) / n;
    for (const d of [0.05, OUTER * 0.5, OUTER]) {
      const x = w.a[0] + w.dx * t - w.dz * d * sg, z = w.a[1] + w.dz * t + w.dx * d * sg;
      if (inside(list, x, z)) return true;
    }
  }
  return false;
}

export function outerDepth(p: Plan, w: Wall): [number, number] {
  if (facesAuthored(p, w)) return w.left < 0 ? [-INNER, 0] : [0, INNER];
  return w.left < 0 ? [0, OUTER] : [-OUTER, 0];
}

export function blindBeside(p: Plan) {
  const list = authoredIn(p);
  if (!list.length) return;
  const shut = new Set([...p.windows, ...p.rooms.flatMap((r) => r.windows)].filter((d) => d.b < 0 && looksIn(list, d.at, d.n, d.w)));
  for (const d of shut) {
    const t = (d.at[0] - d.wall.a[0]) * d.wall.dx + (d.at[1] - d.wall.a[1]) * d.wall.dz;
    d.wall.cuts = d.wall.cuts.filter((c) => !(c.kind === d.kind && t >= c.t0 - 0.01 && t <= c.t1 + 0.01));
  }
  if (shut.size) {
    p.windows = p.windows.filter((d) => !shut.has(d));
    for (const r of p.rooms) r.windows = r.windows.filter((d) => !shut.has(d));
  }
  for (const w of p.walls) {
    if ((w.left >= 0 && w.right >= 0) || !w.cuts.some((c) => c.kind === 'window')) continue;
    const sg = w.left >= 0 ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg];
    w.cuts = w.cuts.filter((c) => c.kind !== 'window' || !looksIn(list, [w.a[0] + w.dx * (c.t0 + c.t1) / 2, w.a[1] + w.dz * (c.t0 + c.t1) / 2], n, c.t1 - c.t0));
  }
}

function looksIn(list: Polygon[], at: XZ, n: XZ, w: number) {
  return [-0.5, -0.25, 0, 0.25, 0.5].some((s) => [0.05, 0.2, 0.4, 1].some((t) => {
    const x = at[0] - n[0] * t + n[1] * w * s, z = at[1] - n[1] * t - n[0] * w * s;
    return inside(list, x, z) || list.some((q) => edgeDist(q, x, z) < 0.1);
  }));
}

export const windowBeside = (p: Plan, at: XZ, n: XZ, w: number) => { const list = authoredIn(p); return list.length > 0 && looksIn(list, at, n, w); };

export function edgeOf(p: Plan): { own: Polygon[]; open: Polygon[] } | null {
  const own = authoredIn(p);
  if (!own.length) return null;
  return { own, open: [...waysIn(p.floor).map((q) => p.frame.polyToLocal(q)), ...p.rooms.filter((r) => keptIn.has(r.poly)).map((r) => r.poly)] };
}

export function openOnward(p: Plan) {
  const onward = fittedOf(p.floor)?.onward;
  if (!onward?.length) return;
  const pair = (a: number, b: number) => {
    const A = p.rooms[a], B = p.rooms[b];
    if (!A || !B || !isCirculation(A.kind) || !isCirculation(B.kind) || A.src.unit || B.src.unit) return false;
    return (onward.includes(A.src.id) || onward.includes(B.src.id)) && p.doors.some((d) => d.kind === 'open' && ((d.a === a && d.b === b) || (d.a === b && d.b === a)));
  };
  for (const w of p.walls) {
    if (!pair(w.left, w.right)) continue;
    const h = Math.min(p.rooms[w.left].h, p.rooms[w.right].h), c = w.cuts.find((q) => q.kind === 'open');
    w.cuts = [{ t0: 0, t1: w.len, y0: 0, y1: h, kind: 'open' }];
    if (c) continue;
    p.doors.push({ at: [w.a[0] + w.dx * w.len / 2, w.a[1] + w.dz * w.len / 2], n: [-w.dz, w.dx], w: w.len, h, kind: 'open', a: w.left, b: w.right, wall: w, gap: w.gap ?? 0 });
    p.rooms[w.left].doors.push(p.doors.at(-1)!);
    p.rooms[w.right].doors.push(p.doors.at(-1)!);
  }
}
