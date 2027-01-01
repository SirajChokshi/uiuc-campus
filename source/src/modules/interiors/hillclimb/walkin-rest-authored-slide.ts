
import { lapseOf, type Lapse } from './walkin-dh-merge-stamp.ts';
import { outsideY, stoopNear } from './walkin-dh-stoop.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const cm = (v: number) => Math.round(v * 100);

const FAR = 6, SAME = 0.03;
const GAP = 0.15;

export const SLIDES: Record<string, string> = {
  int_scratching_post: '-30 2020 0 0 0 0 0',
  int_wassaja: '1150 980 0 0 0 0 0,1150 -1000 0 0 0 0 0',
  int_loomis: '-780 4020 0 0 0 0 0,-780 -920 0 0 0 0 0,-4080 3490 0 0 0 0 0,-4080 -40 0 0 0 0 0',
  int_orpheum: '-2435 17 0 0 0 0 0',
  int_transportation: '-1000 150 0 0 0 0 0',
  int_yeh: '904 948 0 0 0 0 0',
  int_red_lion: '280 -970 0 0 0 0 0,1090 230 0 0 0 0 0',
  int_ncsa: '1390 -2030 0 0 0 0 0,1410 830 0 0 0 0 0',
  int_pour_bros: '-602 1760 0 0 0 0 0,-690 -54 0 0 0 0 0',
  int_here: '1140 2080 0 0 0 0 0',
  int_crce: '360 4970 0 0 0 0 0,968 4718 0 0 0 0 0,-248 4718 0 0 0 0 0',
  int_art_design: '9180 -2160 0 0 0 0 0',
  int_gslis: '-750 -1040 0 0 -60 -60 -60,2820 -40 0 0 0 0 0,1500 795 0 0 0 0 0',
  int_engineering_hall: '50 2241 1 440 195 195 195,-2986 1190 0 0 17 16 17,3086 1190 0 0 21 20 21,50 -1931 0 0 -14 -13 -14',
  int_newmark: '-4840 320 0 0 0 0 0,-720 -2930 0 0 0 0 0,4790 910 0 0 0 0 0',
  int_turner: '1130 -3680 0 0 0 0 0,-2660 1260 0 0 0 0 0',
  int_sc_illini_manor: '1 31 0 0 0 0 0',
  int_sc_52_e_green_st: '0 740 0 0 0 0 0',
  int_sc_56_e_green_st: '-215 650 0 0 0 0 0',
  int_sc_green_balconies: '2113 -347 0 0 0 0 -33',
  int_sc_605_south_fifth_st: '342 17 0 0 0 0 0',
};

const heightOf = (o: Obj, d: number) => (Array.isArray(o.at) && o.at.length === 3 && fin(o.at[1]) ? o.at[1] : fin(o.y) ? o.y : d);
interface Mark { id: string; x: number; z: number; h: number[] }

function marks(extra: unknown): Mark[] {
  const s = obj(obj(extra).interior), levels = arr(s.levels), out: Mark[] = [];
  arr(s.exits).forEach((e, i) => {
    if (!Array.isArray(e.at) || e.at.length < 2) return;
    const l = levels.find((q) => q.level === e.level) ?? levels.find((q) => q.level === 0) ?? levels[0] ?? {};
    const floor = fin(l.y) ? l.y : 0, y = heightOf(e, floor), inn = obj(e.inside), o = Array.isArray(e.outside) ? { at: e.outside } : obj(e.outside);
    out.push({ id: typeof e.id === 'string' && e.id ? e.id : `exit${i}`, x: cm(e.at[0] as number), z: cm(e.at[e.at.length - 1] as number),
      h: [fin(l.level) ? l.level : 0, cm(floor), cm(y), cm(heightOf(inn, y)), cm(heightOf(o, y))] });
  });
  return out;
}

export const slideMark = (extra: unknown) => marks(extra).map((m) => [m.x, m.z, ...m.h].join(' ')).join(',');

export type Outside = (x: number, z: number, y: number) => number | undefined;

export function slid(id: string, extra: unknown, L: Lapse, was: number, shift: number, outside?: Outside, table: Record<string, string> = SLIDES): Set<string> {
  const out = new Set<string>(), t = Object.hasOwn(table, id) ? table[id] : undefined, o = obj(obj(extra).interior).origin;
  if (!t || !Array.isArray(o)) return out;
  const old = t.split(',').map((q) => { const [x, z, ...h] = q.split(' ').map(Number); return { x, z, h }; });
  const now = marks(extra), off = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) / 100;
  const free = old.filter((m) => !now.some((n) => !L.exits.has(n.id) && off(m, n) < 0.02));
  for (const n of now) {
    if (!L.exits.has(n.id)) continue;
    const m = free.filter((q) => q.h[0] === n.h[0]).sort((a, b) => off(a, n) - off(b, n))[0];
    if (!m || off(m, n) > FAR || m.h.some((v, i) => i > 0 && Math.abs(v - n.h[i]) > SAME * 100)) continue;
    if (outside) {
      const y = (o[1] as number) + was + shift + n.h[2] / 100;
      const a = outside((o[0] as number) + m.x / 100, (o[2] as number) + m.z / 100, y), b = outside((o[0] as number) + n.x / 100, (o[2] as number) + n.z / 100, y);
      if (a !== undefined && b !== undefined && Math.abs(a - b) > GAP) continue;
    }
    out.add(n.id);
  }
  return out;
}

function keepsShift(id: string, extra: unknown, L: Lapse, moved: Set<string>, table: Record<string, string> = SLIDES) {
  if (!moved.size) return false;
  const now = marks(extra).length, kept = now - L.exits.size + moved.size;
  return kept * 2 >= Math.max(table[id].split(',').length, now);
}

export function lapseKept(id: string, stamp: string, extra: unknown, was: number, shift: number, ground?: (x: number, z: number) => number): Lapse {
  const L = lapseOf(stamp, extra, !!shift);
  if (!shift || !L.whole || !L.exits.size || lapseOf(stamp, extra, false).whole) return L;
  const outside: Outside | undefined = ground && ((x, z, y) => {
    const s = stoopNear(x, z, undefined, undefined, FAR);
    return s && Math.abs(outsideY(s) - y) < 2 ? outsideY(s) + ground(x, z) - ground(s.x, s.z) : ground(x, z);
  });
  return keepsShift(id, extra, L, slid(id, extra, L, was, shift, outside)) ? { whole: false, exits: L.exits } : L;
}
