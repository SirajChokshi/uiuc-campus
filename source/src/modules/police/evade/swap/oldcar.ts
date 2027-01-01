import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../nav.ts';
import { isCar, type Chase, type ChaseMark, type Unit } from '../../pursuit/api.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { CHECK, RANK } from './rules.ts';

export type Cop = Officer & { goal?: XZ; fresh?: boolean; car?: Cruiser | null };
export type Car = Cruiser & { crew?: number; y?: number; goal?: XZ };

export const BY = 'swap';
export const posOf = (u: Unit): XZ => (isCar(u) ? [u.d.x, u.d.z] : [u.position.x, u.position.z]);

export function watching(u: Unit) {
  if (isCar(u)) return u.mode !== 'leave' && u.mode !== 'patrol' && ((u as Car).crew ?? 1) > 0 && u.v.health > 0;
  return u.state === 'chase' || u.state === 'search';
}

export type Stage = 'lost' | 'going' | 'checking' | 'done';

export class OldCar {
  v: Vehicle | null = null;
  stage: Stage = 'lost';
  unit: Unit | null = null;
  readonly mark: ChaseMark = { kind: 'oldcar', at: [0, 0], label: '' };
  private c: Chase;
  private name = '';
  private t = 0;
  private spot: XZ = [0, 0];
  private routed = false;
  private tries = 0;
  empty = false;

  constructor(c: Chase) {
    this.c = c;
    const S = c.tac.sweep;
    if (!S) return;
    const arrive = S.arrive.bind(S), pose = S.pose.bind(S), pace = S.pace.bind(S);
    S.arrive = (o, x, z) => (o === this.unit && this.stage !== 'done' ? CHECK.stay : arrive(o, x, z));
    S.pose = (o, x, z, dt) => (o === this.unit && this.stage === 'checking' ? this.pose(x, z) : pose(o, x, z, dt));
    S.pace = (o, left, usual) => (o === this.unit ? (left > 6 ? Math.max(usual, 4.5) : 2.4) : pace(o, left, usual));
  }

  private pose(x: number, z: number): { face: number; anim: Anim } {
    const [cx, cz] = this.mark.at;
    return { face: yawFromDir(cx - x, cz - z) + (this.t < 2 ? 0 : Math.sin((this.t - 2) * 2.2) * 1.1), anim: this.t < 2 ? 'interact' : 'look_around' };
  }

  get found() { return this.stage !== 'lost'; }

  set(v: Vehicle | null, name = '') {
    if (v === this.v) return;
    this.letGo();
    this.v = v; this.name = name; this.stage = 'lost'; this.t = this.tries = 0; this.empty = false;
    this.mark.label = `Your old ${name}`;
    this.follow();
  }

  private follow() { if (this.v) { this.mark.at[0] = this.v.position.x; this.mark.at[1] = this.v.position.z; } }

  private free(u: Unit) {
    const c = this.c, by = c.holder(u);
    if (c.busy(u) || (by && by !== BY && !c.claim(u, BY, RANK))) return false;
    return c.claim(u, BY, RANK);
  }

