import { rd, rw } from '../geom.ts';
import { SIDES, atop, deskSet, extent, part, roundSet, sized, tableSet, turn, type Bit, type Dir, type Fit, type Set } from './tpl-academic-fit.ts';
import type { Slot } from './tpl-academic-stock.ts';

export const text = (a: Fit) => `${a.r.src.name ?? ''} ${a.r.src.use ?? ''}`.toLowerCase();
export const has = (a: Fit, re: RegExp) => a.wants.some((w) => re.test(w));
export const order = (a: Fit, k = a.tint): Dir[] => ([[1, 3, 0, 2], [3, 1, 0, 2], [0, 1, 3, 2], [0, 3, 1, 2]] as Dir[][])[k % 4];
export const others = (s: Dir): Dir[] => [turn(s + 1), turn(s + 3), turn(s + 2)];
export const blankest = (a: Fit): Dir[] => SIDES.map((s) => [s, a.blank(s) * Math.min(a.len(s), 8)] as const).sort((p, q) => q[1] - p[1]).map(([s]) => s);
export const brightest = (a: Fit): Dir[] => [...order(a)].sort((p, q) => Number(a.glazed(q)) - Number(a.glazed(p)));
export function lengthwise(a: Fit) { if (a.W > a.D * 1.1) a.face(turn(a.rot + 1)); }
export const along = (a: Fit): Dir[] => (a.W >= a.D ? [0, 1] : [1, 0]);

export function decor(a: Fit, arts = 1, plants = 1) {
  const pics: Slot[] = ['art', 'art2', 'art3'];
  const small = a.area < 14;
  for (let i = 0; i < Math.min(arts, 3); i++) { const b = a.m(pics[(a.tint + i) % 3]); a.hang(small ? sized(b, b.w * 0.7, b.h * 0.7) : b, order(a, a.tint + i), 0.3 + a.R() * 0.4); }
  for (let i = 0; i < plants; i++) a.wall(a.m('plant'), order(a, a.tint + i + 1), (a.tint + i) % 2 ? 0 : 1, { under: true });
}
export function line(a: Fit, b: Set | Bit, most: number, sides = order(a), o: { gap?: number; each?: number; under?: boolean } = {}) {
  let n = 0;
  for (const s of sides) if (n < most) n += a.run(b, s, Math.min(o.each ?? most, most - n), { gap: o.gap, under: o.under });
  return n;
}

export function field(a: Fit, make: (i: number) => Set, o: { most: number; gap?: number; edge?: number; v0?: number; v1?: number; tight?: number }) {
  const gap = o.gap ?? 1.2, edge = o.edge ?? 1.2, [f0, f1] = along(a), n0 = a.stood.length;
  const at = (f: Dir, e: number) => () => { a.grid(e, o.v0 ?? e, a.W - e, o.v1 ?? a.D - e, gap, gap, (i, j) => make(i + j * 2), { f, most: o.most, gap: gap * 0.75 }); };
  const less = o.tight ?? Math.max(0.5, edge - 0.45);
  a.best([at(f0, edge), at(f1, edge), at(f0, less), at(f1, less)], () => a.stood.length);
  return a.stood.length - n0;
}

const STUDY: Slot[] = ['laptop', 'textbook', 'papers'];
export function left(a: Fit, t: Bit, i = 0, x = -0.22, z = 0.18): Set { return atop(a.m(STUDY[(i + a.tint + a.stood.length) % 3]), t, t.w * x, t.d * z, z < 0 ? 2 : 0); }

