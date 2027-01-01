

import type { Polygon, XZ } from '../../../core/data.ts';
import type { Anim } from '../../characters/api.ts';
import { isSeated } from '../../characters/climb/indoor/names.ts';
import { beside, dist, segGap, yawTo } from '../../indoorlife/grid.ts';
import { clamp, edgeDist, inPoly, rectOf, type Rect } from '../geom.ts';
import type { Figure } from '../hero-crowd.ts';
import type { HeroLevel, HeroSpec, Place } from '../hero-spec.ts';

export type WalkStopSpec = XZ | { at: XZ; yaw?: number; anim?: string; wait?: number };
export interface WalkSpec {
  area?: XZ[] | Polygon;
  stops?: WalkStopSpec[];
  wait?: number;
}
declare module '../api.ts' {
  interface HeroPlace {
    walk?: WalkSpec | false;
  }
}

export interface WalkStop { at: XZ; yaw?: number; act?: Anim; wait?: number }
export interface WalkBounds { area: Polygon | null; box: Rect | null; stops: WalkStop[]; wait?: number;   own: boolean }

const ACTS = new Set(['idle', 'phone', 'talk', 'interact', 'drink', 'check_watch']);
const RESTS: Anim[] = ['idle', 'phone', 'check_watch', 'idle'];
const MOST = 32;
const SLACK = 0.5;

const people = new WeakMap<object, WalkBounds | false>();
const floors = new WeakMap<object, WalkBounds>();

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && v.every(fin);
const secs = (v: unknown) => (fin(v) ? { wait: clamp(v, 2, 300) } : {});

function parse(v: unknown, [ox, , oz]: number[], own: boolean): WalkBounds | null {
  const o = obj(v), xz = ([x, z]: XZ): XZ => [x + ox, z + oz];
  const rings = (Array.isArray(o.area) && is2(o.area[0]) ? [o.area] : o.area) as unknown;
  const area = Array.isArray(rings) && rings.length && rings.every((r) => Array.isArray(r) && r.length >= 3 && r.every(is2)) ? (rings as Polygon).map((r) => r.map(xz)) as Polygon : null;
  const stops: WalkStop[] = [];
  for (const q of Array.isArray(o.stops) ? o.stops.slice(0, MOST) : []) {
    const s = is2(q) ? { at: q } : obj(q);
    if (!is2(s.at)) continue;
    stops.push({ at: xz(s.at), ...(fin(s.yaw) && { yaw: s.yaw }), ...(typeof s.anim === 'string' && ACTS.has(s.anim) && { act: s.anim as Anim }), ...secs(s.wait) });
  }
  if (!area && !stops.length) return null;
  return { area, box: area && rectOf(area[0]), stops, ...secs(o.wait), own };
}

export function readWalks(spec: HeroSpec, s: Obj, place: (v: unknown) => Place | null) {
  const warn = (what: string) => console.warn(`[interiors] ${spec.id}: walk of ${what} has no usable area or stops`);
  for (const q of list(s.levels)) {
    const l = q.walk === undefined ? undefined : spec.levels.find((l) => l.level === q.level);
    if (!l) continue;
    const w = parse(q.walk, spec.origin, false);
    if (w) floors.set(l, w); else warn(`level ${l.level}`);
  }
  let i = 0;
  list(s.people).forEach((q, n) => {
    if (!place(q)) return;
    const p = spec.people[i++];
    if (q.walk === undefined || !p) return;
    const w = q.walk === false ? null : parse(q.walk, spec.origin, true);
    if (!w && q.walk !== false) warn(`people[${n}]`);
    people.set(p, w ?? false);
  });
}

export const walkOf = (p: object, l: HeroLevel): WalkBounds | false | undefined => people.get(p) ?? floors.get(l);

interface Stop { at: XZ; look: XZ; act: Anim }
interface Walker { f: Figure; y: number; wait: number; goal: XZ | null; stop: Stop; actor: { position: { x: number; z: number } } }
export interface Ground {
  me: XZ; rnd: () => number; all: Figure[]; walkers: Walker[]; doors: XZ[];
  passable(a: XZ, b: XZ, y: number): boolean;
  stands(q: XZ, y: number): boolean;
  openWay(at: XZ, yaw: number, y: number): number;
  home(f: Figure): Stop;
}
const pos = (s: Walker): XZ => [s.actor.position.x, s.actor.position.z];
const turn = new WeakMap<object, number>();
const stays = new WeakMap<Stop, number>();

const inside = (w: WalkBounds, q: XZ, slack = 0) => !w.area || inPoly(w.area, q[0], q[1]) || (slack > 0 && edgeDist(w.area, q[0], q[1]) < slack);

