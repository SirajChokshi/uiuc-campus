

import { intrusionOf, PEOPLE, VEHICLES } from '../../../core/intrusion.ts';
import { outlook, type StreetLife } from '../../../core/outlook.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { frontOf, inRooms, Sight, type Front } from './street-view.ts';

export interface Budget { cars: number; parked: number; people: number; bodies: number; carReach: number; walkReach: number }
export const BUDGETS: Record<Quality, Budget> = {
  low: { cars: 4, parked: 2, people: 12, bodies: 1, carReach: 70, walkReach: 40 },
  medium: { cars: 6, parked: 3, people: 18, bodies: 2, carReach: 85, walkReach: 50 },
  high: { cars: 8, parked: 4, people: 24, bodies: 3, carReach: 100, walkReach: 60 },
  ultra: { cars: 10, parked: 6, people: 32, bodies: 4, carReach: 110, walkReach: 70 },
};

export const STEP = 1 / 20, CHOOSE = 0.25;
const CLOSE = 18, CURB = 45;
const WALK = 3, STAND = 8, UNSEEN = 10;

interface V3 { x: number; y: number; z: number }
interface Node { visible: boolean; type?: string; children: Node[] }
export interface Car { position: V3; size: V3; yaw: number; speed: number; driver: string; owner: string; kinematic?: boolean; object: Node; sheltered?: boolean; indoor?: boolean }
export interface Walker { position: V3; state: string; alive?: boolean; sheltered?: boolean; group?: { members: Walker[] } | null }

const standing = (s: string) => s === 'idle' || s === 'sit' || s === 'chat' || s === 'phone';
const carries = (o: Node): boolean => {
  for (let i = 0; i < o.children.length; i++) { const c = o.children[i]; if (c.type !== 'Object3D') return true; }
  return false;
};

interface Pick<T> { t: T; score: number }
const byScore = (a: Pick<unknown>, b: Pick<unknown>) => a.score - b.score;

export class Life implements StreetLife {
  readonly sight = new Sight();
  private clear = new Sight(0.5);
  readonly budget: Budget;
  front: Front;
  readonly shownCars = new Set<Car>();
  readonly shownPeople = new Set<Walker>();
  private bodied = new Set<Walker>();
  readonly ctx: Ctx;
  private calm = true;
  private owed = 0;
  private wait = 0;
  private people: readonly Walker[] = [];
  private hidden = new Set<Car>();
  private moved: { v: Car; x: number; z: number }[] = [];
  private picks: Pick<Car>[] = [];
  private crowd: Pick<Walker>[] = [];

  constructor(ctx: Ctx, front: Front) {
    this.ctx = ctx; this.front = front;
    this.budget = BUDGETS[ctx.config?.quality] ?? BUDGETS.high;
  }

  get coarse() { return !outlook.parked; }

  turn(front: Front) { if (front.level !== this.front.level) { this.front = front; this.wait = 0; } }

  tick(dt: number, calm: boolean) {
    if (this.calm && !calm) this.owed = 0;
    this.calm = calm;
    const p = this.ctx.camera.position;
    if ((this.wait -= dt) <= 0 || Math.abs(p.x - this.sight.x) + Math.abs(p.z - this.sight.z) > 6) { this.wait = CHOOSE; this.choose(); }
  }

  pace(name: string, dt: number, late: boolean) {
    if (name === 'streetlife') return -1;
    if (name !== 'traffic' || late || !this.calm || dt <= 0) return dt;
    this.owed += dt;
    if (this.owed < STEP - 1e-4) return -1;
    const d = this.owed; this.owed = 0;
    return d;
  }

  draw(run: () => void) {
    const lead = this.calm ? Math.min(this.owed, STEP) : 0;
    if (lead > 0) for (const v of this.shownCars) {
      if (v.owner !== 'traffic' || !v.kinematic || v.speed === 0) continue;
      const p = v.position, d = v.speed * lead;
      this.moved.push({ v, x: p.x, z: p.z });
      p.x -= Math.sin(v.yaw) * d; p.z -= Math.cos(v.yaw) * d;
    }
    try { run(); } finally {
      for (const m of this.moved) { m.v.position.x = m.x; m.v.position.z = m.z; }
      this.moved.length = 0;
    }
  }

  draws(v: object) { return outlook.parked || this.shownCars.has(v as Car); }

  watch(all: readonly object[]) {
    if (this.people !== all) { this.people = all as readonly Walker[]; this.choose(); }
  }

  walks(o: object) {
    const a = o as Walker;
    if (this.shownPeople.has(a)) return standing(a.state) ? STAND : WALK;
    return a.state === 'cross' || a.state === 'dodge' || a.state === 'flee' ? UNSEEN : 0;
  }
  shows(a: object) { return this.shownPeople.has(a as Walker); }
  bodies(a: object) { return this.bodied.has(a as Walker); }

