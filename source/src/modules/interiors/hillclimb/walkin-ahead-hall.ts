
import type { AssetEntry } from '../../../core/assets.ts';
import type { Quality } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { MB } from './walkin-ahead-cap.ts';
import { AT_DOOR, SPRINT, type Door, type Seen, type Walker } from './walkin-ahead-choose.ts';

const TRADE = /^(bar|pub|tavern|cafe|coffee|restaurant|dining_room|dining|sales_floor|grocery_floor|retail|shop|store|salon_floor|salon|order_counter|dance_floor|nightclub|bakery|fast_food|food|taproom|brewery|bistro|deli|market|boutique|pharmacy|bookstore|checkout_counter|seating_area|booth)/;
const CIVIC = /academic|library|arena|dorm|religious|stadium|museum|transit|station|civic|hospital|school/;
const INSTITUTION = /^(uiuc|dining_hall|campus|apartments?|residential)$/;
const WHOLE = /^(commercial|retail|bar|restaurant|cafe|shop)$/;
const TAGGED = /^(shop|store|retail|restaurant|cafe|bar|pub|salon|tattoo|bakery|nightclub|fast_?food)$/;

export function isShop(s: HeroSpec, e?: Pick<AssetEntry, 'extra' | 'tags'>): boolean {
  if (s.behind || !s.exits?.length) return false;
  const kind = s.layout?.kind ?? '';
  if (CIVIC.test(kind) || CIVIC.test(s.b?.kind ?? '')) return false;
  const raw = (e?.extra?.interior ?? {}) as { kind?: unknown }, tags = (e?.tags ?? []).map(String);
  if (s.partial && tags.some((t) => INSTITUTION.test(t))) return false;
  if (!s.partial && WHOLE.test(typeof raw.kind === 'string' ? raw.kind : kind)) return true;
  let all = 0, trade = 0;
  for (const l of s.levels) for (const r of l.rooms) { all += r.area; if (TRADE.test(r.room?.kind ?? '')) trade += r.area; }
  return trade > all * 0.4 || (!s.partial && tags.some((t) => TAGGED.test(t)));
}

export const HALL_CAP: Record<Quality, number> = { low: 120 * MB, medium: 240 * MB, high: 450 * MB, ultra: 480 * MB };
export const HEAVY_CAP: Record<Quality, number> = { low: 160 * MB, medium: 320 * MB, high: 600 * MB, ultra: 700 * MB };
export const HEAVY_STEADY = 0.75, HEAVY_NEAR = 25;
export const HALL_HOLD = 60;
export const HEAVY_KEEP_S = 10, HEAVY_KEEP_M = 10;
export const HALL_GOAL = 45;

export const hallSeconds = (bytes: number) => 2 + bytes / MB / 70;
const FAR = 45, NEAR = 25, HAND = 2;
const INTO = 0.6, SQUARE = 0.8;
const HIT = 3, SPREAD = 0.15;
const CERTAIN = 14;
const ALONG = 20, BESIDE = 9, AFTER = 60;
const RISE = 5;

export function hallClass(bytes: number, q: Quality): 'plain' | 'heavy' | 'door' {
  return bytes <= (HALL_CAP[q] ?? HALL_CAP.high) ? 'plain' : bytes <= (HEAVY_CAP[q] ?? HEAVY_CAP.high) ? 'heavy' : 'door';
}

export const hallLead = (seconds: number, speed: number, scale = 1) => Math.min(FAR * scale, Math.max(NEAR * scale, (seconds + HAND) * speed));

export function judgeHall<K, T>(w: Walker, door: Door<K, T>, scale = 1): Seen<K, T> {
  const { m } = w, dx = door.x - m.x, dz = door.z - m.z, d = Math.hypot(dx, dz), n = d || 1;
  const steered = w.ws !== undefined && w.wx !== undefined && w.wz !== undefined;
  const sp = steered ? w.ws! : m.speed, look = (dx * w.lx + dz * w.lz) / n;
  const front = -(dx * door.fx + dz * door.fz), side = Math.abs(dx * door.fz - dz * door.fx);
  const fair = Math.abs(door.y - w.y) < RISE && front > -1.5;
  let cost = d + AFTER, sure = false, sign = false, guess = false, ahead = false;
  if (fair && sp > 0.8) {
    let vx = steered ? w.wx! : m.vx, vz = steered ? w.wz! : m.vz;
    const v = Math.hypot(vx, vz) || 1; vx /= v; vz /= v;
    const along = dx * vx + dz * vz, miss = Math.abs(dx * vz - dz * vx), into = -(vx * door.fx + vz * door.fz);
    const sprint = sp > SPRINT || m.speed > SPRINT, strict = sprint || (!!door.heavy && d >= HEAVY_NEAR);
    const hit = into > 0.2 ? Math.abs((dx - (vx * Math.max(0, front)) / into) * door.fz - (dz - (vz * Math.max(0, front)) / into) * door.fx) : Infinity;
    if (along > 0 && d < hallLead(door.hall ?? 5, sp, scale) && into > (strict ? SQUARE : INTO) && hit < (strict ? HIT * 0.7 : HIT) + d * (strict ? SPREAD / 2 : SPREAD)) {
      cost = d + hit * 2; guess = sign = ahead = true; sure = d < CERTAIN;
    } else if (!sprint && !door.heavy && along > 5 && d < ALONG * scale && miss < BESIDE) {
      cost = AFTER + Math.abs(along - 15) + miss; guess = ahead = true;
    }
  } else if (fair) {
    const gaze = look > 0.9 && -(w.lx * door.fx + w.lz * door.fz) > 0.6;
    sure = d < AT_DOOR && side < 3 && m.still >= 1 && look > 0.5;
    guess = sign = sure || (gaze && d < 10 && m.still >= 1 && !door.heavy);
    cost = sure || sign ? d : d + AFTER;
  }
  return { door, d, cost, sure, guess, sign, ahead, leans: sign, crowd: 0 };
}

export class Steady<K> {
  private k: K | null = null; private since = 0; private last = -Infinity;
  holds(k: K, t: number, hold = 0.5) {
    if (k !== this.k || t - this.last > 1) { this.k = k; this.since = t; }
    this.last = t;
    return t - this.since >= hold;
  }
}
