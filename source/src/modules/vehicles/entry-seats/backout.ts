import { stepWay, type WayOut } from '../../characters/animcarin/across.ts';
import type { PlayerService } from '../../player/api.ts';
import { jackHolds } from '../carin/state.ts';
import { SPAN, slideOf, type Climbing, type Slide } from '../entry-slide/slide.ts';
import type { Car } from '../vehicle.ts';

type Climber = PlayerService & { boarding?: 'enter' | 'exit' | null; climbAt?: number; climbSide?: number };

const HALFWAY = 0.5;
const BRISK = 1.4;

export function backOutSide(P: Climber, v: Car) {
  const side = P.climbSide ?? 0, at = P.climbAt, own = v.cabin?.seats[0]?.at.x ?? 0;
  if (P.boarding !== 'enter' || at === undefined || at < 0 || side * own >= -0.2 || jackHolds(v)) return 0;
  const slide = P.character?.object && slideOf(P.character.object);
  return slide && slide.v === v && slide.k < HALFWAY ? side : 0;
}

const unwinding = new WeakMap<WayOut, Slide>();

export function retrace(way: WayOut | null, was: WayOut | undefined) {
  if (!way?.follow || !was?.follow) return;
  if (was.slide && !way.slide) {
    if (was.slide.k <= 0) was.slide.u = 0;
    way.follow = was.follow;
    unwinding.set(way, was.slide);
  } else if (way.slide) {
    const back = unwinding.get(was);
    if (back) way.slide.u = back.u;
  }
}

export function stepBack(way: WayOut | null, s: Climbing, dt: number) {
  const slide = way && unwinding.get(way);
  if (!slide || slide.u <= 0) return stepWay(way, s, dt);
  slide.u = Math.max(0, slide.u - (dt * BRISK) / SPAN);
  if (slide.k <= 0) slide.u = 0;
  s.update(0);
  s.step = 0;
  return true;
}