  stop() {
    for (const v of this.hidden) this.reveal(v);
    this.hidden.clear(); this.shownCars.clear(); this.shownPeople.clear(); this.bodied.clear();
    this.owed = 0;
  }

  private reveal(v: Car) { if (!v.sheltered) v.object.visible = true; }

  choose() {
    const c = this.ctx, cam = c.camera, e = cam.matrixWorld.elements, l = this.front.level, B = this.budget, S = this.sight;
    const x = cam.position.x, z = cam.position.z, m = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / m, fz = -e[10] / m;
    S.aim(this.front, x, z); this.clear.aim(this.front, x, z);
    const R = intrusionOf(c).now;

    const cars = (c.services.vehicles?.all ?? []) as readonly Car[], picks = this.picks;
    picks.length = 0;
    for (const v of cars) {
      if (v.sheltered || v.indoor) continue;
      const p = v.position, dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), driven = v.driver !== 'none', was = this.shownCars.has(v);
      if (d > (driven ? B.carReach : CURB) || (!driven && v.size.x < 1.2) || Math.abs(p.y - l.y) > 12) continue;
      const r = v.size.z / 2 + (was ? 4 : 1);
      const ahead = driven ? v.speed * 0.6 : 0;
      if (!S.sees(p.x, p.z, r) && !(ahead && S.sees(p.x - Math.sin(v.yaw) * ahead, p.z - Math.cos(v.yaw) * ahead, r))) continue;
      if (inRooms(l, p.x, p.y, p.z) || R?.intrudes(VEHICLES, p.x, p.y, p.z, v.size.x, v.size.y, v.size.z, v.yaw)) continue;
      const behind = (dx * fx + dz * fz) / (d || 1) < 0.3;
      picks.push({ t: v, score: d + (behind ? 25 : 0) + (this.clear.sees(p.x, p.z, r) ? 0 : 15) - (was ? 15 : 0) });
    }
    picks.sort(byScore);
    this.shownCars.clear();
    let driven = 0, parked = 0;
    for (const { t } of picks) if (t.driver !== 'none' ? driven++ < B.cars : parked++ < B.parked) this.shownCars.add(t);
    for (const v of this.hidden) if (this.draws(v)) { this.reveal(v); this.hidden.delete(v); }
    if (!outlook.parked) for (const v of cars) if (v.object.visible && !this.shownCars.has(v) && carries(v.object)) { v.object.visible = false; this.hidden.add(v); }

    const crowd = this.crowd;
    crowd.length = 0;
    for (const a of this.people) {
      if (a.alive === false || a.sheltered) continue;
      const p = a.position, dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz), was = this.shownPeople.has(a);
      if (d > B.walkReach + (was ? 5 : 0) || Math.abs(p.y - l.y) > 10) continue;
      if (!S.sees(p.x, p.z, was ? 4 : 1.5)) continue;
      if (inRooms(l, p.x, p.y, p.z, 0.3) || R?.room(p.x, p.y, p.z, 1.7, PEOPLE)) continue;
      const behind = (dx * fx + dz * fz) / (d || 1) < 0.3;
      crowd.push({ t: a, score: d + (behind ? 20 : 0) + (this.clear.sees(p.x, p.z, 1) ? 0 : 15) + (standing(a.state) ? 12 : 0) - (was ? 15 : 0) });
    }
    crowd.sort(byScore);
    const had = this.bodied; this.bodied = new Set();
    this.shownPeople.clear();
    for (const { t } of crowd) {
      if (this.shownPeople.size >= B.people) break;
      this.shownPeople.add(t);
      if (t.group) for (const g of t.group.members) if (g.alive !== false && !g.sheltered && this.shownPeople.size < B.people + 3 && !inRooms(l, g.position.x, g.position.y, g.position.z, 0.3) && !R?.room(g.position.x, g.position.y, g.position.z, 1.7, PEOPLE)) this.shownPeople.add(g);
      if (had.has(t) && Math.hypot(t.position.x - x, t.position.z - z) < CLOSE + 4) this.bodied.add(t);
    }
    for (const { t } of crowd) {
      if (this.bodied.size >= B.bodies) break;
      if (this.shownPeople.has(t) && Math.hypot(t.position.x - x, t.position.z - z) < CLOSE) this.bodied.add(t);
    }
    picks.length = 0; crowd.length = 0;
  }
}

let now: Life | null = null;

export function keepStreet(ctx: Ctx | undefined, spec: HeroSpec, l: HeroLevel | null) {
  const front = ctx?.camera?.matrixWorld && l && outlook.thin ? frontOf(spec, l) : null;
  if (front && now && outlook.life === now && now.ctx === ctx) { now.turn(front); return; }
  outlook.life?.stop(); outlook.life = now = null;
  if (!front) return;
  now = outlook.life = new Life(ctx!, front);
  outlook.still = false;
  now.choose();
}
