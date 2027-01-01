import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { Contact } from '../../missions/jobs.ts';
import type { Leg } from '../../missions/leg.ts';
import type { PackHost, PlanScript, Session } from '../../packs.ts';
import { leftOver } from '../../nmission/linger.ts';
import { offstage } from '../../packs/story/sight.ts';
import { kit } from '../../plan.ts';
import type { Area, Keep, QuestSet, QuestWorld } from '../api.ts';
import { offered } from '../hooks.ts';
import { farewell, guest, layer, layoutOf, lend, noticed, rideKeep, safely, shift, xz, type Guest } from './keep.ts';
import { castLook, fitsLook } from '../persona.ts';

export const OPENING = 'tours:opening';
const COLOR = '#ff6a13', RULES = { scale: 0 };
const REACH = 200;

export function courseOf(leg: Leg): XZ[] {
  const c = leg.course, out: XZ[] = [];
  for (let s = 0; s < c.length; s += 30) out.push(c.sample(s).at);
  out.push(c.sample(c.length).at);
  return out;
}

export function welcomeSpots(leg: Leg, sites: PackHost['sites']): Contact[] {
  const c = leg.course, m = c.sample(c.length), off = leg.car ? Math.max(6, m.width / 2 + 2) : 4.5, out: Contact[] = [];
  [-1, 1].forEach((side, i) => {
    const at = sites.open([m.at[0] - m.dz * off * side, m.at[1] + m.dx * off * side], 6, 0.8);
    if (c.project(at).d < 3) return;
    out.push({ at, yaw: kit.yawTo(at, m.at), appearance: castLook({ seed: 812 + i * 31, outfit: 'student', shirt: i ? '#13294b' : '#ff5f05' }, { role: 'greeter' }), anim: 'cheer' });
  });
  return out;
}

interface Waiting { id: string; c: Contact; k: Keep<Guest | null>; g?: Guest | null }

export class OpeningWorld {
  readonly set: QuestSet;
  private w: QuestWorld;
  private h: PackHost;
  private ctx: Ctx;
  private leg: Leg;
  private kind: VehicleKind;
  private path: XZ[];
  private id = 'ride';
  private early = true;
  private crowd: Waiting[] = [];
  private rolling = false;
  private clock = 0;
  private hand?: (v: Vehicle) => void;

  static stage(w: QuestWorld, h: PackHost, leg: Leg, script: PlanScript) {
    if (!h?.ctx?.services?.vehicles || !layer(h.ctx)) return undefined;
    return safely(() => new OpeningWorld(w, h, leg, script), undefined);
  }

  private constructor(w: QuestWorld, h: PackHost, leg: Leg, script: PlanScript) {
    this.w = w; this.h = h; this.ctx = h.ctx; this.leg = leg; this.kind = leg.car ? 'hatchback' : 'bike';
    this.path = courseOf(leg);
    const area: Area = { path: this.path, r: 6 };
    this.set = w.take({ key: OPENING, area, layout: layoutOf([this.path[0], this.path[this.path.length - 1]]) });
    if (offered(this.ctx).traffic) script.traffic = 1;
    const start = this.start();
    if (leg.car) this.set.clear({ parked: true }, { at: start.at, r: 8 });
    const left = this.set.get<Vehicle>('ride');
    if (left && (dist(xz(left), start.at) < 40 || left.driver === 'player')) this.take(left);
    const peds = this.ctx.services.pedestrians;
    if (peds?.spawnActor) welcomeSpots(leg, h.sites).forEach((c, i) => {
      const id = `welcome${i}`, look = castLook(c.appearance, { role: 'greeter' }, this.ctx.services.characters);
      const k = guest(this.ctx, h.sites, this.set, id, {
        role: 'extra',
        make: () => peds.spawnActor!(h.ground(c.at), c.yaw, { appearance: look, gender: look.gender, role: look.role, anim: 'idle', indoor: false, greet: false, invulnerable: true, unseen: w.seen(c.at, 1) }),
        fits: (a) => dist(xz(a), c.at) < 25,
        look,
        bye: farewell(this.ctx, (won) => (won ? 4 : 0.5)),
      });
      const q: Waiting = { id, c, k };
      const had = this.set.get<Guest>(id)?.a, was = had && fitsLook(had, look) ? had : undefined;
      if (was && dist(xz(was), c.at) < 25) q.g = this.set.keep(id, k);
      this.crowd.push(q);
    });
  }

  private start() { const c = this.leg.course, q = c.sample(8); return { at: c.sample(0).at, yaw: yawFromDir(q.dx, q.dz) }; }

  private spot(at: XZ, yaw: number): { at: XZ; yaw: number; y?: number } {
    const V = this.ctx.services.vehicles, crowded = V.near(at[0], at[1], 1.5).length > 0 || this.h.sites.blocked(at, 0.5);
    const s = crowded || this.leg.car ? V.findSpawnSpot?.(this.kind, at[0], at[1], { yaw, radius: 20, where: this.leg.car ? 'curb' : 'any' }) : null;
    return s ? { at: [s.x, s.z], yaw: s.yaw, y: s.y } : { at, yaw };
  }
  private make(at: XZ, yaw: number) {
    const s = this.spot(at, yaw);
    return this.ctx.services.vehicles.spawn(this.kind, s.at[0], s.at[1], s.yaw, { owner: 'activities', color: COLOR, driver: 'none', y: s.y }) ?? null;
  }
  private handOn = (v: Vehicle) => this.hand?.(v);
  begin(s: Session) { const d = (s as unknown as { d?: { keep?(v: Vehicle): void } }).d; if (d?.keep) this.hand = (v) => d.keep!(v); }