export const desk = (a: Fit, small = false, on: Slot = 'pc'): Set => deskSet(a.m(small ? 'smalldesk' : 'desk'), a.m('task'), a.m(on));
export const station = (a: Fit): Set => deskSet(a.m('station'), a.m('task'));
export const carrel = (a: Fit): Set => deskSet(a.m('carrel'), a.m('chair'));
export const studyDesk = (a: Fit, homely: boolean, i = 0): Set => (homely ? deskSet(a.m('smalldesk'), a.m('chair'), a.m((['laptop', 'textbook', 'phones'] as Slot[])[(i + a.tint) % 3])) : carrel(a));
export function pod(a: Fit, pairs: number, d = a.m('station'), pc: Bit | null = null): Set {
  const c = a.m('task'), s: Set = [];
  for (let i = 0; i < pairs; i++) { const x = (i - (pairs - 1) / 2) * (d.w + 0.02); s.push(...deskSet(d, c, pc, x, d.d / 2, 0), ...deskSet(d, c, pc, x, -d.d / 2, 2)); }
  return s;
}
export function loungeSet(a: Fit): Set {
  const c = a.m('coffee'), s = a.m('sofa'), m = a.m('armchair'), rug = a.m('rug');
  const back = c.d / 2 + 0.35 + s.d / 2, side = Math.max(c.w, s.w) / 2 + 0.1 + m.d / 2;
  return [part(c), part(s, 0, -back), part(m, side, 0.15, 3, { opt: true }), part(m, -side, 0.15, 1, { opt: true }), part(rug, 0, -0.2, 0, { y: 0 }), ...atop(a.m('magazines'), c)];
}
export function sofaSet(a: Fit): Set {
  const c = a.m('coffee'), s = a.m('sofa'), l = a.m('lamp');
  return [part(s), part(c, 0, s.d / 2 + 0.35 + c.d / 2), part(l, s.w / 2 + l.w / 2 + 0.05, -0.1, 0, { opt: true }), ...atop(a.m('magazines'), c)];
}
export function pairSet(a: Fit): Set {
  const m = a.m('armchair'), c = a.m('side'), o = c.w / 2 + m.w / 2 + 0.08;
  return [part(c), part(m, o, 0.1), part(m, -o, 0.1), ...atop(a.m('tablelamp'), c)];
}
export function facingSet(a: Fit): Set {
  const m = a.m('armchair'), c = a.m('side'), o = c.w / 2 + m.d / 2 + 0.3;
  return [part(c), part(m, o, 0, 3), part(m, -o, 0, 1)];
}
export function groupSet(a: Fit, i = 0, chair = a.m('chair')): Set {
  const t = a.m('table');
  return [...tableSet(t, chair, { per: t.w > 2.2 ? 3 : 2, ends: i % 2 === 1 && t.w < 2.2 }), ...left(a, t, i)];
}
export function nook(a: Fit, n = 4, i = 0): Set { const t = a.m('round'); return [...roundSet(t, a.m('chair'), n), ...left(a, t, i, 0, 0.12)]; }
export function duo(a: Fit, i = 0): Set { const t = a.m('two'); return [...tableSet(t, a.m('chair'), { per: 1 }), ...left(a, t, i, 0, 0.1)]; }
export function readingSet(a: Fit): Set {
  const t = a.m('reading');
  return [...tableSet(t, a.m('chair'), { per: 3 }), ...(t.h < 0.9 ? [...left(a, t, 1, -0.3, 0.25), ...atop(a.m('tablelamp'), t)] : [])];
}
export function workSet(a: Fit, things: Parameters<Fit['m']>[0][], per = 2, seat = a.m('pupil'), t = a.m('worktable')): Set {
  return [...tableSet(t, seat, { per }), ...things.flatMap((k, i) => atop(a.m(k), t, things.length > 1 ? (i - 0.5) * t.w * 0.48 : 0, 0, i % 2 ? 2 : 0))];
}

export function front(a: Fit) {
  const home = a.doorRot();
  let best = home, bs = -Infinity;
  for (const k of SIDES) {
    a.face(k);
    const ratio = a.W / a.D;
    let s = a.blank(0) * 3 + (k === home ? 0.6 : 0) - (k === turn(home + 2) ? 1.5 : 0);
    if (ratio > 1.7) s -= 2; if (ratio < 0.5) s -= 1.5;
    for (const d of a.r.doors) { const [u, v] = a.back(d.at); if (v < 1.2 && u > -0.5 && u < a.W + 0.5) s -= 2; }
    if (s > bs) { bs = s; best = k; }
  }
  a.face(best);
  a.mark(0);
}
export function rows(a: Fit, unit: Set, seats: number, v0: number, most: number, per: number, pitch: number, aisle = 1.1) {
  const e = extent(unit), w = rw(e), d = rd(e), step = Math.max(pitch, d + 0.1), before = a.seats;
  const lay = (edge: number, dv: number, align: number) => () => {
    const span = a.W - 2 * edge;
    let blocks = 1, n = 1;
    for (let b = 1; b <= 8; b++) {
      const k = Math.min(per, Math.floor((span - (b - 1) * aisle) / b / w));
      if (k < 1) break;
      if (b * k > blocks * n) { blocks = b; n = k; }
    }
    const total = blocks * n * w + (blocks - 1) * aisle, u0 = edge + (span - total) * align;
    let got = 0;
    for (let v = v0 + dv - e.z0; v + e.z1 < a.D - 0.25 && got < most; v += step) {
      for (let b = 0; b < blocks; b++) for (let i = 0; i < n && got < most; i++) {
        if (a.put(unit, u0 + b * (n * w + aisle) + (i + 0.5) * w, v, 0, 0)) got += seats;
      }
    }
  };
  const edge = a.W > 8 ? 0.5 : 0.3;
  a.best([lay(edge, 0, 0.5), lay(edge, 0.45, 0.5), lay(edge, 0, 0), lay(edge, 0, 1), lay(0.9, 0, 0.5)], () => a.seats);
  return a.seats - before;
}

