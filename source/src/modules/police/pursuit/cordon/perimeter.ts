
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Anim } from '../../../characters/api.ts';
import { clamp, dist, type Path } from '../../nav.ts';
import { shortStreet } from '../../tactics/radio.ts';
import { RESPONSE } from '../../wanted.ts';
import type { ChaseMark } from '../api.ts';
import type { Car, Cop, Desk } from './common.ts';
import { exits, holdable, openWay, walk, type Area, type Exit } from './plan.ts';
import { minority, RING, ringRadius } from './tune.ts';

interface Post { e: Exit; mark: ChaseMark; t: number; here: boolean; tries: number }
interface Guard extends Post { c: Cop }
interface Watch extends Post { c: Car }

const LINES = ['Set up a perimeter. Hold the main ways out.', 'Lock down the exits round here. The rest of you search inside.', 'I want the corners covered. Nobody walks out of this block.'];
const POSES: Anim[] = ['hands_on_hips', 'look_around', 'talk'];

export class Perimeter {
  readonly guards: Guard[] = [];
  readonly watches: Watch[] = [];
  open: Exit | null = null;
  area: Area | null = null;
  private D: Desk;
  private known: XZ = [0, 0];
  private todo: Exit[] = [];
  private spare: Exit[] = [];
  private most = 0;
  private fresh = 0;
  private wait = -1;
  private think = 0;
  private told = false;
  private out = false;
  private outT = 0;

  constructor(D: Desk) { this.D = D; }

  get count() { return this.guards.length + this.watches.length; }

  begin() { this.end(); this.wait = 0.3; }

  end() {
    for (const g of this.guards.slice()) this.drop(g);
    for (const w of this.watches.slice()) this.dropCar(w);
    this.area = this.open = null; this.todo = []; this.spare = []; this.wait = -1; this.told = this.out = false; this.outT = 0;
  }

  private drop(g: Guard) {
    this.guards.splice(this.guards.indexOf(g), 1);
    this.D.free(g.c);
    if (g.c.state === 'search') { g.c.path = null; g.c.timer = 0; }
    g.c.repath = 0;
  }
  private dropCar(w: Watch) {
    this.watches.splice(this.watches.indexOf(w), 1);
    this.D.free(w.c); w.c.repath = 0;
    if (w.here && w.c.mode === 'search') { w.c.d.setPath([]); w.c.age = Math.max(w.c.age, 3); }
  }

  update(dt: number) {
    const D = this.D, C = D.c, h = D.h;
    if (this.wait >= 0) {
      if ((this.wait -= dt) < 0) this.plan();
      return;
    }
    const A = this.area;
    if (!A) return;
    if (dist(h.known[0], h.known[1], this.known[0], this.known[1]) > 30 || (C.zone && dist(C.zone.at[0], C.zone.at[1], A.at[0], A.at[1]) > 45)) { this.begin(); return; }
    for (const g of this.guards) { g.t += dt; C.marks.push(g.mark); }
    for (const w of this.watches) { w.t += dt; C.marks.push(w.mark); }
    if (this.outT > 0) { this.outT -= dt; if (!C.status.help) C.help('Slipped through the perimeter'); }
    if (this.todo.length && this.count < this.most) { this.fill(this.todo.shift()!); return; }
    if (!this.told && !this.count && this.spare.length) { this.last(this.spare.shift()!); return; }
    if (!this.told) {
      this.told = true; this.todo = []; this.spare = [];
      if (this.count) {
        D.tally.rings++;
        D.say(LINES, undefined, 6);
        D.moment('perimeter', A.at, 'Police are holding the ways out');
        C.teach('cordon-ring', 'Police are watching the main exits. Slip out another way', 3.5);
      }
    }
    if ((this.think -= dt) > 0) return;
    this.think = 0.4;
    for (const g of this.guards.slice()) this.keep(g);
    for (const w of this.watches.slice()) if (!D.cars.includes(w.c) || w.c.mode !== 'search' || !D.mine(w.c) || w.c.d.stuck > 4 || (!w.here && w.t > 20)) this.dropCar(w);
    while (this.count > minority(D.units(), 9)) { const g = this.guards[this.guards.length - 1]; if (g) this.drop(g); else this.dropCar(this.watches[0]); }
    this.slip(A);
  }

