import type { XZ } from '../../../core/data.ts';
import { knownKind } from '../catalog.ts';
import type { Item } from '../furnish.ts';
import { clamp } from '../geom.ts';

type Dir = 0 | 1 | 2 | 3;
interface Part { k: string; u: number; v: number; f: Dir; w?: number; h?: number; d?: number; y?: number; t?: number }
export interface Bench {
  W: number; D: number; wants: string[]; annex: boolean; budget: number; tint: number; featured: string[];
  items: { kind: string; src?: string }[];
  via: Map<string, string>;
  size(k: string): [number, number, number];
  knows(w: string): boolean;
  spec(w: string, when: boolean): string | undefined;
  make(p: Part): Item;
  fits(it: Item): boolean;
  put(p: Part | Part[], all?: boolean): boolean;
  try(make: (u: number, v: number) => Part | Part[], spots: XZ[], all?: boolean): XZ | null;
  len(side: Dir): number;
  against(k: string, sides?: Dir[], frac?: number, o?: Partial<Part>, more?: (p: Part) => Part[], any?: boolean): Part | null;
  row(k: string, side: Dir, gap?: number, max?: number, from?: number, to?: number, any?: boolean): number;
  hang(k: string, sides?: Dir[], frac?: number, o?: Partial<Part>): boolean;
  grid(u0: number, v0: number, u1: number, v1: number, du: number, dv: number, make: (u: number, v: number, i: number, j: number) => Part | Part[] | null, max?: number): number;
  npc(u: number, v: number, f: number, role?: 'staff' | 'guest' | 'sit'): boolean;
}

export type Layout = 'chamber' | 'sorting' | 'production' | 'patio' | 'nursery' | 'preschool' | 'talk' | 'cages' | 'bunks' | 'imaging' | 'donors' | 'screening' | 'exams' | 'craft' | 'tables' | 'briefing' | 'bare';

const DV: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const P = (k: string, u: number, v: number, f: Dir = 0, o: Partial<Part> = {}): Part => ({ k, u, v, f, ...o });
const rel = (p: Part, k: string, fwd: number, side: number, turn: number, o: Partial<Part> = {}): Part => {
  const [fu, fv] = DV[p.f];
  return P(k, p.u + fu * fwd + fv * side, p.v + fv * fwd - fu * side, ((p.f + turn) % 4) as Dir, o);
};
const SIDES: Dir[] = [0, 1, 3, 2];
const spots = (a: Bench, v = a.D / 2): XZ[] => [v, a.D * 0.4, a.D * 0.6, a.D * 0.3, a.D * 0.7].flatMap((q) => [0.5, 0.4, 0.6, 0.3, 0.7].map((s): XZ => [a.W * s, q]));

function pick(a: Bench, kind: string, ...names: string[]) {
  const w = names.find((n) => a.wants.includes(n)) ?? names[0];
  if (w && a.knows(w)) a.via.set(kind, w);
  return kind;
}
const real = (a: Bench, w: string) => a.spec(w, true);

function seated(a: Bench, k: string, seat: string, u: number, v: number, f: Dir = 0): Part[] {
  const [w, , d] = a.size(k), t = P(k, u, v, f), n = Math.max(1, Math.round(w / 0.8)), out = [t];
  for (let i = 0; i < n; i++) for (const s of [1, -1]) out.push(rel(t, seat, s * (d / 2 + 0.25), ((i + 0.5) / n - 0.5) * w, s > 0 ? 2 : 0));
  return out;
}
function tables(a: Bench, k: string, seat: string, v0: number, most: number) {
  const [w, , d] = a.size(k);
  const du = w + 1.1, dv = d + 1.7;
  if (a.grid(0.4, v0, a.W - 0.4, a.D - 0.8, du, dv, (u, v) => seated(a, k, seat, u, v), most) > 1) return;
  const f: Dir = a.W < a.D ? 1 : 0, near = spots(a, (v0 + a.D) / 2);
  for (const [u, v] of near) if (a.W * a.D > 30 || !a.items.some((i) => i.kind === k)) a.put(seated(a, k, seat, u, v, f), true);
  if (a.items.some((i) => i.kind === k)) return;
  for (const t of [k, 'cafe_table']) if (a.try((u, v) => seated(a, t, seat, u, v, f), near) ?? a.against(t, SIDES, 0.5, {}, (p) => [rel(p, seat, a.size(t)[2] / 2 + 0.25, 0, 2)])) return;
}
function rows(a: Bench, seat: string, from: number, most: number) {
  a.budget = Math.max(a.budget, most + 40);
  const [w, , d] = a.size(seat), du = Math.max(0.65, w + 0.15), dv = Math.max(1.1, d + 0.5);
  const per = Math.floor(Math.min(a.W - 2, 18) / du);
  let n = 0;
  for (let v = from; v < a.D - 1.6 && n < most; v += dv) for (let i = 0; i < per && n < most; i++) {
    const u = a.W / 2 + (i - (per - 1) / 2) * du;
    if (per > 8 && Math.abs(u - a.W / 2) < 0.8) continue;
    if (a.put(P(seat, u, v, 2))) n++;
  }
}
function rug(a: Bench, u: number, v: number, w: number, d: number) {
  if (w > 1.2 && d > 1.2) a.put(P('rug', u, v, 0, { w: Math.min(w, 5), d: Math.min(d, 4) }));
}
function art(a: Bench, n = 2) { for (let i = 0; i < n; i++) a.hang('art', i % 2 ? [3, 0] : [1, 0], 0.4 + i * 0.2, { t: a.tint + i * 7 }); }

