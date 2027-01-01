import { edgeDist, inPoly } from '../geom.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { toldAt } from './stack-align.ts';
import { coresOf } from './staircore-spec.ts';
import { landingFault } from './walkstair-dips.ts';
import { agree, walksOf, type WalkStair } from './walkstair-spec.ts';

const NEAR = 0.05;
const MOST = 1.5;
const MOVE = 12;

function most(ys: number[], prefer: number[]) {
  const near = (l: number[], y: number) => l.filter((v) => Math.abs(v - y) < NEAR).length;
  return ys.reduce((m, y) => (near(ys, y) > near(ys, m) || (near(ys, y) === near(ys, m) && near(prefer, y) > near(prefer, m)) ? y : m));
}

function landings(s: HeroSpec, l: HeroLevel): number[] {
  return coresOf(s).filter((c) => c.levels.includes(l.level)).flatMap((c) => {
    const ends = s.stairs.flatMap((k) => [k.at, k.to]).filter((p) => p.level === l.level && (inPoly(c.outline, ...p.at) || edgeDist(c.outline, ...p.at) < 0.5)).map((p) => p.y);
    const ys = (ends.length ? ends : c.rooms.filter((r) => r.level === l.level).map((r) => r.y)).filter((y) => Math.abs(y - l.y) <= MOST);
    return ys.length ? [most(ys, [l.y])] : [];
  });
}

export function coreLevel(specs: readonly HeroSpec[], level: number, stairs: readonly WalkStair[] = specs.flatMap((s) => walksOf(s))): number | undefined {
  const lands: number[] = [], doors: number[] = [];
  let own: number | undefined;
  for (const s of specs) {
    const l = s.levels.find((q) => floorOf(s, q.level) === level && coresOf(s).some((c) => c.levels.includes(q.level)));
    if (!l) continue;
    own ??= l.y;
    lands.push(...landings(s, l));
    for (const k of s.hops) if (k.leave && k.at.level === l.level && k.to.level === level && (k.id !== 'onward' || k.label)) doors.push(toldAt(k) ?? k.at.y);
  }
  if (own === undefined) return undefined;
  const land = lands.length ? most(lands, [own]) : own, door = doors.length ? most(doors, [land]) : land;
  const here = stairs.filter((w) => w.hop.to.level === level && !w.level && Math.abs(w.y - own!) <= MOVE);
  const walked = here.filter((w) => !landingFault(w, level, w.y, w.rooms?.() ?? [], here)).map((w) => w.y);
  if (!walked.length) return door;
  const y = most(walked, walked.some((q) => agree(q, own!)) ? [own] : [door]);
  return agree(y, own) ? own : y;
}