  private plan() {
    const D = this.D, C = D.c, h = D.h, L = C.level, B = C.belief, Z = C.zone;
    const n = D.units();
    if (n < 2) return;
    const [kx, kz] = Z?.at ?? h.known;
    const at: XZ = h.obs.free(kx, kz, 0.4, false) ? [kx, kz] : h.obs.nearestFree(kx, kz, 0.5, 10);
    const recent = B.seenTime > 0 && dist(B.seenAt[0], B.seenAt[1], at[0], at[1]) < 60;
    const [vx, vz] = recent && Math.hypot(...B.seenVel) > 1.5 ? B.seenVel : h.knownVel, sp = Math.hypot(vx, vz);
    const left = this.left();
    const A: Area = { at, r: ringRadius(Z?.radius || RESPONSE[L].radius, sp, left), dir: sp > 1.5 ? [vx / sp, vz / sp] : [0, 0], leads: B.leads, outline: Z?.outline };
    const list = exits(h.obs, h.roads, h.walks, A);
    let mx = 0, mz = 0, m = 0;
    for (const o of D.cops) if (o.state === 'search') { mx += o.position.x; mz += o.position.z; m++; }
    const open = openWay(list, A, m ? [mx / m, mz / m] : null, (e) => !!walk(h.obs, at[0], at[1], e.at[0], e.at[1], 1200));
    if (!open) return;
    const shaken = C.shaken;
    this.fresh = shaken ? Math.min(1, RING.fresh[L]) : RING.fresh[L];
    this.most = minority(n + this.fresh, Math.max(1, RING.most[L] - (shaken ? 1 : 0)));
    this.area = A; this.open = open; this.known = [h.known[0], h.known[1]];
    this.todo = holdable(h.obs, list, open);
    this.spare = this.todo.slice(0, 3);
    this.think = 0;
  }

  private left() { const C = this.D.c; return Number.isFinite(C.status.left) && C.status.left > 0 ? C.status.left : (1 - this.D.h.wanted.escape) * RESPONSE[C.level].cooldown; }

  private taken(e: Exit) {
    const near = (p: Post) => Math.abs(wrapAngle(p.e.a - e.a)) < RING.angle * 0.8;
    return this.guards.some(near) || this.watches.some(near);
  }

  private post(e: Exit): Post {
    const name = shortStreet(e.name);
    return { e, mark: { kind: 'cutoff', at: e.at, label: name ? `Police holding ${name}` : 'Police holding this way out' }, t: 0, here: false, tries: 0 };
  }

