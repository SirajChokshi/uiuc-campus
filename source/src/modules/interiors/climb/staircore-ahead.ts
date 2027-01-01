import type { XZ } from '../../../core/data.ts';
import { rd, rw, segDist } from '../geom.ts';
import type { Seam, Sheet } from './beside-sheet.ts';

const AHEAD = 5, PAST = 1.5;
const MOST = 9;
const NARROW = 1.2;

export interface AheadWay { a: number; b: number; at: XZ; n: XZ; w: number; kind: 'door' | 'open'; h?: number }
export interface AheadFloor {
  S: Sheet;
  ways: AheadWay[];
  hall(l: number): boolean;
  gives(l: number): boolean;
  spare(k: number): boolean;
  pinned(k: number): boolean;
  cells(l: number): number[];
  least(l: number): [number, number];
  side(at: XZ, n: XZ, sg: number): number;
  door(s: Seam, near?: XZ): AheadWay;
  refresh(): void;
}
export interface AheadDoor { at: XZ; e: number; width: number; landing: number; lot: number; cells: number[] }

export function carryOn(F: AheadFloor, d: AheadDoor): Set<number> {
  const { S } = F, o = S.N[d.e], ax = d.e >> 1, sg = d.e & 1 ? -1 : 1;
  const ahead = (k: number) => (ax ? S.cz(k) - d.at[1] : S.cx(k) - d.at[0]) * sg;
  const off = (k: number) => (ax ? S.cx(k) - d.at[0] : S.cz(k) - d.at[1]);
  const joined = new Set([d.lot]);
  for (const w of F.ways) if (w.kind === 'open' && F.hall(w.a) && F.hall(w.b) && (w.a === d.lot || w.b === d.lot)) joined.add(w.a === d.lot ? w.b : w.a);
  const open = (k: number) => joined.has(S.lab[k]);
  const start = d.cells.slice().sort((a, b) => Math.abs(off(a)) - Math.abs(off(b)) || ahead(a) - ahead(b))[0];
  if (start === undefined) return new Set();
  const half = Math.max(0.75, d.width / 2), row: number[] = [start];
  for (const q of [S.N[(1 - ax) * 2], S.N[(1 - ax) * 2 + 1]]) for (let k = start + q; Math.abs(off(k)) <= half && k > 0 && k < S.n; k += q) row.push(k);

  let front = row.slice();
  while (open(front[0] + o) && ahead(front[0]) < MOST) front = front.map((k) => k + o);
  const want = Math.max(AHEAD, d.landing + PAST);
  if (!open(start) || ahead(front[0]) + S.along(front[0], d.e) / 2 >= want) return new Set();

  const lab0 = S.lab.slice(), ways0 = F.ways.slice(), before = reached(F, d.lot);
  const had = new Map<number, { area: number; thick: number }>();
  const changed = new Set<number>();
  let kept = { lab: lab0, ways: ways0, changed: new Set<number>(), idle: true };
  let taken = 0;

  const tryRow = (next: number[]) => {
    const touched = new Set<number>(), lent = new Set<number>(), free = next.filter((k) => {
      const l = S.lab[k];
      if (open(k)) return true;
      if (F.pinned(k)) return false;
      return l < 0 ? F.spare(k) : F.gives(l);
    });
    if (!free.includes(next[0]) || !open(front[0])) return false;
    const run = free.filter((k) => {
      const s = off(k), lo = Math.min(s, off(next[0])), hi = Math.max(s, off(next[0]));
      return open(k - o) && next.every((m) => off(m) < lo || off(m) > hi || (free.includes(m) && open(m - o)));
    });
    if (run.reduce((s, k) => s + S.across(k, d.e), 0) < NARROW) return false;
    for (const k of run) {
      const l = S.lab[k];
      if (open(k)) continue;
      if (l >= 0) {
        if (!had.has(l)) { const c = F.cells(l), r = S.inner(c, 1.5); had.set(l, { area: S.sum(c), thick: Math.min(rw(r), rd(r)) }); }
        touched.add(l);
      }
      S.lab[k] = d.lot;
    }
    for (const l of touched) {
      const rest = F.cells(l).filter((k) => S.lab[k] === l), g = S.groups((k) => S.lab[k], (m) => m === l, rest).list.sort((a, b) => b.area - a.area);
      if (!g.length) return false;
      for (const q of g.slice(1)) {
        if (q.area > 1.5 || q.cells.some((k) => F.pinned(k))) return false;
        for (const k of q.cells) S.lab[k] = d.lot;
      }
      const slivers = g[0].cells.filter((k) => S.run(k, (1 - ax) * 2, 1.2) < 1 && !F.pinned(k) && Math.abs(ahead(k) - ahead(next[0])) < 0.01 && Math.abs(off(k)) < half + 1.2);
      for (const k of slivers) S.lab[k] = d.lot;
      const left = g[0].cells.filter((k) => S.lab[k] === l);
      if (!left.length || S.groups((k) => S.lab[k], (m) => m === l, left).list.length !== 1) return false;
      const [area, thick] = F.least(l), was = had.get(l)!;
      const sound = () => { const r = S.inner(left, 1.5), sum = S.sum(left); return sum >= Math.max(area, was.area * 0.6) && Math.min(rw(r), rd(r)) >= Math.min(thick, was.thick - 0.01); };
      if (sound()) continue;
      const donor = lend(F, l, left, was.area - S.sum(left), had, touched, d.lot, sound);
      if (donor < 0) return false;
      lent.add(donor);
    }
    for (const k of run) for (const q of [S.N[(1 - ax) * 2], S.N[(1 - ax) * 2 + 1]]) {
      const scrap: number[] = [];
      let m = k + q, w = 0;
      for (; w < 2 && S.lab[m] < 0 && F.spare(m) && !F.pinned(m); m += q) { scrap.push(m); w += S.along(m, d.e ^ 2); }
      if (scrap.length && w < 2) for (const c of scrap) S.lab[c] = d.lot;
    }
    F.refresh();
    const all = new Set([...touched, ...lent, ...changed, d.lot]);
    mendWays(F, all, d.lot);
    const now = reached(F, d.lot);
    for (const l of before) if (!now.has(l)) return false;
    for (const l of all) changed.add(l);
    return true;
  };

  for (;;) {
    const end = ahead(front[0]) + S.along(front[0], d.e) / 2;
    if (end >= MOST) break;
    const next = front.map((k) => k + o);
    if (open(next[0]) || (end >= want && !meets(F, next, o, MOST - end, open))) break;
    const idle = next.every((k) => open(k) || (S.lab[k] < 0 && F.spare(k)));
    const lab = S.lab.slice(), ways = F.ways.slice(), was = new Set(changed);
    if (!tryRow(next)) {
      S.lab.set(lab); F.ways.splice(0, F.ways.length, ...ways);
      changed.clear(); for (const l of was) changed.add(l);
      F.refresh();
      break;
    }
    taken++;
    front = next;
    const met = open(next[0] + o);
    if (end < want || met || (idle && kept.idle)) kept = { lab: S.lab.slice(), ways: F.ways.slice(), changed: new Set(changed), idle: true };
    else kept.idle = false;
    if (met) break;
  }
  if (!taken) return new Set();
  S.lab.set(kept.lab); F.ways.splice(0, F.ways.length, ...kept.ways);
  F.refresh();
  return kept.changed;
}