  think(dt: number): 'found' | 'empty' | null {
    const v = this.v, c = this.c, h = c.h;
    if (!v) return null;
    this.follow();
    if (this.stage === 'done') return null;
    const [x, z] = this.mark.at;
    if (this.stage === 'lost') {
      if (!h.wanted.searching) return null;
      const near: { u: Unit; d: number }[] = [];
      const look = (u: Unit, reach: number) => {
        if (!watching(u) || (isCar(u) ? u.mode !== 'search' : u.state !== 'search') || c.busy(u)) return;
        const [ux, uz] = posOf(u), d = dist(ux, uz, x, z);
        if (d > reach) return;
        if (isCar(u) && d > 25) { const [fx, fz] = yawForward(u.d.yaw); if (((x - ux) * fx + (z - uz) * fz) / d < 0.2) return; }
        if (d > 6 && !h.obs.sees(ux, uz, x, z)) return;
        near.push({ u, d });
      };
      for (const u of h.cops) look(u, CHECK.foot);
      for (const u of h.cars) look(u, CHECK.sight);
      const u = near.sort((a, b) => a.d - b.d).find((n) => this.free(n.u))?.u;
      if (!u) return null;
      this.unit = u; this.stage = 'going'; this.t = 0; this.routed = false;
      this.mark.label = `Police found your ${this.name}`;
      if (!isCar(u)) this.walk(u);
      return 'found';
    }
    const u = this.unit!;
    this.t += dt;
    const live = isCar(u) ? h.cars.includes(u) && u.mode === 'search' : h.cops.includes(u) && u.state === 'search';
    if (!live || c.holder(u) !== BY) {
      const was = this.stage;
      this.letGo();
      this.stage = was === 'checking' || ++this.tries > 2 ? 'done' : 'lost';
      return this.stage === 'done' ? this.report() : null;
    }
    const [ux, uz] = posOf(u), d = dist(ux, uz, x, z);
    if (this.stage === 'going') {
      const there = isCar(u) ? this.routed && (u.d.arrived || (d < CHECK.stop + 8 && Math.abs(u.d.speed) < 1.5 && this.t > 1) || (u.d.stuck > 2 && d < 30)) : dist(ux, uz, this.spot[0], this.spot[1]) < 2.2 || ((!u.path || u.stuck > 1) && this.t > 0.5 && d < 7);
      if (there) { this.stage = 'checking'; this.t = 0; if (!isCar(u)) { u.path = null; u.timer = CHECK.stay; } }
      else if (this.t > CHECK.give || (!isCar(u) && !u.path && this.t > 1 && (this.tries++ > 3 || !this.walk(u))) || (isCar(u) && u.d.stuck > 5)) { this.letGo(); this.stage = 'done'; return this.report(); }
      else if (!isCar(u) && u.path && (u as Cop).goal && dist((u as Cop).goal![0], (u as Cop).goal![1], this.spot[0], this.spot[1]) > 3) this.walk(u);
      return null;
    }
    if (!isCar(u)) { u.timer = Math.max(u.timer, 0.5); }
    if (this.t >= CHECK.stay) {
      this.letGo(); this.stage = 'done';
      this.mark.label = `Your old ${this.name} (checked)`;
    }
    return this.t >= CHECK.look ? this.report() : null;
  }

  private report() { if (this.empty) return null; this.empty = true; return 'empty' as const; }

  private walk(o: Cop) {
    const v = this.v!, h = this.c.h, [fx, fz] = yawForward(v.yaw), { x, z } = v.position;
    const side = (o.position.x - x) * -fz + (o.position.z - z) * fx >= 0 ? 1 : -1, off = v.size.x / 2 + 1;
    let at: XZ = [x - fz * off * side, z + fx * off * side];
    if (!h.obs.free(at[0], at[1], 0.4)) at = [x + fz * off * side, z - fx * off * side];
    if (!h.obs.free(at[0], at[1], 0.4)) at = h.obs.nearestFree(x, z, 0.5, 8);
    this.spot = at; o.fresh = false; o.timer = 1;
    h.walkTo(o, at[0], at[1]);
    return true;
  }

  steer(u: Cruiser, dt: number) {
    if (u !== this.unit || u.mode !== 'search') return false;
    const h = this.c.h, d = u.d;
    if (this.stage === 'checking') { d.halt(dt, 8); return true; }
    if (this.stage !== 'going') return false;
    if (!this.routed) {
      this.routed = true;
      const [x, z] = this.mark.at;
      (u as Car).goal = [x, z];
      if (!h.routeTo(u, x, z, false)) { d.arrived = true; return true; }
    }
    d.update(dt, h.roadGoal(u, 14, CHECK.stop), h.bodies(u));
    return true;
  }

  spotFor(o: Officer): XZ | null { return o === this.unit && this.stage === 'going' ? this.spot : null; }

  letGo() {
    const u = this.unit;
    if (!u) return;
    this.unit = null;
    this.c.free(u, BY);
    if (isCar(u)) { u.repath = 0; if (u.mode === 'search') u.d.setPath([]); }
    else if (u.state === 'search') u.timer = 0;
  }
}
