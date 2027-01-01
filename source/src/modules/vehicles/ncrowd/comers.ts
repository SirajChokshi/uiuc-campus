import { driverOf, driverRole, noteWalker, personOf, onFoot } from '../occupant.ts';
import { Vector3 } from 'three';
import type { Road } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ActorHit } from '../../pedestrians/api.ts';
import type { CurbPlace, Curbside } from '../../traffic/ncrowd/api.ts';
import { keptBorrow } from '../peaceful-borrow-keep/keep.ts';
import { curbSides, type ParkingIndex } from '../parking.ts';
import { inGarage } from '../drive-garages/parked.ts';
import { upness } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import type { Owners } from './api.ts';

const KINDS = new Set<string>(['sedan', 'hatchback', 'suv', 'pickup', 'sports']);
const W = 2.05, L = 5.3;
const NEAREST = 7, FARTHEST = 42;

const gap = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const street = (r: Road) => !r.bridge && !r.tunnel && curbSides(r).some(Boolean);
const walk = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !r.tunnel && !r.bridge && r.tags?.footway !== 'crossing';
const eye = new Vector3();

export interface ComersHost { readonly all: readonly Car[]; unpark?(v: Car): void; target(): Car | null; kept(v: Car): boolean; parking(): ParkingIndex | undefined }

export class Comers {
  private ctx: Ctx; private host: ComersHost; private people: Owners; private rng: () => number;
  private tick = 0;
  private nextOut = 6; private nextIn = 4;
  private idle = 0;
  private going: Car | null = null;
  private coming: { v: Car; rest: number } | null = null;
  private spaces: CurbPlace[] = [];
  private looked = { x: 1e9, z: 1e9, t: -99 };
  private left: Car[] = [];
  private blinks: { v: Car; at: number }[] = [];
  private tried = new WeakMap<Car, number>();
  readonly stats = { out: 0, in: 0 };

  constructor(ctx: Ctx, host: ComersHost, people: Owners, rng: () => number) { this.ctx = ctx; this.host = host; this.people = people; this.rng = rng; }

  blink(v: Car) {
    if (v.indicator || v.driver !== 'none') return;
    v.indicator = 'hazard';
    this.blinks.push({ v, at: this.ctx.time + 0.7 });
  }

  update(dt: number) {
    const now = this.ctx.time;
    if (this.blinks.length && now >= this.blinks[0].at) { const { v } = this.blinks.shift()!; if (v.indicator === 'hazard' && v.driver === 'none') v.indicator = null; }
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.5;
    const S = this.ctx.services, C = S.traffic?.curbside, P = S.player;
    if (!C || !P || !this.people.ready) return;
    const me = P.position;
    for (let i = this.left.length - 1; i >= 0; i--) {
      const v = this.left[i];
      if (!v.alive || v.driver !== 'none' || v.owner !== 'vehicles' || this.host.kept(v) || keptBorrow(v)) { this.left.splice(i, 1); continue; }
      const d = gap(v.position, me);
      if (d > 260 || (d > 120 && !this.seen(v.position))) { this.left.splice(i, 1); S.vehicles.remove(v); }
    }
    if (this.coming) this.follow(C, this.coming);
    if (!this.quiet()) return;
    if (this.going && this.going.driver === 'none' && !this.people.about(this.going)) { this.going = null; this.nextOut = now + 5; }
    if (now >= this.nextOut && this.people.count < 4) this.nextOut = now + (this.send(C) ? 35 + this.rng() * 30 : 3);
    if (!this.coming && now >= this.nextIn && this.people.count < 4) this.nextIn = now + (this.call(C) ? 30 + this.rng() * 30 : 1.5);
  }

  private quiet() {
    const S = this.ctx.services, P = S.player;
    if (S.interiors?.inside || (S.police?.level ?? 0) > 0 || S.activities?.active) return false;
    if (S.pedestrians.density <= 0 || (S.traffic?.density ?? 0) <= 0) return false;
    return P.vehicle ? Math.abs(P.vehicle.speed) < 9 : P.mode === 'foot';
  }

  private seen(p: V3) {
    const cam = this.ctx.camera, e = cam.matrixWorld.elements;
    if ((p.x - e[12]) * -e[8] + (p.z - e[14]) * -e[10] < -2) return false;
    eye.set(p.x, p.y + 1, p.z).project(cam);
    return Math.abs(eye.x) < 1.2 && Math.abs(eye.y) < 1.4;
  }

  private follow(C: Curbside, c: { v: Car; rest: number }) {
    const v = c.v, st = v.alive ? C.state(v) : null, d = gap(v.position, this.ctx.services.player.position);
    if (!st || keptBorrow(v)) { this.coming = null; this.nextIn = this.ctx.time + 4; return; }
    if (st === 'in') return;
    c.rest += 0.5;
    if (c.rest < 1) return;
    this.coming = null;
    if (d > 50 || !this.people.alight(v)) { C.resume(v); this.nextIn = this.ctx.time + 4; return; }
    C.leave(v);
    v.kinematic = false; v.owner = 'vehicles'; v.used = true; v.leftAt = this.ctx.time;
    this.left.push(v);
    this.tried.set(v, this.ctx.time + 40);
    this.stats.out++;
  }

