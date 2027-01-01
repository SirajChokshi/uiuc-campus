
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ChaseStatus } from '../api.ts';
import { FloorPath } from '../footcops/floorpath.ts';
import type { Arrival } from '../footcops/halls.ts';
import type { Mesh, Point } from '../footcops/mesh.ts';
import { Footsteps } from '../people-police/footsteps.ts';
import { breathFor, earshot, graceFor, hunchFor, leadFor, makesOut, nextSpot, notices, paceFor, patienceFor, SWEEP, wearFor, WINDED } from './rules.ts';

interface Seeker { position: Point; yaw: number; i: number; n: number; speed: number; sees: boolean; direct: boolean; way: Point | null; down: boolean }
export interface Hall {
  squad: Seeker[];
  trail: Point[];
  floor: FloorPath | null;
  eta: number;
  total: number;
  halls: { how: string; mesh: Mesh | null; over: 'turned' | 'lost' | null; };
  inView(s: Point): boolean;
  borrowed(r: never): boolean;
}
interface Job { goal: Point; path: FloorPath | null; grid: unknown; first: boolean; look: number; t: number; crumb: number }

const LOST = ['Where did {she} go? Check these rooms.', 'Lost sight of {him} in here. Searching.', '{She} was just here. Look around.'];
const FOUND = ['There {she} is!', 'Got eyes on {him} again!', 'Found you!'];
const PUFFED = ['Too many stairs in this place...', 'Give me a second. {She} cannot keep this up.'];
const HEARD = ['I hear footsteps. This way.', 'Hear that? Someone is running.'];

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = (p: Point): Point => ({ x: p.x, y: p.y, z: p.z });
const xz = (p: Point): XZ => [p.x, p.z];

export class Hunt {
  searching = false;
  known: Point = { x: 0, y: 0, z: 0 };
   
  get gone() { return this.leaving >= 0; }
  get share() { return this.searching ? Math.min(1, this.spent / patienceFor(this.level)) : 0; }

  private get worn() { return Math.min(1, this.spent / patienceFor(this.level)); }

  private ctx: Ctx;
  private level: number;
  private say: (who: string, text: string) => void = () => {};
  private jobs = new Map<Seeker, Job>();
  private done: XZ[] = [];
  private dir: XZ = [0, 0];
  private met = false;
  private blind = 0;
  private spent = 0;
  private cold = 0;
  private crumb = 0;
  private tick = 0;
  private told = -99;
  private floors = -1;
  private age = 0;
  private unsure = false;
  private seed = 1;
  private fresh = 0;
  private roomy = 0;
  private glimpse = 0;
  private foundAt = -99;
  private ran = 0;
  private winded = 0;
  private leaving = -1;
  private steps = new Footsteps();

  constructor(ctx: Ctx, level: number) { this.ctx = ctx; this.level = level; this.seed = 1 + Math.floor(ctx.time * 100) % 99991; }

  listen(say: (who: string, text: string) => void) { this.say = say; }