  ride(at: XZ, yaw: number, moved: boolean): Vehicle | null {
    const V = this.ctx.services.vehicles;
    this.early = false;
    const old = this.set.get<Vehicle>(this.id) ?? null;
    if (old && V.all.includes(old)) {
      if (old.driver === 'player' || (!moved && dist(xz(old), at) < 40)) return this.take(old);
      if (noticed(this.ctx, xz(old))) this.id = `${this.id}+`;
      else { const s = this.spot(at, yaw); shift(this.ctx, old, s.at, s.yaw, s.y); return this.take(old); }
    }
    return lend(this.ctx, this.set, this.id, { make: () => this.make(at, yaw), fits: () => false, rules: RULES, hand: this.handOn });
  }
  private take(v: Vehicle) { return lend(this.ctx, this.set, this.id, { make: () => v, fits: (q) => q === v, rules: RULES, hand: this.handOn }); }

  nearby(fits: (v: Vehicle) => boolean): Vehicle | null {
    const p = this.h.here;
    const free = this.ctx.services.vehicles.near(p[0], p[1], 30).filter((v) => v.owner === 'activities' && v.driver === 'none' && !leftOver(v) && fits(v));
    return free.sort((a, b) => dist(xz(a), p) - dist(xz(b), p))[0] ?? null;
  }

  resumed(v: Vehicle | null) {
    this.early = false;
    const old = this.set.get<Vehicle>(this.id);
    if (old && old === v) return this.take(old);
    if (old && old.driver !== 'player') this.set.release(this.id, 'leave');
    this.id = 'ride-on';
    return v && v.owner === 'activities' ? this.set.keep(this.id, rideKeep(this.ctx, { make: () => v, fits: () => true, hand: this.handOn })) : v;
  }

  bring(old: Vehicle | null, at: XZ, yaw: number): Vehicle | null {
    const V = this.ctx.services.vehicles, here = this.h.here, live = old && V.all.includes(old) && old.driver === 'none' ? old : null;
    if (live && noticed(this.ctx, xz(live)) && dist(xz(live), here) <= 60) return live;
    if (dist(at, here) > 20) {
      const c = this.leg.course, on = c.project(here);
      if (on.d < 15) { const q = c.sample(Math.min(c.length, on.s + (this.leg.car ? 6 : 3))); at = q.at; yaw = yawFromDir(q.dx, q.dz); }
    }
    const to = this.w.seen(at, 2) ? this.hidden(here, at) : at;
    if (live && !noticed(this.ctx, xz(live))) { const s = this.spot(to, yaw); shift(this.ctx, live, s.at, s.yaw, s.y); return live; }
    if (live) {
      if (this.set.get(this.id) === live) this.set.release(this.id, 'leave'); else this.w.letGo(live);
      this.id = `${this.id}+`;
    }
    return lend(this.ctx, this.set, this.id, { make: () => this.make(to, yaw), fits: () => false, rules: RULES, hand: this.handOn });
  }
  private hidden(here: XZ, at: XZ): XZ {
    if (this.leg.car) return at;
    const c = this.leg.course, on = c.project(here);
    if (on.d < 15) for (const k of [-6, -9, 9, -12, 12]) { const q = c.sample(Math.max(0, Math.min(c.length, on.s + k))).at; if (dist(q, here) > 4 && !this.w.seen(q, 2)) return q; }
    return offstage(this.ctx, this.h.sites, here, [9, 12, 15]) ?? at;
  }

  go(v: Vehicle | null) {
    this.rolling = true;
    if (this.early) this.resumed(v);
    const has = offered(this.ctx), { car, onRoad } = this.leg, lane: Area = { path: this.path, r: car ? 20 : 8 };
    if (!car) this.set.clear({ people: 0.3 }, lane);
    if (has.traffic && (car || onRoad)) this.set.clear({ traffic: car ? 0.5 : 0.3 }, { path: this.path, r: 25 });
    this.set.clear({ buses: true }, { path: this.path, r: 12 });
    for (const q of this.crowd) q.g?.a?.play('cheer');
    this.clock = 0;
    this.tick(0);
  }
  tick(dt: number) {
    if ((this.clock -= dt) > 0) return;
    this.clock = 0.5;
    const here = this.h.here;
    if (this.early && !this.set.get('ride')) {
      const s = this.start();
      if (dist(here, s.at) < REACH && !this.w.seen(s.at, 2)) lend(this.ctx, this.set, 'ride', { make: () => this.make(s.at, s.yaw), fits: () => true, rules: RULES, hand: this.handOn });
    }
    for (const q of this.crowd) {
      const d = dist(here, q.c.at);
      if (q.g !== undefined || d > REACH || (this.w.seen(q.c.at, 1) && !(this.rolling && d < 120))) continue;
      q.g = this.set.keep(q.id, q.k);
      if (this.rolling) q.g?.a?.play('cheer');
    }
    if (this.rolling) this.buses();
  }
  private buses() {
    const { transit, vehicles, player } = this.ctx.services;
    if (!transit || offered(this.ctx).buses) return;
    for (const { vehicle: b } of transit.buses ?? []) {
      const p = xz(b);
      if (b !== player.vehicle && this.leg.course.project(p).d < 12 && dist(p, this.h.here) < 250 && !this.w.seen(p, 6)) vehicles.remove(b);
    }
  }

  end(won: boolean) { this.set.done(won); }
}
