import { clamp } from '../geom.ts';
import type { Npc } from '../furnish.ts';
import { part, roundSet, sized, tableSet, type Bit, type Dir, type Set as Group } from './academic-fit.ts';
import type { Sort } from './wide-teach-kinds.ts';
import { drawn, firm, fwd, on, spreadOn, type Room } from './wide-teach-kit.ts';

const BACK: Dir[] = [2, 1, 3];
const count = (A: number, per: number, lo: number, hi: number) => clamp(Math.round(A / per), lo, hi);

export const least = (A: number, cap = 0) => Math.max(3, Math.min(Math.floor(A / 6), cap ? Math.max(3, Math.floor(cap * 0.5)) : 99, 24));

function roundTable(t: Bit, c: Bit, k = 1.25): Group { return roundSet(sized(t, t.w * k, t.h, t.d * k), c); }

function parlour(R: Room, classic: boolean): Group {
  const s = R.m('sofa'), l = R.m('low'), e = R.m(classic ? 'morris' : 'easy'), g = R.m('rug'), z = s.d / 2 + 0.4 + l.d / 2;
  return [part(s), part(l, 0, z), part(e, l.w / 2 + 0.3 + e.d / 2, z + 0.2, 3, { opt: true }), part(sized(g, 3.0, g.h, 2.05), 0, z, 0, { y: 0 }), ...spreadOn(l, 'scripture', R.n).map((p) => ({ ...p, z }))];
}

export function faithRoom(R: Room, S: Extract<Sort, { is: 'faith' }>, classic: boolean, was: Npc[]) {
  const a = R.a, A = a.area, narrow = Math.min(a.W, a.D) < 4.2;
  const c = R.m(classic ? 'wooden' : 'padded');
  const books = (t: Bit, i: number) => (S.young ? spreadOn(t, 'craft', i + R.n) : spreadOn(t, S.cross ? 'bibles' : 'scripture', i + R.n));
  const cross = drawn({ is: 'cross' }, 0.62, 1.0, 0.05, 1.3);
  const front = fwd({ yaw: a.yaws[0] });

  const board = S.formal || !S.cross || a.W > 6.5 ? R.board(S.formal ? 3.0 : 2.2) : undefined;
  if (S.cross) R.hang(cross, { toward: front, near: board ? [board.x, board.z] : a.at(a.W / 2, 0), apart: 0.4 });
  const fronted = board ?? (a.items.length ? undefined : R.board(2.4));
  const v0 = S.formal ? clamp(a.D * 0.25, 1.8, 2.6) : clamp(a.D * 0.18, 0.9, 1.8);

  const want = clamp(Math.round(A / 3.2), 4, 36);
  if (S.formal) {
    const t = R.m('oak');
    a.near([part(R.m('lectern'))], a.W * 0.75, 1.2, [0], 0.2, 1.4);
    R.rows(firm(tableSet(t, c, { per: 2, one: true })), 2, v0, want, 2, 1.65, 1.0);
    R.dress('scripture');
  } else {
    if (A > 55 && !narrow && !S.young) R.lean(parlour(R, classic), BACK, 0.5, 0.6);
    const long = R.m(classic ? 'refectory' : 'communal'), mid = R.m('oak'), rnd = R.m(classic ? 'pedestal' : 'round');
    const big = (i: number) => [...tableSet(long, c, { per: 3, ends: true }), ...books(long, i)];
    const four = (i: number) => [...tableSet(mid, c, { per: 2, ends: true }), ...books(mid, i)];
    const circle = (i: number) => { const g = roundTable(rnd, c); return [...g, ...books(g[0].b, i).map((p) => ({ ...p, b: { ...p.b, w: 0.9, d: 0.8 } }))]; };
    const tight = (i: number) => [...tableSet(mid, c, { per: 2 }), ...books(mid, i)];
    const tries: [(i: number) => Group, number][] = narrow ? [[tight, 4], [circle, 4]] : (R.n + R.seed) % 2 ? [[circle, 4], [four, 6], [big, 8]] : [[big, 8], [four, 6], [circle, 4]];
    const need = Math.max(least(A), Math.min(want, A / 4.5));
    let k = 0;
    const score: number[] = [];
    const lay = ([make, per]: [(i: number) => Group, number], g: number, f: Dir, e: number) => () => { a.grid(e, v0, a.W - e, a.D - e, g, g, (i, j) => make(i + j * 3), { f, most: Math.ceil(want / per), gap: g * 0.7 }); };
    const all = tries.flatMap((t, i) => [lay(t, 1.0, a.W >= a.D ? 0 : 1, 0.5), lay(t, 0.75, a.W >= a.D ? 1 : 0, 0.3)].map((fn) => { score.push(i); return fn; }));
    a.best(all, () => { const i = score[k++]; return a.seats >= need ? 1000 - i * 10 + Math.min(a.seats, want) * 0.1 : a.seats; });
    for (let i = 0; i < 4 && a.seats < need; i++) if (!a.near(tight(i), a.W / 2, (v0 + a.D) / 2, [0, 1], 0.6)) break;
  }
  if (!fronted) R.hang(sizedBoard(R), { apart: 0.5 });

  const shelf = R.m('books');
  if (S.young) { R.lean(R.m('toys'), BACK, 0.3); R.lean(R.m('cubbies'), [1, 3, 2], 0.7); }
  else if (A > 22) R.lean(A > 40 ? [part(shelf, -shelf.w / 2, 0), part(shelf, shelf.w / 2, 0)] : shelf, [1, 3, 2], 0.75);
  if (A > 40 && S.faith === 'church' && !narrow && (S.formal || R.n % 3 === 0)) R.lean(R.opt('piano'), [3, 1, 0], 0.2, 0.3);
  if (A > 30 && !narrow) R.lean(R.opt('chest'), [3, 1, 2], 0.6);
  if (A > 24) R.lean(R.opt('plant'), [0, 1, 3], 0.03);

  const v = R.seed + R.n;
  const list: Bit[] = S.faith === 'church'
    ? [R.art('verse', 1.4, v % 4, S.cross ? '' : 'plain'), R.art('banner', 0.55, v % 4, S.cross ? '' : 'plain'), S.young ? R.art('drawings', 1.5, v % 4, 'church', 1.7) : R.art('notices', 1.4, v % 4, 'church'), R.art('banner', 0.55, (v + 1) % 4, S.cross ? '' : 'plain'), R.art(S.cross ? 'hymns' : 'dawn', S.cross ? 0.6 : 1.3, v % 2)]
    : [R.art('welcome', 1.4, 0, S.faith), S.faith === 'jewish' ? R.art('star', 0.85) : S.faith === 'muslim' ? R.art('pattern', 1.4) : R.art('dawn', 1.4, v % 2), R.art('notices', 1.4, v % 4, S.faith), R.art('dawn', 1.3, (v + 1) % 2)];
  let hung = 0;
  for (const b of list.slice(0, count(A, 12, 2, 5))) if (R.hang(b, { apart: hung ? 0.9 : 0.5 })) hung++;
  if (S.cross && A > 45) R.hang(cross, { toward: [-front[0], -front[1]], apart: 0.8 });
  R.people(was.slice(0, 3));
}

