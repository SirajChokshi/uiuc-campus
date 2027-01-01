import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { dist, isStreet, smooth, type Path } from '../../nav.ts';
import { isCar, type Chase, type Unit } from '../../pursuit/api.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { TUNE } from './rules.ts';

export const NAME = 'hide', RANK = 3;

type Walker = Officer & { fresh?: boolean; s?: number; goal?: XZ; path: Path | null };
type Car = Cruiser & { crew?: number; goal?: XZ; fix?: number; check?: number };

export const posOf = (u: Unit): XZ => (isCar(u) ? [u.d.x, u.d.z] : [u.position.x, u.position.z]);

export function looking(u: Unit) {
  return isCar(u) ? (u.mode === 'search' || u.mode === 'chase') && ((u as Car).crew ?? 1) > 0 : u.state === 'search' || u.state === 'chase';
}

export interface Errand {
  u: Unit;
  to: XZ; look: XZ;
  t: number; looked: number; here: boolean; routed: boolean; tries: number;
  path: Path | null;
  dwell: number;
}

export class Errands {
  now: Errand | null = null;
  private c: Chase;
  constructor(c: Chase) { this.c = c; }

  send(to: XZ, look: XZ, prefer?: Unit | null, dwell = TUNE.lookFor): Errand | null {
    this.drop();
    const c = this.c, h = c.h;
    const far = (u: Unit) => { const [x, z] = posOf(u); return dist(x, z, to[0], to[1]); };
    const ok = (u: Unit) => looking(u) && !c.busy(u) && (isCar(u) ? far(u) < 260 : far(u) < 110 && !c.tac.feet?.busy(u));
    const cost = (u: Unit) => far(u) * (isCar(u) ? 1 : c.car ? 2.5 : 0.8);
    const list: Unit[] = [...h.cops, ...h.cars].filter(ok).sort((a, b) => cost(a) - cost(b));
    if (prefer && ok(prefer)) list.unshift(prefer);
    for (const u of list) {
      if (!c.claim(u, NAME, RANK)) continue;
      this.now = { u, to, look, t: 0, looked: 0, here: false, routed: false, tries: 0, path: null, dwell };
      return this.now;
    }
    return null;
  }

  drop() {
    const e = this.now;
    if (!e) return;
    this.now = null;
    this.c.free(e.u, NAME);
    if (isCar(e.u)) { if (e.u.mode === 'search' && e.routed) { e.u.d.setPath([]); e.u.d.recover(); e.u.repath = 0; e.u.age = 3; } }
    else if (e.u.state === 'search') e.u.timer = Math.min(e.u.timer, 1);
  }

  update(dt: number) {
    const e = this.now, c = this.c, h = c.h;
    if (!e) return false;
    e.t += dt;
    const u = e.u, alive = isCar(u) ? h.cars.includes(u) && u.mode === 'search' : h.cops.includes(u) && u.state === 'search';
    if (!alive || c.holder(u) !== NAME || e.t > TUNE.checkFor || e.looked > e.dwell || (isCar(u) && c.busy(u))) { this.drop(); return false; }
    const [x, z] = posOf(u), d = dist(x, z, e.to[0], e.to[1]);
    if (e.here) {
      e.looked += dt;
      if (!isCar(u)) { u.timer = Math.max(u.timer, 0.5); u.path = null; }
      return true;
    }
    if (isCar(u)) {
      if (e.routed && (u.d.arrived || d < 10 || (u.d.remaining < 6 && u.d.speed < 1.5) || (u.d.stuck > 2.5 && d < 35))) e.here = true;
      else if (e.routed && (u.d.stuck > 5 || u.d.path !== e.path)) { if (++e.tries > 1) { this.drop(); return false; } e.routed = false; u.d.recover(); }
      return true;
    }
    const w = u as Walker;
    if (d < 3) { e.here = true; return true; }
    const done = !w.path || (w.s ?? 0) >= w.path.len - 0.5;
    if (!e.routed || (done && e.tries < 2) || (w.path !== e.path && w.goal && dist(w.goal[0], w.goal[1], e.to[0], e.to[1]) > 4 && e.tries < 3)) {
      if (e.routed) e.tries++;
      w.fresh = false;
      h.walkTo(u, e.to[0], e.to[1]);
      e.path = w.path; e.routed = true; u.timer = 2;
      if (!w.path) e.here = true;
    } else if (done) e.here = true;
    return true;
  }

  steer(u: Cruiser, dt: number) {
    const e = this.now, h = this.c.h;
    if (!e || e.u !== u || u.mode !== 'search') return false;
    if (e.here) { u.d.halt(dt); return true; }
    if (!e.routed) {
      if (!this.route(u as Car, e.to)) { this.drop(); return false; }
      e.routed = true; e.path = u.d.path;
    }
    const left = u.d.remaining, g = h.roadGoal(u, left > 80 ? 20 : left > 30 ? 13 : 8, 3);
    if (left < 30) { g.lane = 0; g.squeeze = 1; }
    u.d.update(dt, g, h.bodies(u));
    return true;
  }

  private route(u: Car, to: XZ) {
    const G = this.c.h.roads, d = u.d, a = G.snap(d.x, d.z, 12);
    const b = a && G.snap(to[0], to[1], 10, (e) => G.comp(e) === G.comp(a.edge));
    if (a && b && !isStreet(b.edge.road)) {
      const pts = G.route(a, b, { heading: d.speed > 3 ? yawForward(d.yaw) : undefined });
      if (pts.length > 1) {
        d.setPath(smooth(pts, 6));
        u.goal = to; u.fix = d.path?.len ?? 0; u.check = 0;
        return !!d.path;
      }
    }
    u.goal = to;
    return this.c.h.routeTo(u, to[0], to[1], false) && !!d.path;
  }
}