  private fill(e: Exit) {
    if (this.taken(e)) return;
    const D = this.D, C = D.c, h = D.h, A = this.area!, [ex, ez] = e.at;
    const spare = this.count < minority(D.units(), 9);
    const pace = h.sprint * RING.pace, left = clamp(this.left(), 4, 14);
    if (spare) {
      let lead: Cop | null = null, ld = Infinity;
      for (const o of D.cops) { const d = dist(o.position.x, o.position.z, A.at[0], A.at[1]); if (o.state === 'search' && d < ld) { ld = d; lead = o; } }
      let best: Cop | null = null, bd = Math.min(55, pace * left);
      for (const o of D.cops) {
        const d = dist(o.position.x, o.position.z, ex, ez);
        if (d < bd && o !== lead && !(C.shaken && dist(o.position.x, o.position.z, A.at[0], A.at[1]) < 65) && D.fit(o, 'search')) { bd = d; best = o; }
      }
      if (best) {
        const route = bd < 3 ? null : walk(h.obs, best.position.x, best.position.z, ex, ez);
        if ((bd < 3 || (route && route.len < pace * left + 8)) && this.guard(best, e, route)) return;
      }
      if (e.road) {
        let car: Car | null = null, cd = 16 * left;
        for (const k of D.cars) { const d = dist(k.d.x, k.d.z, e.road[0], e.road[1]); if (d < cd && D.roadworthy(k, 'search')) { cd = d; car = k; } }
        if (car && D.claim(car)) {
          if (h.routeTo(car, e.road[0], e.road[1], false) && car.d.path && car.d.remaining < 18 * left) {
            car.goal = [e.road[0], e.road[1]];
            this.watches.push({ ...this.post(e), c: car }); D.tally.guards++;
            return;
          }
          D.free(car); car.repath = 0;
        }
      }
    }
    if (this.fresh <= 0 || this.count >= minority(D.units() + 1, 9) || e.score < 0.3) return;
    if (!walk(h.obs, A.at[0], A.at[1], ex, ez, 1200)) return;
    const p = C.ctx.services.player.position;
    const ok = (x: number, z: number) => dist(x, z, p.x, p.z) > 30 && D.hidden(x, z) && D.clearGround(x, z);
    const spots: XZ[] = [];
    if (ok(ex, ez)) spots.push([ex, ez]);
    else {
      for (const r of [10, 16, 22, 28]) for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
        const x = ex + Math.cos(e.a + off) * r, z = ez + Math.sin(e.a + off) * r;
        if (spots.length < 2 && h.obs.inBounds(x, z, 5) && h.obs.free(x, z, 0.7) && ok(x, z)) spots.push([x, z]);
      }
    }
    for (const [x, z] of spots) {
      const route = x === ex && z === ez ? null : walk(h.obs, x, z, ex, ez, 1000);
      if (!route && (x !== ex || z !== ez)) continue;
      if (route && route.len > 40) continue;
      if (!D.room(A.at[0], A.at[1], 'search', 40)) return;
      const c = h.makeCop(x, z, yawFromDir(A.at[0] - x, A.at[1] - z), 'chase', null) as Cop;
      c.state = 'search';
      this.fresh--;
      this.guard(c, e, route);
      return;
    }
  }

  private last(e: Exit) {
    const D = this.D, A = this.area!;
    if (minority(D.units(), 1) < 1) return;
    const free = D.cops.filter((o) => D.fit(o, 'search')).sort((a, b) => dist(a.position.x, a.position.z, A.at[0], A.at[1]) - dist(b.position.x, b.position.z, A.at[0], A.at[1])).slice(1);
    const far = (o: Cop) => dist(o.position.x, o.position.z, e.at[0], e.at[1]);
    const c = free.sort((a, b) => far(a) - far(b))[0];
    if (!c || far(c) > 80) return;
    const route = walk(D.h.obs, c.position.x, c.position.z, e.at[0], e.at[1]);
    if (route) this.guard(c, e, route);
  }

  private guard(c: Cop, e: Exit, route: Path | null) {
    if (!this.D.claim(c)) return false;
    const g: Guard = { ...this.post(e), c };
    this.guards.push(g);
    this.D.tally.guards++;
    c.fresh = false;
    if (route) { this.D.lay(c, route, e.at); c.timer = 1; } else this.stand(g);
    return true;
  }

  private stand(g: Guard) {
    if (!g.here) this.D.tally.held++;
    g.here = true; g.c.path = null; g.c.timer = 2; g.c.goal = [g.e.at[0], g.e.at[1]];
  }

  private keep(g: Guard) {
    const D = this.D, c = g.c, [ex, ez] = g.e.at;
    if (!D.cops.includes(c) || c.state !== 'search' || !D.mine(c)) return this.drop(g);
    c.fresh = false;
    const d = dist(c.position.x, c.position.z, ex, ez);
    if (g.here) { if (d > 6) g.here = false; else { c.path = null; c.timer = 2; return; } }
    if (d < 3) return this.stand(g);
    if (!c.path || dist(c.goal[0], c.goal[1], ex, ez) > 3) {
      if ((g.t > 4 && ++g.tries > 5) || g.t > 20) return this.drop(g);
      D.h.walkTo(c, ex, ez);
      if (c.barred) this.drop(g);
    }
  }

  private slip(A: Area) {
    if (this.out || !this.open || !this.count) return;
    const p = this.D.c.ctx.services.player.position, d = dist(p.x, p.z, A.at[0], A.at[1]);
    if (d < A.r || Math.abs(wrapAngle(Math.atan2(p.z - A.at[1], p.x - A.at[0]) - this.open.a)) > 0.8) return;
    this.out = true; this.outT = 3; this.D.tally.slipped++;
    this.D.c.cue('trick', 0.5);
    this.D.moment('slipped', this.open.at, 'Slipped through the perimeter');
  }
  get slipped() { return this.out; }

  clear(x: number, z: number) {
    if (!this.count) return true;
    const p = this.D.c.ctx.services.player.position;
    if (dist(x, z, p.x, p.z) <= RING.watch) return true;
    for (const g of this.guards) if (g.c.position.x === x && g.c.position.z === z) return false;
    for (const w of this.watches) if (w.c.d.x === x && w.c.d.z === z) return false;
    return true;
  }

  private of(c: object) { if (this.guards.length) for (const g of this.guards) if (g.c === c) return g; return undefined; }
  spot(c: Cop) { return this.of(c)?.e.at ?? null; }
  goal(c: Car) { return this.watches.find((w) => w.c === c)?.e.road ?? null; }

  pace(c: object, left: number) { return this.of(c) ? clamp(2.5 + left * 0.8, 3, Math.min(this.D.top, this.D.h.sprint * RING.pace)) : 0; }
  arrive(c: object, x: number, z: number) {
    const g = this.of(c);
    if (!g) return 0;
    if (dist(x, z, g.e.at[0], g.e.at[1]) < 6) { if (!g.here) this.D.tally.held++; g.here = true; return 2; }
    return 1;
  }
  holding(c: object) { return !!this.of(c)?.here; }
  pose(c: Cop, x: number, z: number): { face: number; anim: Anim } | null {
    const g = this.of(c);
    if (!g?.here || !this.area) return null;
    const A = this.area.at;
    return { face: yawFromDir(A[0] - x, A[1] - z) + Math.sin(g.t * 0.6 + c.id) * 0.7, anim: POSES[c.id % POSES.length] };
  }

  steer(c: Car, dt: number) {
    if (!this.watches.length || c.mode !== 'search') return false;
    const w = this.watches.find((q) => q.c === c);
    if (!w) return false;
    if (w.here) { c.d.halt(dt); return true; }
    c.d.update(dt, this.D.h.roadGoal(c, 20, 0), this.D.h.bodies(c));
    if (c.d.arrived || !c.d.path) { w.here = true; this.D.tally.held++; }
    return true;
  }
}