const LAYOUTS: Record<Layout, (a: Bench) => void> = {
  chamber(a) {
    if (a.annex) { rows(a, 'chair', 1.2, 40); return; }
    const [w, , d] = a.size('conference_table'), seats = Math.max(2, Math.round(w / 1.1));
    const one = (u: number, v: number) => { const t = P('conference_table', u, v); return [t, ...Array.from({ length: seats }, (_, q) => rel(t, 'office_chair', -(d / 2 + 0.45), ((q + 0.5) / seats - 0.5) * w, 0))]; };
    let v = 2.2, mid = a.W / 2, n = 0;
    search: for (let m = clamp(Math.floor((a.W - 4) / (w + 0.1)), 1, 3); m >= 1; m--) for (const q of [2.2, 3, 3.8]) for (const o of [0, -1, 1, -2, 2, -3, 3]) {
      const us = Array.from({ length: m }, (_, i) => a.W / 2 + o + (i - (m - 1) / 2) * (w + 0.1));
      if (!us.every((u) => one(u, q).every((p) => a.fits(a.make(p))))) continue;
      for (const u of us) a.put(one(u, q));
      v = q; mid = a.W / 2 + o; n = m; break search;
    }
    a.hang('wall_tv', [0], 0.3); a.hang('wall_tv', [0], 0.7);
    a.try((u, q) => P('lectern', u, q, 2), [[mid, v + 2.8], [mid + 1.5, v + 2.8], [mid - 1.5, v + 2.8]]);
    if (a.wants.includes('desk')) a.try((u, q) => { const p = P('desk', u, q); return [p, rel(p, 'office_chair', -0.7, 0, 0)]; }, [[mid + (n * w) / 2 + 1.6, v + 0.8], [mid - (n * w) / 2 - 1.6, v + 0.8]]);
    rows(a, 'chair', v + 4.4, 90);
  },
  sorting(a) {
    const cases = pick(a, 'cabinet', 'cubbies'), t = pick(a, 'table', 'folding_table');
    const [cw, , cd] = a.size(cases), [tw, , td] = a.size(t), per = Math.max(1, Math.round(tw / cw));
    a.budget = Math.max(a.budget, 260);
    a.row('shelf', 0, 0.1, 12); a.row('shelf', 1, 0.1, 12);
    a.grid(1.5, 2, a.W - 1.5, a.D - 2, Math.max(cw * per, tw) + 1.4, cd + td + 2.4, (u, v, i, j) => {
      if ((i + j * 2) % 6 === 5) return P('crates', u, v);
      if (j % 3 === 2) return P('shelf', u, v);
      const p = P(t, u, v);
      return [p, ...Array.from({ length: per }, (_, q) => rel(p, cases, -(td / 2 + cd / 2 + 0.05), (q - (per - 1) / 2) * (cw + 0.02), 0))];
    }, 48);
    a.npc(a.W / 2, a.D / 2, 0, 'staff');
  },
  production(a) {
    if (!a.row('stove', 0, 0.1, 6, 1, undefined, true)) a.row('stove', 1, 0.1, 6, 1, undefined, true); a.row('fridge', 1, 0.1, 5, 2, undefined, true); a.row('sink', 3, 0.4, 3, 2); a.row('shelf', 3, 0.2, 6, 8);
    const [w, , d] = a.size('prep_table');
    a.grid(2, 2.4, a.W - 2, a.D - 2, w + 0.1, d * 2 + 2.2, (u, v, i, j) => (i % 4 === 3 ? null : j % 2 === 1 && i % 4 < 2 ? P('stove', u, v) : [P('prep_table', u, v + d / 2), P('prep_table', u, v - d / 2 - 0.01, 2)]), 24);
    a.npc(a.W / 2, 1.6, 2, 'staff');
  },
  patio(a) {
    const has = (w: string) => a.wants.includes(w);
    const grill = has('grill') ? real(a, 'grill') : undefined;
    if (grill && !a.annex) a.against(grill, [1, 3], 0.2);
    a.row('plant', 1, 3, 6); a.row('plant', 3, 3, 6);
    const long = has('picnic_table') || has('dining_table') || has('communal_table'), high = has('high_top_table');
    const k = long ? pick(a, 'table', 'picnic_table', 'dining_table', 'communal_table') : high ? 'high_table' : 'cafe_table';
    const lounge = has('lounge_chair') && !long && !has('cafe_table');
    const [w, , d] = a.size(k);
    const set = (u: number, v: number, i: number, j: number) => {
      if (lounge && (i + j) % 2 === 0) { const c = P(has('sofa') ? 'coffee_table' : 'cafe_table', u, v); return [c, rel(c, has('sofa') ? 'sofa' : 'armchair', -1.1, 0, 0), rel(c, 'armchair', 1.1, 0, 2)]; }
      return seated(a, k, high ? 'stool' : 'chair', u, v);
    };
    if (!a.grid(1, 1, a.W - 1, a.D - 1, Math.max(3, w + 1.3), Math.max(3.2, d + 2), set, 14)) a.try((u, v) => set(u, v, 0, 1), spots(a)) ?? a.against('bench');
  },
  nursery(a) {
    const crib = real(a, 'crib'), toys = pick(a, 'cabinet', 'toy_shelf', 'cubbies');
    const most = clamp(Math.floor((a.W * a.D) / 12), 2, 6);
    let n = 0;
    if (crib) { n = a.row(crib, 0, 0.3, most, 0.6); if (a.W * a.D > 60) n += a.row(crib, 1, 0.3, 4, 1.8); }
    pick(a, 'armchair', 'rocking_chair');
    a.against('armchair', [3, 1], 0.4); a.against('armchair', [3, 1], 0.75);
    if (!a.row(toys, 1, 0.2, 3, 1.6)) a.against(toys, SIDES, 0.5, {}, undefined, true);
    if (crib) for (const s of SIDES) if (n < most) n += a.row(crib, s, 0.3, most - n, 0.4, a.len(s) - 0.4, true);
    rug(a, a.W / 2, a.D * 0.55, a.W - 3, a.D * 0.4);
    if (a.W * a.D > 70) tables(a, 'table', 'chair', a.D * 0.6, clamp(Math.floor((a.W * a.D) / 60), 1, 4));
    art(a);
  },
  preschool(a) {
    const toys = pick(a, 'cabinet', 'toy_shelf', 'cubbies');
    a.row(toys, 0, 0.3, 5, 0.6); a.row(toys, 1, 0.3, 3, 1.2);
    rug(a, a.W / 2, Math.min(2.8, a.D * 0.3), a.W - 3, Math.min(3, a.D * 0.3));
    tables(a, pick(a, 'table', 'study_table', 'communal_table', 'dining_table'), 'chair', a.D * 0.45, clamp(Math.floor((a.W * a.D) / 14), 6, 14));
    if (a.wants.includes('play_structure')) for (const s of spots(a, a.D * 0.3)) a.put(seated(a, 'cafe_table', 'chair', s[0], s[1]), true);
    art(a);
  },
  talk(a) {
    const f: Dir = a.W < a.D ? 1 : 0;
    if (a.wants.some((w) => /table/.test(w) && w !== 'coffee_table')) {
      const k = a.wants.includes('cafe_table') ? 'cafe_table' : 'table';
      a.try((u, v) => seated(a, k, 'chair', u, v, f), spots(a, a.D * 0.45));
    } else if (a.wants.includes('desk') && !a.wants.includes('sofa')) {
      a.try((u, v) => { const p = P('desk', u, v, 0); return [p, rel(p, 'computer', 0, 0, 0), rel(p, 'office_chair', 0.65, 0, 2), rel(p, 'chair', -0.8, 0, 0)]; }, spots(a, a.D * 0.4));
    } else {
      const set = (u: number, v: number) => { const c = P('coffee_table', u, v, f); return [c, rel(c, 'sofa', -1.05, 0, 0), rel(c, 'armchair', 1.1, 0, 2)]; };
      if (!a.try(set, spots(a, a.D * 0.45), true) && !a.against('sofa', [0, 1, 3], 0.5, {}, (p) => [rel(p, 'coffee_table', 1.05, 0, 0)])) a.against('armchair');
      a.against('armchair', [1, 3, 2], 0.6);
      if (a.wants.includes('desk')) a.against('desk', [3, 1], 0.8, {}, (p) => [rel(p, 'office_chair', 0.65, 0, 2)]);
    }
    if (!a.items.some((i) => i.kind !== 'mat') && !a.try((u, v) => seated(a, 'cafe_table', 'chair', u, v, f), spots(a))) {
      a.against('armchair', SIDES, 0.5) ?? a.against('chair', SIDES, 0.5);
      a.against('chair', [3, 1, 2, 0], 0.5);
    }
    a.against('bookshelf', [1, 3, 0], 0.2); a.against('plant', [0, 1, 3], 0.95); art(a, 1);
  },
  cages(a) {
    const cage = real(a, 'animal_cage') ?? 'shelf';
    if (a.wants.includes('exam_table')) a.try((u, v) => P('exam_table', u, v, a.W < a.D ? 0 : 1), spots(a));
    if (a.wants.includes('prep_table')) a.against('prep_table', [2, 3], 0.5);
    if (a.wants.includes('sink')) a.against('sink', [3, 1], 0.8);
    for (const s of [0, 1, 3] as Dir[]) a.row(cage, s, 0.1, 6, 0.4, a.len(s) - 0.4, true);
    const [w, , d] = a.size(cage);
    if (Math.min(a.W, a.D) > 8) a.grid(2.5, 2.5, a.W - 2.5, a.D - 2.5, w + 0.1, d * 2 + 2.6, (u, v, i) => (i % 4 === 3 ? null : [P(cage, u, v + d / 2), P(cage, u, v - d / 2, 2)]), 8);
  },
  bunks(a) {
    const [w, , d] = a.size('twin_bed');
    for (const s of [1, 3, 0] as Dir[]) a.row('twin_bed', s, 1.1, 12, 0.6, a.len(s) - 0.6);
    if (Math.min(a.W, a.D) > d * 4 + 3) a.grid(d + 1.5, d + 1.5, a.W - d - 1.5, a.D - d - 1.5, w + 1.3, d + 1.8, (u, v) => P('twin_bed', u, v), 24);
    a.against(a.wants.some((w2) => /locker/.test(w2)) ? 'lockers' : 'wardrobe', [2, 0], 0.2);
    if (a.wants.includes('reception_desk')) a.against('reception', [2, 3], 0.7);
    else if (a.wants.includes('desk')) a.against('desk', [2, 0], 0.7, {}, (p) => [rel(p, 'chair', 0.65, 0, 2)]);
  },
  imaging(a) {
    const scan = real(a, 'imaging_scanner');
    if (!scan || a.annex) { a.try((u, v) => P('exam_table', u, v), spots(a)); a.against('cabinet'); return; }
    const [w, , d] = a.size(scan);
    const area = a.W * a.D, most = clamp(Math.floor(area / 55), 1, 6);
    const desk = (p: Part) => [rel(p, 'computer', 0, 0, 0), rel(p, 'office_chair', 0.65, 0, 2)];
    const suite = (u: number, v: number) => { const s = P(scan, u, v), t = rel(s, 'desk', 0, w / 2 + 1.6, 0); return [s, t, ...desk(t)]; };
    if (!a.grid(0.8, 0.8, a.W - 0.8, a.D - 1.5, w + 4.5, d + 2.6, suite, most)) {
      a.try((u, v) => P(scan, u, v, a.W > a.D ? 1 : 0), spots(a, a.D * 0.4));
      a.against('desk', [1, 3, 2], 0.75, {}, desk);
    }
    a.row('cabinet', 3, 0.2, clamp(Math.floor(area / 40), 1, 5), 1, a.len(3) - 1, true);
    if (area > 80) {
      a.row('chair', 2, 0.15, 8, 1);
      const bay = (u: number, v: number) => { const t = P('exam_table', u, v); return [t, rel(t, 'cabinet', 0, 1.1, 0), rel(t, 'chair', 0, -1, 0)]; };
      let left = clamp(Math.floor(area / 45), 2, 8);
      for (let v = 2; v < a.D - 2 && left > 0; v += 3.6) for (let u = 2; u < a.W - 2 && left > 0; u += 1) if (a.put(bay(u, v), true)) { left--; u += 3; }
    }
  },
  donors(a) {
    a.budget = Math.max(a.budget, 80);
    let n = 0;
    for (let v = 1.6; v < a.D - 1.5 && n < 40; v += 3) for (let u = 1.4; u < a.W - 1 && n < 40; u += 1.6) if (a.put(P('armchair', u, v))) { n++; if (n % 2 === 0) u += 1; }
    if (!a.wants.includes('tv')) a.hang('wall_tv', [0]);
    a.row('cabinet', 1, 0.3, clamp(Math.floor((a.W * a.D) / 40), 1, 4), 0.6); a.against('sink', [3, 1]);
  },
  screening(a) {
    const sw = Math.min(a.W - 1.5, 5);
    if (!a.annex && sw > 1.5) a.hang('screen', [0], 0.5, { w: sw, h: Math.min(sw / 1.7, 2.2) });
    rows(a, 'armchair', a.annex ? 1.2 : 3.2, 30);
  },
  exams(a) {
    a.against('sink', [3, 1], 0.2); a.row('cabinet', 0, 0.3, 3, 0.6);
    const [w, , d] = a.size('exam_table');
    const set = (u: number, v: number) => { const t = P('exam_table', u, v); return [t, rel(t, 'cabinet', 0, w / 2 + 0.6, 0), rel(t, 'stool', 0, -(w / 2 + 0.5), 0)]; };
    if (!a.grid(1, 1.4, a.W - 1, a.D - 1, w + 3, d + 1.6, set, 8)) a.try((u, v) => P('exam_table', u, v, a.W > a.D ? 1 : 0), spots(a));
  },
  craft(a) {
    const [w, , d] = a.size('workbench'), seat = pick(a, 'stool', 'lab_stool');
    const set = (u: number, v: number) => { const t = P('workbench', u, v); return [t, rel(t, seat, d / 2 + 0.35, 0, 2)]; };
    if (!a.grid(1.2, 1.6, a.W - 1.2, a.D - 1, w + 1.5, d + 2, set, 8)) a.try(set, spots(a)) ?? a.against('workbench');
    const kiln = a.wants.includes('kiln') && !a.annex ? real(a, 'kiln') : undefined;
    if (kiln) a.against(kiln, SIDES, 0.2, {}, undefined, true);
    if (!a.row('shelf', 0, 0.2, 4, 0.6)) a.row('shelf', 1, 0.2, 4, 0.6, a.len(1) - 0.6, true);
    a.against('sink', [3, 1], 0.8);
  },
  briefing(a) {
    const k = pick(a, 'table', a.wants.includes('folding_table') ? 'folding_table' : 'study_table', 'dining_table'), [w, , d] = a.size(k), n = Math.max(1, Math.round(w / 0.8));
    if (!a.annex) { a.hang('whiteboard', [0]); a.try((u, v) => P('lectern', u, v), [[a.W / 2 + 1.5, 1.6], [a.W / 2 - 1.5, 1.6]]); }
    a.budget = Math.max(a.budget, 160);
    const set = (u: number, v: number) => { const t = P(k, u, v); return [t, ...Array.from({ length: n }, (_, i) => rel(t, 'chair', d / 2 + 0.25, ((i + 0.5) / n - 0.5) * w, 2))]; };
    if (!a.grid(0.6, a.annex ? 0.8 : 2.4, a.W - 0.6, a.D - 0.8, w + 0.9, d + 1.1, set, 24)) tables(a, k, 'chair', 1.2, 6);
  },
  tables(a) {
    const k = a.wants.includes('cafe_table') ? 'cafe_table' : pick(a, 'table', ...(a.wants.includes('folding_table') ? ['folding_table'] : []), 'dining_table', 'study_table', 'communal_table');
    if (a.wants.includes('projection_screen')) a.hang('screen', [0]); else if (a.wants.includes('whiteboard')) a.hang('whiteboard', [0]);
    tables(a, k, 'chair', 1.2, 24);
    art(a, 1);
  },
  bare(a) {
    if (a.wants.includes('pallet') && a.W * a.D > 15) { a.row('crates', 0, 0.4, 3, 0.8); a.row('crates', 1, 0.4, 2, 2); }
  },
};

export function senseLayout(a: Bench, raw: string): boolean {
  if (!raw.startsWith('sense_')) return false;
  const name = raw.slice(6);
  if (!Object.hasOwn(LAYOUTS, name)) return false;
  const own = a.featured;
  a.featured = [];
  LAYOUTS[name as Layout](a);
  const have = new Set(a.items.flatMap((i) => [i.kind, i.src ?? '']));
  a.featured = own.filter((w) => !have.has(w) && !have.has(knownKind(w) ?? w));
  return true;
}
