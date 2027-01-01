import { edgeDist, inPoly, inRect, rectOf } from '../geom.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { PRoom } from '../plan.ts';
import type { FloorFit } from './beside-floor.ts';
import { SCRAP, TAKEN, type Sheet } from './beside-sheet.ts';
import { clearances, search } from './beside-ways.ts';

const UNFIT = new Set<Kind>(['stairs', 'elevator', 'reserved', 'gym', 'theater', 'lecture', 'worship', 'ballroom', 'stands', 'garage']);
const LEAST = 8, WIDE = 1.8, ARM = 1.5, WAY = 1.2, NECK = 0.9;
const AHEAD = 9;
const SMALL = 40;

const ordinary = (r: PRoom, k: Kind) => !isCirculation(k) && !UNFIT.has(k) && r.src.kind !== 'stage' && r.src.kind !== 'pool' && !r.src.home;
const replaced = (F: FloorFit, r: PRoom) => F.C.twins.has(r.src.id) || !!F.C.copied?.has(r.src.id);
const DEAD = new Set<Kind>(['elevator', 'restroom', 'bathroom', 'reserved', 'stands']);

function ahead(F: FloorFit) {
  const { S } = F, out = new Uint8Array(S.n);
  for (const d of F.C.cores?.doors ?? []) {
    const [x, z] = F.local(d.at), [u, v] = F.local([d.at[0] + d.n[0], d.at[1] + d.n[1]]), h = Math.max(1.2, d.width / 2 + 0.3);
    const far = Math.max(AHEAD, (d.landing ?? 0) + 2);
    if (Math.abs(u - x) > Math.abs(v - z)) S.each({ x0: Math.min(x, x + Math.sign(u - x) * far), x1: Math.max(x, x + Math.sign(u - x) * far), z0: z - h, z1: z + h }, (k) => { out[k] = 1; });
    else S.each({ x0: x - h, x1: x + h, z0: Math.min(z, z + Math.sign(v - z) * far), z1: Math.max(z, z + Math.sign(v - z) * far) }, (k) => { out[k] = 1; });
  }
  return out;
}

export function keepsPiece(F: FloorFit, r: PRoom | null, k: Kind, area: number, wide: number, cells: number[]) {
  if (!r || !ordinary(r, k) || replaced(F, r) || area < LEAST || wide < WIDE) return false;
  const way = ahead(F);
  return !cells.some((c) => way[c]);
}

const cutOff = new WeakMap<FloorFit, Uint8Array>();

export function noteCutOff(F: FloorFit, P: ReturnType<FloorFit['parts']>, served: Set<number>) {
  const out = new Uint8Array(F.S.n);
  P.lots.forEach((ls, g) => { if (!served.has(g) && F.worth(ls) >= SMALL) for (const l of ls) for (const k of F.lots[l].cells) out[k] = 1; });
  cutOff.set(F, out);
}

function largest(S: Sheet, cells: number[], lab: Int32Array, l: number) {
  const runs = S.runs(lab), width = (k: number) => Math.min(runs[0][k], runs[1][k]);
  const good = cells.filter((k) => width(k) >= NECK), ok = new Set(good);
  const list = S.groups((k) => (ok.has(k) ? l : -1), undefined, good).list.sort((m, n) => n.area - m.area);
  return list.find((g) => g.area >= LEAST && S.widest(g.cells) >= WIDE && S.sum(g.cells.filter((k) => width(k) >= ARM)) >= LEAST / 2 && S.sum(g.cells.filter((k) => width(k) >= WAY)) >= g.area * 0.7)?.cells ?? null;
}