export function within(w: WalkBounds, a: XZ, b: XZ) {
  if (!w.area) return true;
  if (!inside(w, b, SLACK)) return false;
  const d = dist(a, b), n = Math.max(1, Math.ceil(d / 0.4));
  let entered = inside(w, a);
  for (let i = 1; i < n; i++) {
    const q: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
    if (inside(w, q)) entered = true;
    else if (entered && !inside(w, q, SLACK)) return false;
  }
  return true;
}

export function sent(all: Figure[], l: HeroLevel, me: XZ, unfit: Set<Figure>) {
  return all.filter((f) => {
    const w = people.get(f.p);
    return w && f.off && !f.now && f.opts && f.room && f.p.level === l.level && !unfit.has(f) && !isSeated(f.opts.anim ?? '');
  }).map((f) => ({ f, d: dist(f.p.at, me) })).filter((c) => c.d < 26 && c.d > 1.2).sort((a, b) => a.d - b.d).map((c) => c.f);
}

export function canLeave(w: WalkBounds, p: Place, g: Pick<Ground, 'passable' | 'stands'>) {
  if (w.stops.length) return w.stops.some((s) => dist(s.at, p.at) > 0.8 && within(w, p.at, s.at) && g.passable(p.at, s.at, p.y) && g.stands(s.at, p.y));
  for (let i = 0; i < 16; i++) {
    const q = beside(p.at, i * 0.785, i < 8 ? 2.5 : 1.6);
    if (inside(w, q) && g.passable(p.at, q, p.y)) return true;
  }
  return false;
}

export function nextStop(w: WalkBounds, s: Walker, g: Ground, kept: XZ[]): Stop | null {
  const from = pos(s), home = s.f.p.at, r = g.rnd, me = g.me;
  const others: XZ[] = [];
  for (const f of g.all) if (f.off && !f.now && Math.abs(f.p.y - s.y) < 1.5) others.push(f.p.at);
  for (const o of g.walkers) if (o !== s) { others.push(pos(o)); if (o.goal) others.push(o.goal); }
  const free = (to: XZ, room: number) => dist(to, me) >= 1.2 && segGap(me, from, to) >= Math.min(0.9, dist(me, from) - 0.05)
    && !others.some((q) => dist(q, to) < room || segGap(q, from, to) < Math.min(0.55, dist(q, from) - 0.05))
    && within(w, from, to) && g.passable(from, to, s.y) && g.stands(to, s.y);
  const rest = () => RESTS[Math.floor(r() * RESTS.length) % RESTS.length];
  const stop = (q: WalkStop): Stop => {
    const o: Stop = { at: q.at, look: beside(q.at, q.yaw ?? g.openWay(q.at, yawTo(from, q.at), s.y), 3), act: q.act ?? rest() };
    const t = q.wait ?? w.wait;
    if (t) stays.set(o, t);
    return o;
  };

  if (w.stops.length) {
    const round = w.own ? w.stops.filter((q) => dist(q.at, home) > 0.8) : w.stops;
    const n = round.length + (w.own ? 1 : 0);
    let i = turn.get(s.f);
    if (i === undefined || (!w.own && dist(from, home) < 0.5)) {
      i = w.own ? n - 1 : round.map((q, k) => k).sort((a, b) => dist(round[a].at, from) - dist(round[b].at, from))[0] - 1;
    } else if (w.own && dist(from, home) < 0.5) i = n - 1;
    for (let k = 1; k <= n; k++) {
      const j = (i + k) % n, back = j === round.length, q = back ? { at: home } : round[j];
      if (dist(from, q.at) < 0.8 || !free(q.at, 0.8)) continue;
      turn.set(s.f, j);
      if (!back) return stop(q);
      const o = g.home(s.f);
      if (w.wait) stays.set(o, w.wait);
      return o;
    }
    return null;
  }

  const b = w.box!, size = Math.hypot(b.x1 - b.x0, b.z1 - b.z0), least = clamp(size * 0.35, 1.2, 3);
  const keep = [...g.doors, ...kept];
  if (dist(from, home) > least && r() < 0.4 && free(home, 0.8)) {
    const o = g.home(s.f);
    if (w.wait) stays.set(o, w.wait);
    return o;
  }
  for (let k = 0, tries = 0; k < 60 && tries < 12; k++) {
    const q: XZ = [b.x0 + r() * (b.x1 - b.x0), b.z0 + r() * (b.z1 - b.z0)], d = dist(from, q);
    if (d < least || d > 14 || !inside(w, q) || keep.some((o) => dist(o, q) < 1.5)) continue;
    tries++;
    if (free(q, 1)) return stop({ at: q });
  }
  return null;
}

export function stay(w: WalkBounds | false | undefined, s: Walker, ok: boolean, rnd: () => number) {
  if (!w) return;
  const t = stays.get(s.stop) ?? w.wait;
  s.wait = !ok ? 3 + rnd() * 3 : t ?? 8 + rnd() * 10;
}
