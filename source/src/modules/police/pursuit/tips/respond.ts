import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { clamp, dist, isStreet, laneOf, Path } from '../../nav.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import type { Chase } from '../api.ts';
import { TIPS } from './rules.ts';

const BY = 'tips';
const spare = (by: string | null) => !by || by === 'sweep';

export class Response {
  private c: Chase;
  private rng: () => number;
  private car: Cruiser | null = null;
  private path: Path | null = null;
  private cop: Officer | null = null;
  private left = 0;

  constructor(c: Chase, rng: () => number) { this.c = c; this.rng = rng; }

  clear() {
    if (this.car) this.c.free(this.car, BY);
    if (this.cop) this.c.free(this.cop, BY);
    this.car = this.cop = this.path = null; this.left = 0;
  }

  tick(dt: number) {
    if (this.left <= 0) return;
    if ((this.left -= dt) <= 0 || (this.cop && this.cop.state !== 'search')) this.clear();
  }

  send(at: XZ, vel: XZ, car: boolean) {
    this.clear();
    const h = this.c.h;
    if (h.wanted.fatigue > TIPS.tired) return;
    const sp = Math.hypot(vel[0], vel[1]), lead = car ? clamp(sp * TIPS.lead, 0, 110) : clamp(sp * TIPS.lead, 0, 30);
    const to: XZ = sp > 1.5 ? [at[0] + (vel[0] / sp) * lead, at[1] + (vel[1] / sp) * lead] : at;
    if (car) this.drive(at, to); else this.walk(to);
  }

  private drive(at: XZ, to: XZ) {
    const c = this.c, h = c.h, gap = (u: Cruiser) => dist(u.d.x, u.d.z, to[0], to[1]);
    const s = h.roads.snap(to[0], to[1], 60, (e) => isStreet(e.road) && h.roads.comp(e) === h.roads.main) ?? h.roads.snap(at[0], at[1], 60, (e) => isStreet(e.road) && h.roads.comp(e) === h.roads.main);
    if (!s) return;
    const goal: XZ = [s.x, s.z];
    const crew = h.cars.filter((u) => u.mode === 'search' && spare(c.holder(u)) && !c.busy(u)).sort((a, b) => gap(a) - gap(b));
    if (!crew.length) return;
    let u: Cruiser | null = crew[0];
    if (gap(u) > TIPS.far.car) {
      const old = crew[crew.length - 1], p = c.ctx.services.player.position;
      if (!h.inView(old.d.x, old.d.z) || dist(old.d.x, old.d.z, p.x, p.z) > 300) u = this.arrive(goal, at, old) ?? u;
    }
    if (!c.claim(u, BY, TIPS.rank)) return;
    if (!h.routeTo(u, goal[0], goal[1], false) || !u.d.path) { c.free(u, BY); return; }
    this.car = u; this.path = u.d.path; this.left = TIPS.rush;
  }

  private arrive(goal: XZ, at: XZ, old: Cruiser): Cruiser | null {
    const c = this.c, h = c.h, S = c.ctx.services, p = S.player.position;
    const end = h.roads.snap(goal[0], goal[1], 20);
    if (!end) return null;
    const head = Math.atan2(goal[1] - at[1], goal[0] - at[0]);
    let tried = 0;
    for (let i = 0; i < 16 && tried < 3; i++) {
      const a = head + (this.rng() - 0.5) * (i < 10 ? 3.4 : 6.3), r = 120 + this.rng() * 60;
      const s = h.roads.snap(goal[0] + Math.cos(a) * r, goal[1] + Math.sin(a) * r, 40, (e) => isStreet(e.road) && !e.road.tunnel && !e.road.bridge && h.roads.comp(e) === h.roads.main);
      if (!s || !h.obs.inBounds(s.x, s.z, 10) || h.inView(s.x, s.z) || dist(s.x, s.z, p.x, p.z) < TIPS.clear.car || dist(s.x, s.z, goal[0], goal[1]) < 60 || S.vehicles.near(s.x, s.z, 12).length) continue;
      tried++;
      const way = h.roads.route(s, end, { wrongWay: 2 });
      if (way.length < 2 || new Path(way).len > 280) continue;
      const k = (way[1][0] - way[0][0]) * s.dx + (way[1][1] - way[0][1]) * s.dz > 0 ? 1 : -1, dx = s.dx * k, dz = s.dz * k;
      const off = s.edge.road.oneway && k < 0 ? -laneOf(s.edge.road) : laneOf(s.edge.road);
      const u = h.makeCar(s.x - dz * off, s.z + dx * off, yawFromDir(dx, dz), 'chase');
      if (!u) return null;
      h.dropCar(old, true);
      h.enlist(u); u.mode = 'search'; u.d.speed = 12;
      return u;
    }
    return null;
  }

  private walk(to: XZ) {
    const c = this.c, h = c.h, screen = c.tac.screen, goal = h.obs.nearestFree(to[0], to[1], 0.5, 15);
    const gap = (o: Officer) => dist(o.position.x, o.position.z, goal[0], goal[1]);
    const crew = h.cops.filter((o) => o.state === 'search' && spare(c.holder(o)) && !c.busy(o)).sort((a, b) => gap(a) - gap(b));
    if (!crew.length) return;
    let o = crew[0];
    if (gap(o) > TIPS.far.foot && screen) {
      const old = crew[crew.length - 1], p = c.ctx.services.player.position, s = screen.shows(old) ? null : screen.arrive(goal[0], goal[1], 55, 90, 110);
      if (s && dist(s[0], s[1], p.x, p.z) > TIPS.clear.foot) {
        screen.dismiss(old);
        o = h.makeCop(s[0], s[1], yawFromDir(goal[0] - s[0], goal[1] - s[1]), 'chase', null);
        o.state = 'search';
      }
    }
    if (!c.claim(o, BY, TIPS.rank)) return;
    (o as Officer & { fresh: boolean }).fresh = false;
    h.walkTo(o, goal[0], goal[1]); o.timer = 2;
    this.cop = o; this.left = TIPS.rush;
  }

  steer(u: Cruiser, dt: number) {
    if (u !== this.car) return false;
    const d = u.d, h = this.c.h;
    if (!h.wanted.searching || u.mode !== 'search' || d.path !== this.path || d.arrived || d.remaining < 25 || d.stuck > 3) { this.clear(); return false; }
    d.update(dt, h.roadGoal(u, 26, 0), h.bodies(u));
    return true;
  }
}