export function restorePieces(F: FloorFit) {
  const { S, A } = F;
  const held = [...F.C.held, ...(F.C.outlines ?? [])].map((p) => ({ p, b: rectOf(p[0]) }));
  const outside = (k: number) => {
    const [u, v] = S.pt(k), w = S.w(k) / 2, h = S.h(k) / 2, e = Math.max(w, h) * 1.5, [x, z] = F.world([u, v]);
    const near = held.filter(({ b }) => inRect(b, x, z, e));
    if (!near.length) return true;
    return [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]].every(([i, j]) => {
      const [a, c] = F.world([u + i * w, v + j * h]);
      return !near.some(({ p }) => inPoly(p, a, c) && edgeDist(p, a, c) > 0.03);
    });
  };
  const live = new Set(F.lots.filter((q) => q.cells.length && q.src).map((q) => q.src!.i));
  const lab = new Int32Array(S.n).fill(-1), by = new Map<number, number[]>(), all = new Float64Array(A.rooms.length);
  const free = new Uint8Array(S.n), way = ahead(F), off = cutOff.get(F);
  for (let k = 0; k < S.n; k++) {
    const l = S.was[k];
    if (l < 0) continue;
    all[l] += S.size[k];
    if (way[k] || off?.[k]) continue;
    const open = (S.lab[k] === SCRAP || (S.lab[k] === TAKEN && F.raw[k] >= 0 && !F.byLanding(k))) && outside(k);
    if (!open) { if (S.lab[k] === SCRAP && !live.has(l)) S.lab[k] = TAKEN; continue; }
    free[k] = 1;
    const r = A.rooms[l];
    if (live.has(l) || !ordinary(r, r.kind) || replaced(F, r)) continue;
    lab[k] = l;
    (by.get(l) ?? by.set(l, []).get(l)!).push(k);
  }
  const before = F.lots.length;
  for (const [l, cells] of by) {
    const g = largest(S, cells, lab, l);
    if (!g) continue;
    const r = A.rooms[l], area = S.sum(g);
    const id = F.lots.push({ r: r.src, kind: r.kind, src: r, share: area / all[l], changed: true, want: F.wantOf(r), cells: g, area }) - 1;
    for (const k of g) { S.lab[k] = id; free[k] = 0; }
  }
  if (F.lots.length === before) return;
  const joined = new Set<number>(), served = (l: number) => l >= 0 && (l < before || joined.has(l)) && !F.lots[l].walk && !DEAD.has(F.lots[l].kind) && !F.lots[l].r.unit;
  const todo = F.lots.map((_, l) => l).slice(before).sort((m, n) => F.lots[n].area - F.lots[m].area);
  for (let more = true; more;) {
    more = false;
    for (const s of S.seams((a, b) => (a >= before && !joined.has(a) && served(b)) || (b >= before && !joined.has(b) && served(a)), 0.8)) {
      if (s.len < 1.3) continue;
      const l = s.a >= before && !joined.has(s.a) ? s.a : s.b;
      if (joined.has(l)) continue;
      joined.add(l);
      more = true;
    }
    if (more) continue;
    const D = clearances(S, (k) => !!free[k] || S.lab[k] >= 0, 4);
    for (const l of todo) {
      if (joined.has(l)) continue;
      const from: number[] = [];
      for (const k of F.lots[l].cells) for (const o of S.N) if (free[k + o]) from.push(k + o);
      if (!from.length) continue;
      const tried = new Uint8Array(S.n);
      for (let n = 0; n < 5; n++) {
        const path = search(S, from, { cost: (k) => (free[k] && D[0][k] + D[1][k] >= WAY && D[2][k] + D[3][k] >= WAY ? 1 : Infinity), goal: (k) => (!tried[k] && S.N.some((o) => served(S.lab[k + o])) ? 0 : Infinity), limit: 40, turn: 4 });
        if (!path) break;
        const way = new Set(path.cells);
        for (const k of path.cells) S.each({ x0: S.cx(k) - 1, x1: S.cx(k) + 1, z0: S.cz(k) - 1, z1: S.cz(k) + 1 }, (m) => { if (free[m]) way.add(m); });
        const end = path.cells[path.cells.length - 1], to = S.N.map((o) => S.lab[end + o]).find(served)!;
        const was = [...way].map((k) => S.lab[k]);
        const id = S.sum(way) > 8 ? F.newHall() : F.hall(to) ? to : l, changed = F.lots[id].changed;
        for (const k of way) { S.lab[k] = id; free[k] = 0; }
        F.lots[id].changed = true;
        F.refresh();
        const seams = S.seams((a, b) => a === id || b === id, 0.6).filter((q) => q.len >= 1.3).map((q) => (q.a === id ? q.b : q.a));
        if (id === to ? seams.includes(l) : id === l ? seams.some(served) : seams.includes(l) && seams.some(served)) {
          joined.add(l); joined.add(id);
          more = true;
          break;
        }
        [...way].forEach((k, i) => { S.lab[k] = was[i]; free[k] = 1; });
        F.lots[id].changed = changed;
        F.refresh();
        S.each({ x0: S.cx(end) - 1.5, x1: S.cx(end) + 1.5, z0: S.cz(end) - 1.5, z1: S.cz(end) + 1.5 }, (m) => { tried[m] = 1; });
      }
      if (more) break;
    }
  }
  for (const l of todo) if (!joined.has(l)) for (const k of F.lots[l].cells) S.lab[k] = SCRAP;
  F.refresh();
}