  private survey() {
    const me = this.ctx.services.player.position, now = this.ctx.time, idx = this.host.parking();
    if (!idx || (gap(me, this.looked) < 10 && now - this.looked.t < 30)) return;
    this.looked = { x: me.x, z: me.z, t: now };
    this.spaces = [];
    const done = new Set<Road>();
    for (const h of this.ctx.geo.roadsNear(me.x, me.z, FARTHEST + 10, street)) {
      const r = h.road;
      if (done.has(r)) continue;
      done.add(r);
      const sides = curbSides(r);
      for (let i = 0; i + 1 < r.points.length; i++) {
        const [ax, az] = r.points[i], [bx, bz] = r.points[i + 1], len = Math.hypot(bx - ax, bz - az);
        if (len < 1) continue;
        const dx = (bx - ax) / len, dz = (bz - az) / len;
        for (let s = 3; s < len - 2; s += 5) {
          const x = ax + dx * s, z = az + dz * s;
          if (Math.hypot(x - me.x, z - me.z) > FARTHEST + 8) continue;
          for (const sd of [1, -1]) {
            if (!sides[sd < 0 ? 0 : 1]) continue;
            const f = r.oneway ? 1 : sd, o = (r.width / 2 - 1) * sd;
            const at = idx.curbAt(x - dz * o, z + dx * o, yawFromDir(dx * f, dz * f), 'sedan');
            if (at) this.spaces.push(at);
          }
        }
      }
    }
  }

  private call(C: Curbside) {
    this.survey();
    const me = this.ctx.services.player.position;
    let tries = 0;
    const order = this.spaces.map((s) => ({ s, d: gap(s, me) })).filter((q) => q.d > NEAREST && q.d < FARTHEST)
      .map((q) => ({ s: q.s, k: Math.abs(q.d - 18) + (this.seen({ x: q.s.x, y: me.y, z: q.s.z }) ? 0 : 25) })).sort((a, b) => a.k - b.k);
    const fetch = this.idle >= 4;
    for (const { s } of order) {
      if (tries++ > 14) break;
      const v = C.arrive(s, W, L, fetch) as Car | null;
      if (v) { this.coming = { v, rest: 0 }; this.idle = 0; return true; }
    }
    if (order.length) this.idle++;
    return false;
  }

  private free(v: Car) {
    return !keptBorrow(v) && v.alive && v.owner === 'vehicles' && v.driver === 'none' && !inGarage(v) && !v.chassis && !v.waiting && v.enterable && !v.model.utility && v.health >= 90 && !v.depth && !v.disabled && upness(v) > 0.95 && !this.host.kept(v);
  }

  private send(C: Curbside) {
    const me = this.ctx.services.player.position, now = this.ctx.time, cands: { v: Car; k: number }[] = [];
    for (const v of this.host.all) {
      if (Math.abs(v.position.x - me.x) > FARTHEST || Math.abs(v.position.z - me.z) > FARTHEST) continue;
      if (!KINDS.has(v.kind) || !(v.spot || this.left.includes(v)) || v === this.host.target() || (this.tried.get(v) ?? 0) > now || Math.abs(v.position.y - me.y) > 4) continue;
      const d = gap(v.position, me);
      if (d < NEAREST || d > FARTHEST || !this.free(v) || this.people.about(v)) continue;
      cands.push({ v, k: Math.abs(d - 16) + (this.seen(v.position) ? 0 : 20) + this.rng() * 6 });
    }
    cands.sort((a, b) => a.k - b.k);
    let n = 0;
    for (const { v } of cands) {
      if (n++ > 6) break;
      this.tried.set(v, now + 30);
      if (!C.fits({ x: v.position.x, z: v.position.z, yaw: v.yaw }, v.size.x, v.size.z, 'out', v)) continue;
      const ok = this.people.fetch(v, (door, onHit) => this.owner(v, door, onHit), {
        waits: () => this.free(v),
        unlock: () => { this.ctx.services.audio?.play('car_lock', { at: v.position, volume: 0.5 }); this.blink(v); },
        go: () => {
          if (!this.free(v) || !C.depart(v)) return false;
          this.host.unpark?.(v);
          this.stats.in++;
          return true;
        },
      });
      if (ok) { this.going = v; return true; }
    }
    return false;
  }

  private owner(v: Car, door: V3, onHit: (h: ActorHit) => void) {
    const S = this.ctx.services, peds = S.pedestrians, me = S.player.position, opts = { greet: false, onHit };
    if (peds.borrow) {
      const near = peds.near(door.x, door.z, 26).filter((p) => p.state === 'walk' && gap(p.position, door) > 6 && gap(p.position, me) > 5 && Math.abs(p.position.y - door.y) < 3)
        .sort((a, b) => Math.abs(gap(a.position, door) - 13) - Math.abs(gap(b.position, door) - 13));
      for (const p of near.slice(0, 8)) { const got = peds.borrow(p, opts); if (got) return { actor: got.actor, look: noteWalker(S.characters, got.actor, personOf(S.characters, got.look, p.role || driverRole(v), { ...got.look, gender: got.look.gender ?? p.gender }, false, p.name)) }; }
    }
    const look = driverOf(S.characters, v);
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), first = this.rng() < 0.5 ? 1 : -1;
    for (const r of [14, 20, 27]) for (const k of [first, -first]) for (const side of [1, -1]) {
      const h = this.ctx.geo.nearestRoad(door.x + fx * r * k - fz * side * 5, door.z + fz * r * k + fx * side * 5, 8, walk);
      if (!h) continue;
      const at = { x: h.x, y: door.y, z: h.z };
      if (gap(at, door) < 8 || gap(at, me) < 10 || this.seen(at) || this.ctx.geo.buildingAt(at.x, at.z)) continue;
      const actor = peds.spawnActor!(at, yawFromDir(door.x - at.x, door.z - at.z), { ...opts, ...onFoot(look) });
      if (actor) return { actor, look: noteWalker(S.characters, actor, look) };
    }
    const actor = peds.spawnActor!(door, v.yaw, { ...opts, ...onFoot(look), unseen: true });
    if (!actor) return null;
    if (gap(actor.position, door) < 4 || gap(actor.position, door) > 40) { actor.remove(); return null; }
    return { actor, look: noteWalker(S.characters, actor, look) };
  }
}
