import type { Item } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { zoneOf } from '../gen/spacing.ts';
import { rArea, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { eraOf } from './kits.ts';
import type { Floor, Laid } from './pass.ts';
import { boardFault, pass as boards } from './rule-boards.ts';
import { written } from './wide-teach-draw.ts';
import { sortOf, type Sort } from './wide-teach-kinds.ts';
import { Room, idOf, stock } from './wide-teach-kit.ts';
import { faithRoom, least, trainingRoom } from './wide-teach-rooms.ts';

const n = (items: Item[], re: RegExp) => items.reduce((c, i) => c + (re.test(i.kind) ? 1 : 0), 0);
const has = (items: Item[], re: RegExp) => items.some((i) => re.test(idOf(i)));
export const seatsIn = (items: Item[]) => items.reduce((c, i) => c + (i.kind === 'seat_row' ? Math.max(1, Math.round(i.w / 0.57)) : /^(chair|office_chair)$/.test(i.kind) ? 1 : 0), 0);
const floorOf = (r: PRoom) => Math.max(rArea(r.inner), r.area * 0.6);

export function classFaults(r: PRoom, S: Sort, items: Item[]): string[] {
  const A = floorOf(r), seats = seatsIn(items), out: string[] = [];
  if (Math.min(rw(r.inner), rd(r.inner)) < 2.8) return ['narrow'];
  const board = () => { if (!n(items, /^(whiteboard|chalkboard|screen|wall_tv)$/)) out.push('board'); else if (boardFault(r, items)) out.push('turned'); };
  switch (S.is) {
    case 'lecture':
      if (seats < Math.min(A / 2.5, 200)) out.push('seats');
      board();
      return out;
    case 'class':
      if (seats < least(A, r.src.capacity)) out.push('seats');
      board();
      return out;
    case 'faith':
      if (seats < least(A, r.src.capacity)) out.push('seats');
      if (n(items, /^(student_desk|instructor)$/)) out.push('schoolroom');
      if (!has(items, /^teach:(art|cross)/)) out.push('cues');
      board();
      return out;
    case 'training': case 'youth':
      if (seats < least(A, r.src.capacity)) out.push('seats');
      if (n(items, /^student_desk$/)) out.push('schoolroom');
      board();
      return out;
    case 'preschool':
      if (seats < Math.min(Math.floor(A / 6), 16)) out.push('seats');
      if (items.some((i) => i.kind === 'table' && i.h > 0.68)) out.push('grown');
      if (!has(items, /toy_shelf|cubbies/)) out.push('toys');
      if (!has(items, /rug|teach:mat/)) out.push('rug');
      return out;
    case 'babies':
      if (!has(items, /crib/)) out.push('crib');
      if (items.some((i) => i.kind === 'table' && i.h > 0.68)) out.push('grown');
      if (!has(items, /toy_shelf|cubbies/)) out.push('toys');
      if (!has(items, /rug|teach:mat/)) out.push('rug');
      return out;
    default: { const never: never = S; return never; }
  }
}

const OWN = /vacant|unassigned|unfinished|courtroom|moot|mock|simulat|dance|rehears|recording|broadcast|kitchen|cook|caf[eé]|gallery|exhibit|computer|piano|band|choir|orchestra/;
const STOCKED = /^(chair|office_chair|student_desk|table|cafe_table|round_table|conference_table|instructor|lectern|whiteboard|chalkboard|screen|wall_tv|projector|clock|trash|mat|art|poster|board|plant|bookshelf|cabinet|armchair|rug|easel|sink|piano|desk)$/;

function open(f: Floor, r: PRoom, items: Item[]) {
  const s = r.src;
  if (!f.opts.modelOf || Array.isArray(s.furniture) || s.unit || s.space || r.faces || r.look || f.L.provenance?.status === 'verified') return false;
  if (s.furnishingSet && !/^sense_(preschool|nursery|tables|briefing)$/.test(s.furnishingSet)) return false;
  if (OWN.test(`${s.name ?? ''} ${s.use ?? ''}`.toLowerCase()) || branded(r) || zoneOf(r) || curated(f.plan, r) || sportOf(s, r.kind) || f.opts.local?.(r).length) return false;
  return items.every((i) => !(i as { fix?: unknown }).fix && !i.parts && (STOCKED.test(i.kind) || (i.kind === 'custom' && (!i.solid || /crib/.test(idOf(i))))));
}

function lay(f: Floor, r: PRoom, S: Extract<Sort, { faith: unknown } | { topic: unknown }>, laid: Laid): Laid | undefined {
  if (!stock(f, 'oak') || !stock(f, 'padded')) return undefined;
  const classic = eraOf(f) === 'classic';
  let best: { R: Room; sc: number } | undefined;
  const fronts = new Room(f, r).fronts();
  for (const k of fronts.slice(0, 2)) {
    const R = new Room(f, r);
    R.a.face(k);
    if (S.is === 'faith') faithRoom(R, S, classic, laid.npcs);
    else trainingRoom(R, S, laid.npcs);
    const bad = classFaults(r, S, R.a.items).length, sc = seatsIn(R.a.items) - bad * 100 - (k === fronts[0] ? 0 : 3);
    if (!best || sc > best.sc) best = { R, sc };
    if (!bad) break;
  }
  return best?.R.done();
}

export function mendClass(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  const S = sortOf(f, r);
  if (!S) return undefined;
  let was = classFaults(r, S, laid.items);
  if (was.length && was.every((q) => q === 'turned' || q === 'board' || q === 'seats')) {
    const later = boards.furnish!(f, laid);
    if (later) was = classFaults(r, S, later.items);
  }
  if (!was.length) return laid;
  if (was[0] === 'narrow' || (S.is !== 'faith' && S.is !== 'training') || !open(f, r, laid.items)) return undefined;
  const got = lay(f, r, S, laid);
  if (!got || classFaults(r, S, got.items).length) return undefined;
  let m = written.get(f.plan);
  if (!m) written.set(f.plan, (m = new Map()));
  m.set(r.i, S.is === 'faith' ? { topic: S.faith, v: /adventist/i.test(f.b.name ?? '') ? 1 : r.i } : { topic: S.topic, v: r.i, fire: S.fire });
  return got;
}
