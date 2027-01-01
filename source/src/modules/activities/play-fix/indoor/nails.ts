import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import { beside, dist, yawTo } from '../../../indoorlife/grid.ts';
import { seatsOf } from '../../../indoorlife/rooms.ts';
import type { SurveyItem } from '../../../interiors/api.ts';

export interface Perch { top: number; yaw: number; low: boolean }

export interface NailSet {
  room: number; at: XZ; yaw: number; top: number; stands: XZ[];
  aide: XZ; perch: Perch;
  rank: number;
}

const src = (it: SurveyItem) => it.src ?? it.kind;
const ahead = (at: XZ, yaw: number, p: XZ) => -Math.sin(yaw) * (p[0] - at[0]) - Math.cos(yaw) * (p[1] - at[1]);
const aside = (at: XZ, yaw: number, p: XZ) => Math.cos(yaw) * (p[0] - at[0]) - Math.sin(yaw) * (p[1] - at[1]);
const stool = (it: SurveyItem) => it.kind === 'stool';

export function nailSets(items: readonly SurveyItem[], feet: boolean): NailSet[] {
  const seats = items.filter((i) => i.y <= 0.3 && /^(chair|office_chair|stool|armchair)$/.test(i.kind));
  const out: NailSet[] = [];
  for (const it of items) {
    if (it.y > 0.3) continue;
    const [w, , d] = it.size;
    if (/manicure/.test(src(it))) {
      const by = seats.filter((q) => q.room === it.room && q.kind !== 'armchair' && Math.abs(aside(it.at, it.yaw, q.at)) < w / 2 && Math.abs(ahead(it.at, it.yaw, q.at)) < d / 2 + 0.8);
      const a = by.find((q) => ahead(it.at, it.yaw, q.at) > 0), b = by.find((q) => ahead(it.at, it.yaw, q.at) < 0);
      if (!a || !b) continue;
      const [mine, theirs] = stool(a) && !stool(b) ? [b, a] : [a, b];
      const yaw = yawTo(mine.at, theirs.at), Q = (f: number, r = 0) => beside(mine.at, yaw, f, r);
      out.push({ room: it.room, at: mine.at, yaw, top: topOf(mine), stands: [Q(0, 0.7), Q(0, -0.7), Q(-0.7)], aide: theirs.at, perch: { top: topOf(theirs), yaw: yaw + Math.PI, low: false }, rank: feet ? 1 : 0 });
    } else if (it.kind === 'armchair') {
      const own = /pedicure/.test(src(it));
      const s = seats.find((q) => stool(q) && q.room === it.room && Math.abs(aside(it.at, it.yaw, q.at)) < 0.35 && ahead(it.at, it.yaw, q.at) > d / 2 && ahead(it.at, it.yaw, q.at) < d / 2 + 0.9);
      if (!s) continue;
      const at = own ? beside(it.at, it.yaw, -0.3) : seatsOf(it)[0]?.at ?? it.at, Q = (f: number, r = 0) => beside(it.at, it.yaw, f, r);
      out.push({ room: it.room, at, yaw: it.yaw, top: own ? 0.72 : topOf(it), stands: [Q(d / 2 + 0.4, w / 2 + 0.3), Q(d / 2 + 0.4, -w / 2 - 0.3), Q(0, w / 2 + 0.45), Q(0, -w / 2 - 0.45)], aide: s.at, perch: { top: topOf(s), yaw: it.yaw + Math.PI, low: true }, rank: feet ? 0 : 1 });
    }
  }
  return out;
}

const topOf = (it: SurveyItem) => 0.46 + (seatsOf(it)[0]?.lift ?? 0);

export const perched = (p: Perch, anim: Anim): Anim => (anim === 'talk' ? (p.low ? 'sit' : 'sit_talk') : p.low ? 'sit_low' : 'sit_work');
export const client = (p: Perch): Anim => (p.low ? 'sit' : 'sit_table');

export const inFront = (at: XZ, yaw: number, aide: XZ | undefined) => !!aide && ahead(at, yaw, aide) > 0.5 * dist(at, aide);

export const SIDE_VIEWS = [1.3, -1.3, 1.0, -1.0, 1.9, -1.9, 0.7, -0.7, 2.4, -2.4];

export function crowded(crowd: readonly XZ[], eye: XZ, a: XZ, b: XZ, gap: (p: XZ, a: XZ, b: XZ) => number) {
  let v = 0;
  for (const q of crowd) v += 6 * Math.max(0, 1.2 - dist(q, eye)) + 5 * Math.max(0, 0.8 - Math.min(gap(q, eye, a), gap(q, eye, b)));
  return v;
}