function lend(F: AheadFloor, l: number, left: number[], need: number, had: Map<number, { area: number; thick: number }>, busy: Set<number>, hall: number, sound: () => boolean) {
  const { S } = F, B = S.border(left);
  const donors = [...B].filter(([m, len]) => m >= 0 && m !== hall && !busy.has(m) && len >= 1 && F.gives(m) && !F.hall(m) && S.sum(F.cells(m)) > 3 * need + 12).sort((a, b) => S.sum(F.cells(b[0])) - S.sum(F.cells(a[0])));
  for (const [m] of donors) {
    const cells = F.cells(m).slice(), was = S.inner(cells, 1.5), total = S.sum(cells);
    const pull = [0, 0, 0, 0];
    for (const k of left) for (let e = 0; e < 4; e++) if (S.lab[k + S.N[e]] === m) pull[e] += S.across(k, e);
    const e = pull.indexOf(Math.max(...pull)), o = S.N[e];
    const moved: number[] = [];
    const sg = e & 1 ? -1 : 1, far = (k: number) => (e < 2 ? S.cx(k) : S.cz(k)) * sg, side = (k: number) => (e < 2 ? S.cz(k) : S.cx(k));
    const rim = left.filter((k) => S.lab[k + o] === m), lo = Math.min(...rim.map(side)), hi = Math.max(...rim.map(side));
    const edge = cells.filter((k) => S.lab[k] === m && !F.pinned(k) && side(k) >= lo && side(k) <= hi).sort((u, v) => far(u) - far(v));
    let got = 0;
    for (let i = 0; i < edge.length && got < need;) {
      const line = far(edge[i]);
      for (; i < edge.length && far(edge[i]) === line; i++) {
        const k = edge[i];
        if (S.lab[k - o] !== l) continue;
        S.lab[k] = l; moved.push(k); got += S.size[k];
      }
    }
    const rest = cells.filter((k) => S.lab[k] === m), r = S.inner(rest, 1.5), n = left.length;
    left.push(...moved);
    const ok = got > 0 && total - got > total * 0.75 && S.groups((k) => S.lab[k], (q) => q === m, rest).list.length === 1 && Math.min(rw(r), rd(r)) >= Math.min(3, rw(was), rd(was)) && sound();
    if (ok) {
      had.set(m, had.get(m) ?? { area: total, thick: Math.min(rw(was), rd(was)) });
      F.refresh();
      return m;
    }
    left.length = n;
    for (const k of moved) S.lab[k] = m;
  }
  return -1;
}