function sizedBoard(R: Room): Bit { const b = R.m('board'); return { ...b, w: 2.2, h: 1.0, y: 1.15 }; }

export function trainingRoom(R: Room, S: Extract<Sort, { topic: unknown }>, was: Npc[]) {
  const a = R.a, A = a.area, c = R.m('stack');
  const board = R.board(A > 60 ? 3.7 : 3.0);
  if (!board) a.hang({ ...R.m('tv'), y: 1.15 }, [0, 1, 3], 0.5);
  const v0 = clamp(a.D * 0.24, 1.6, 2.8), want = clamp(Math.round(Math.min(R.r.src.capacity || 99, A / 3)), 4, 48);
  const tops = [R.opt('notes'), R.opt('laptop')];
  const t = R.m('study'), group = (i: number, ends = true) => [...tableSet(t, c, { per: 2, ends }), ...on(tops[i % 2], t, -0.35, 0.2, 2)];
  if (A < 30) {
    R.groups((i) => group(i), Math.ceil(want / 6), v0 * 0.8);
    if (a.seats < least(A)) R.groups((i) => group(i, false), 3, 0.8, a.D - 0.3, 0.7, 0.3);
  } else {
    a.near([part(R.m('lectern'))], a.W * 0.78, 1.2, [0], 0.2, 1.4);
    const tr = R.m('trainer');
    R.rows(firm(tableSet(tr, c, { per: 2, one: true })), 2, v0, want, 2, 1.6, 1.1);
  }
  R.lean(R.m('steel'), BACK, 0.15);
  if (A > 50) { const s = R.m('small'); R.lean([part(s), ...on(R.opt('cups'), s)], [2, 3, 1], 0.7); }
  const v = R.seed + R.n, tag = S.fire ? 'fire' : S.topic;
  const list = [R.art('chart', 1.4, 0, tag), S.topic === 'safety' && !S.fire ? R.art('badge', 0.85) : R.art('notices', 1.4, v % 4, tag), R.art('notices', 1.4, (v + 1) % 4, tag)];
  for (const b of list.slice(0, A > 60 ? 3 : 2)) R.hang(b);
  R.people(was.slice(0, 3));
}