  private get P(): Point { return this.ctx.services.player.position; }
  private get speed() { const v = this.ctx.services.player.velocity; return Math.hypot(v.x, v.z); }
  private rnd = () => (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  private pick(a: string[]) { return a[Math.floor(this.rnd() * a.length)]; }
  private off(H: Hall) { return H.halls.how !== 'follow' || !!this.ctx.services.homes?.current; }

  leave(H: Hall) {
    if (this.floors < 0 || this.age < 1) { this.floors = 0; return; }
    this.floors++;
    const p = this.P, last = H.trail[H.trail.length - 1] ?? p;
    this.unsure = !this.off(H) && (this.searching || (H.squad.length > 0 && H.squad.every((r) => gap(r.position, last) > 12)));
    this.jobs.clear(); this.searching = this.met = false; this.blind = this.cold = this.glimpse = this.winded = this.ran = 0; this.leaving = -1; this.age = this.fresh = 0;
    if (!this.unsure) this.spent = 0;
  }

  delay(usual: number) { return this.unsure ? usual + 3 : usual; }

  entry(H: Hall, stock: () => Arrival | null): Arrival | null {
    const c = H.trail[0], p = this.P, d = gap(c, p), M = H.halls.mesh;
    if (this.off(H) || d < 6 || d > 60) return stock();
    if (M) {
      const k = M.near(c, 1.5, 1.2);
      if (k >= 0) return { at: M.at(k), i: 0 };
      for (let i = 0; i < H.trail.length; i++) {
        const t = H.trail[i], o = M.near(t, 1.2, 1.2);
        if (o >= 0 && gap(t, p) > 8 && !H.inView(t)) return { at: M.at(o), i };
      }
      return stock();
    }
    const F = H.floor;
    return F && F.aim(p.x, p.z) && F.left(c.x, c.z) < 70 ? { at: copy(c), i: 0 } : stock();
  }

  private open(a: Point, b: Point) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz);
    return l < 0.4 || !this.ctx.physics.raycast({ x: a.x, y: a.y + 1.5, z: a.z }, { x: dx / l, y: dy / l, z: dz / l }, l, GROUP.static);
  }

  private sees(H: Hall, r: Seeker) {
    const o = r.position, p = this.P, d = gap(o, p);
    if (r.down || Math.abs(o.y - p.y) > 3.5) return false;
    if (H.borrowed(r as never) || d < 2.5) return true;
    if (this.searching) { const [fx, fz] = yawForward(r.yaw); if (!notices(fx, fz, p.x - o.x, p.z - o.z, this.speed > 1)) return false; }
    return d < 35 && this.open(o, p);
  }

  private mark(H: Hall, i = H.trail.length - 1) {
    const t = H.trail, a = t[Math.max(0, i - 4)], b = i >= t.length - 1 ? this.P : t[i];
    this.known = copy(b); this.crumb = i;
    const l = gap(a, b);
    if (l > 0.5) this.dir = [(b.x - a.x) / l, (b.z - a.z) / l];
  }

  private lose(H: Hall, i?: number) {
    this.mark(H, i);
    this.searching = true; this.cold = this.winded = 0; this.ran = 0; this.jobs.clear(); this.done = [xz(this.known)];
    for (const r of H.squad) { r.sees = r.direct = false; r.way = null; }
    if (this.ctx.time - this.told > 6) {
      this.told = this.ctx.time;
      this.say('Officer', this.pick(LOST));
      this.ctx.services.hud?.toast('They lost you! Keep out of sight and stay quiet', 3.5);
    }
  }

  private find(H: Hall, r: Seeker, heard: boolean) {
    this.searching = false; this.met = true; this.glimpse = 0; this.foundAt = this.ctx.time; this.unsure = false; this.blind = 0;
    this.spent *= 0.8; this.jobs.clear();
    for (const q of H.squad) { q.way = null; q.i = H.trail.length; q.sees = q === r && !heard; }
    if (this.ctx.time - this.told > 1.5) {
      this.told = this.ctx.time;
      this.say('Officer', this.pick(heard ? HEARD : FOUND));
      if (!heard) this.ctx.services.audio?.play('whistle', { at: r.position, volume: 0.5 });
      if (heard) this.ctx.services.hud?.toast('They heard you running!', 2);
    }
  }

  update(dt: number, H: Hall) {
    this.age += dt;
    if (this.off(H)) { this.searching = false; return; }
    if (!H.squad.length) return;
    const p = this.P, sp = this.speed;
    this.fresh += dt;
    if (this.leaving >= 0) {
      this.leaving += dt;
      if (this.leaving > 8 || H.squad.every((r) => !H.inView(r.position))) H.halls.over = 'lost';
      return;
    }
    if (sp > 5.6) this.roomy = Math.min(1, this.roomy + dt * 2); else if (sp > 4.6 && sp < 5.1) this.roomy = Math.max(0, this.roomy - dt);
    if (this.searching) {
      this.cold += dt;
      if (this.cold > 4 || [...this.jobs.values()].some((j) => !j.first)) this.spent += dt;
      if (this.spent > patienceFor(this.level)) return this.quit(H);
    } else if (this.met) {
      this.blind += dt;
      if (sp > 1.5 && this.worn < (this.level <= 4 ? 1 : 0.75)) this.spent += dt * wearFor(this.level);
      if (this.worn >= 1 && H.squad.every((r) => gap(r.position, p) > 4)) return this.quit(H);
      if (this.winded > 0) this.winded -= dt;
      else if (sp > 2.5 && (this.ran += dt) > breathFor(this.level)) { this.ran = 0; this.winded = WINDED; this.say('Officer', this.pick(PUFFED)); }
    }
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.2;
    this.steps.hear(sp, 0.2);
    const eye = H.squad.find((r) => this.sees(H, r));
    if (this.searching) {
      this.glimpse = eye ? this.glimpse + 0.2 : Math.max(0, this.glimpse - 0.1);
      if (eye && this.glimpse > makesOut(gap(eye.position, p))) return this.find(H, eye, false);
      const ear = earshot(sp, this.level);
      const heard = ear > 0 && H.squad.find((r) => !r.down && Math.abs(r.position.y - p.y) < 2.5 && gap(r.position, p) < ear);
      if (heard) this.find(H, heard, true);
      return;
    }
    if (eye) { this.met = true; this.unsure = false; this.blind = 0; this.mark(H); return; }
    if (this.met) {
      if (this.steps.carries(H.squad, p, this.level)) { this.blind = Math.min(this.blind, graceFor(this.level) * 0.5); return; }
      if (this.blind > graceFor(this.level) * (1 - this.worn * 0.6) && gap(p, this.known) > 4 && H.squad.every((r) => gap(r.position, p) > 4)) this.lose(H, this.crumb);
      return;
    }
    if (gap(p, H.trail[0]) > 10 && this.fresh > (this.unsure ? 1 : leadFor(this.level)) && !this.steps.carries(H.squad, p, this.level)) this.lose(H, Math.max(0, H.trail.length - 12));
  }

  private quit(H: Hall) {
    this.leaving = 0; this.searching = true; this.spent = patienceFor(this.level); this.winded = 0;
    this.jobs.clear();
    const p = this.P, g = H.floor?.g, F = g ? new FloorPath(g) : null;
    const far = F?.aim(p.x, p.z, 40) ? F.ring(22, 36, 12) : [];
    for (const r of H.squad) {
      r.sees = r.direct = false; r.way = null;
      const o = r.position, to = far.slice().sort((a, b) => Math.hypot(a[0] - o.x, a[1] - o.z) - Math.hypot(b[0] - o.x, b[1] - o.z))[0];
      this.jobs.set(r, { goal: to ? this.ground(H, to, o.y) : copy(o), path: null, grid: null, first: false, look: 0, t: 0, crumb: -1 });
    }
  }

  report(s: ChaseStatus) {
    if (s.state === 'searching') return;
    if (this.foundAt > s.foundAt) s.foundAt = this.foundAt;
    if (!this.searching) { if (this.met) s.shake = this.worn; if (this.winded > 0) s.help = 'They are winded! Get out of sight'; return; }
    s.state = 'losing'; s.shake = 0.16 + 0.84 * this.share; s.help = this.leaving >= 0 ? 'They gave up' : 'They are searching. Stay quiet';
  }

  pace(H: Hall, r: Seeker, usual: number) {
    if (this.off(H)) return usual;
    const j = this.jobs.get(r);
    if (j && !j.first) return SWEEP;
    const pace = paceFor(this.level, H.total, this.roomy) * (this.level <= 4 ? 1 - 0.15 * this.worn : 1);
    if (this.winded > 0) return pace * 0.6;
    return this.met || this.searching ? pace : Math.max(pace, usual);
  }

  ease(H: Hall, usual: number) { return this.off(H) ? usual : usual + this.speed * 0.45; }

  fair(d: number) { return this.met && this.speed > 1.5 && d < 45; }

  busy(r: object) { return this.searching && this.jobs.has(r as Seeker); }

  looks(r: object) { return this.searching && (this.jobs.get(r as Seeker)?.look ?? 0) > 0; }
  face(r: Seeker) { const j = this.jobs.get(r); return j ? yawFromDir(this.dir[0] || 1, this.dir[1]) + r.n * 2.5 + Math.sin(j.look * 2.2) * 1.1 : r.yaw; }

  private ground(H: Hall, a: XZ, y: number): Point {
    const M = H.halls.mesh;
    if (M) return { x: a[0], y: M.height(a[0], a[1], y), z: a[1] };
    return { x: a[0], y: this.ctx.services.interiors?.floor?.floorY ?? y, z: a[1] };
  }

  private route(H: Hall, j: Job) {
    const g = H.floor?.g ?? null;
    if (j.grid !== g) { j.grid = g; j.path = g ? new FloorPath(g) : null; }
    if (j.path && H.halls.mesh && !H.halls.mesh.done) j.path.goal = -1;
    return !!j.path?.aim(j.goal.x, j.goal.z);
  }

  private choose(H: Hall, r: Seeker, j: Job) {
    const g = H.floor?.g;
    j.first = false; j.t = 0; j.crumb = -1;
    if (!g) { j.goal = copy(r.position); j.look = 2; return; }
    const F = new FloorPath(g);
    if (!F.aim(this.known.x, this.known.z, 40) && !F.aim(r.position.x, r.position.z, 40)) { j.goal = copy(r.position); j.look = 2; return; }
    const reach = 8 + Math.min(14, this.spent * 0.8);
    const spots = F.ring(4, reach + 4, 24);
    const to = nextSpot(spots, { from: xz(this.known), dir: this.dir, done: this.done, hunch: xz(this.P), pull: hunchFor(this.level) }, this.rnd);
    if (!to) { j.goal = copy(r.position); j.look = 2; return; }
    this.done.push(to);
    if (this.done.length > 8) this.done.shift();
    j.goal = this.ground(H, to, r.position.y); j.path = F; j.grid = g;
  }

  steer(H: Hall, r: Seeker) {
    if (!this.searching) return false;
    r.sees = r.direct = false;
    let j = this.jobs.get(r);
    if (!j) {
      j = { goal: copy(this.known), path: null, grid: null, first: true, look: 0, t: 0, crumb: this.crumb };
      this.jobs.set(r, j);
      if (r.n > 0) { this.choose(H, r, j); j.first = true; }
    }
    const o = r.position, step = 0.25;
    j.t += step;
    r.way = copy(o);
    if (j.look > 0) {
      if ((j.look -= step) <= 0) this.choose(H, r, j);
      return true;
    }
    const there = gap(o, j.goal) < 1.6 + r.n * 0.5 && Math.abs(o.y - j.goal.y) < 2;
    if (this.leaving >= 0 && (there || j.t > 9)) { j.look = 9; return true; }
    if (there || j.t > 9) { j.first = false; j.look = 1.4 + this.rnd() * 0.8; return true; }
    if (this.route(H, j) && j.path!.left(o.x, o.z) < Infinity) {
      const n = j.path!.next(o.x, o.z);
      if (n) { r.way = this.ground(H, n, o.y); r.i = H.trail.length; return true; }
    }
    if (j.crumb >= 0) {
      const t = H.trail;
      if (r.i >= t.length) { let b = 0; for (let k = 1; k <= j.crumb; k++) if (gap(t[k], o) < gap(t[b], o)) b = k; r.i = b; }
      while (r.i < j.crumb && gap(t[r.i], o) < 0.8) r.i++;
      if (r.i <= j.crumb && gap(t[r.i], o) < 12) { r.way = copy(t[r.i]); return true; }
    }
    j.first = false; j.look = 1;
    return true;
  }
}