function meets(F: AheadFloor, next: number[], o: number, most: number, open: (k: number) => boolean) {
  const { S } = F, e = S.N.indexOf(o);
  let k = next[0];
  for (let s = 0; s < most; s += S.along(k, e), k += o) {
    if (open(k)) return true;
    const l = S.lab[k];
    if (F.pinned(k) || (l < 0 ? !F.spare(k) : !F.gives(l))) return false;
  }
  return false;
}

function mendWays(F: AheadFloor, lots: Set<number>, hall: number) {
  const { S } = F, same = (a: number, b: number, u: number, v: number) => (a === u && b === v) || (a === v && b === u);
  const seams = S.seams((a, b) => lots.has(a) || lots.has(b), 0.5).filter((s) => s.len >= 1.1);
  const stands = (w: AheadWay) => [-0.4, 0, 0.4].every((s) => {
    const p: XZ = [w.at[0] - w.n[1] * s * w.w, w.at[1] + w.n[0] * s * w.w];
    return F.side(p, w.n, 1) === w.a && F.side(p, w.n, -1) === w.b;
  });
  const lost: AheadWay[] = [], keep = F.ways.filter((w) => {
    if (!lots.has(w.a) && !lots.has(w.b)) return true;
    if (stands(w)) return true;
    lost.push(w);
    return false;
  });
  const paired = (a: number, b: number) => keep.some((w) => same(a, b, w.a, w.b));
  for (const w of lost) {
    const s = seams.filter((q) => same(q.a, q.b, w.a, w.b)).sort((p, q) => segDist(w.at[0], w.at[1], p.p, p.q).d - segDist(w.at[0], w.at[1], q.p, q.q).d)[0];
    if (s) { keep.push(F.door(s, w.at)); continue; }
    const other = w.a === hall ? w.b : w.b === hall ? w.a : lots.has(w.a) ? w.b : w.a;
    const t = seams.filter((q) => same(q.a, q.b, hall, other)).sort((p, q) => q.len - p.len)[0];
    if (!paired(hall, other) && t) keep.push(F.door(t, w.at));
  }
  for (const s of seams) if ((s.a === hall || s.b === hall) && F.hall(s.a) && F.hall(s.b) && !paired(s.a, s.b)) keep.push(F.door(s));
  for (const l of lots) if (l !== hall && !paired(l, hall)) {
    const s = seams.filter((q) => same(q.a, q.b, hall, l)).sort((p, q) => q.len - p.len)[0];
    if (s && s.len >= 1.4) keep.push(F.door(s));
  }
  F.ways.splice(0, F.ways.length, ...keep);
}

function reached(F: AheadFloor, from: number) {
  const seen = new Set([from]), todo = [from];
  while (todo.length) {
    const l = todo.pop()!;
    for (const w of F.ways) {
      const m = w.a === l ? w.b : w.b === l ? w.a : -1;
      if (m >= 0 && !seen.has(m)) { seen.add(m); todo.push(m); }
    }
  }
  return seen;
}
