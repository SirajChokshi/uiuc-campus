import { overdue } from '../people-street/doorstep.ts';
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Doorways } from '../classchange/doorways.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';
import type { Door } from '../spots.ts';
import { angleDiff, clamp } from '../util.ts';

type Goal = NonNullable<Agent['goal']>;

export interface Through {
  out: boolean;
  alpha: number;
  veiled: boolean;
  goal: Goal;
  x: number; z: number; fx: number; fz: number;
  endX: number; endY: number; endZ: number;
  mouth: Mouth;
  pace: number;
  span: number; len: number;
  t: number; waited: number; hold: number; took: number;
  cued: boolean;
  reach: number;
  fading: boolean;
}

interface Mouth {
  x: number; z: number; fx: number; fz: number;
  atX: number; atZ: number; depth: number;
  half: number; steps: number[];
  sound: string; hand: boolean; main: boolean;
}

export interface Leaves { at: XZ; yaw: number; width: number; y: number; leaf: string }

export interface Stage {
  fade(a: Agent, alpha: number, dt: number): boolean | null;
  unfade(a: Agent, hold: boolean): void;
  reach?(a: Agent): void;
  sound?(name: string, at: V3): void;
  wall?(x: number, y: number, z: number, dx: number, dz: number, reach: number): number;
  stoop?(x: number, y: number, z: number): number | undefined;
  drawn?(b: Building, e: Entrance, from: XZ, y: number): Leaves | null | undefined;
}

const DEEPEST = 7, HIGHEST = 2.6, RISER = 0.4;

const ease = (k: number) => k * k * (3 - 2 * k);
const face = (a: Agent, dt: number) => { a.yaw += clamp(angleDiff(a.yaw, a.face), -7 * dt, 7 * dt); };
function soundOf(b: Building, e: Entrance, l?: Leaves) {
  const leaf = l?.leaf ?? e.door;
  if (leaf === 'open' || e.kind === 'gate') return '';
  if (e.treatment === 'revolving') return 'door_auto';
  if (leaf === 'glass' && /^(commercial|library|hospital|medical|dining)/.test(b.kind ?? '')) return 'door_auto';
  return leaf === 'metal' || /^(academic|university|college|dorm|religious|library)/.test(b.kind ?? '') ? 'door_heavy' : 'door_open';
}

export class Passages {
  stage: Stage | null = null;
  most = 3;
  private sim: Sim;
  private doors: Doorways;
  private live: Agent[] = [];
  private mouths = new WeakMap<Door, Mouth | null>();
  private used = new WeakMap<Door, number>();
  private heard = -9;

  constructor(sim: Sim, doors: Doorways) { this.sim = sim; this.doors = doors; }

  private ground(x: number, z: number) { return this.doors.ground(x, z); }
  private watched(x: number, y: number, z: number) { return this.doors.watched(x, y, z); }

  seen(d: Door) { return this.watched(d.x, this.ground(d.x, d.z), d.z); }
  active() {
    for (let i = this.live.length - 1; i >= 0; i--) if (!this.live[i].alive) this.live.splice(i, 1);
    return this.live.length;
  }
  busy(d: Door) { return (this.used.get(d) ?? -9) > this.sim.time - 1.4; }

  private find(x: number, z: number): Door | null {
    for (const d of this.sim.crowd.host.doors) if (d.x === x && d.z === z) return d;
    return null;
  }

  private mouth(d: Door): Mouth | null {
    const had = this.mouths.get(d);
    if (had !== undefined && (!had || (had.atX === d.x && had.atZ === d.z))) return had;
    const b = d.building;
    let list: Entrance[] = [];
    try { list = this.sim.host().world.entrances(b) ?? b.entrances ?? []; } catch { list = b.entrances ?? []; }
    const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
    let best: Entrance | null = null, least = Infinity;
    for (const e of list) {
      if (!e?.at || (e.yaw ?? 0) !== d.yaw) continue;
      const ox = d.x - e.at[0], oz = d.z - e.at[1], k = Math.abs(oz * fx - ox * fz) * 4 + Math.abs(ox * fx + oz * fz);
      if (k < least) { least = k; best = e; }
    }
    const m = best ? this.measure(d, best) : null;
    this.mouths.set(d, m);
    return m;
  }

  private measure(d: Door, e: Entrance & { doorY?: number }): Mouth | null {
    if (e.door === 'overhead' || /^(canopy|utility|parking|greenhouse)$/.test(d.building.kind ?? '') || /garage|loading|emergency|exit/i.test(e.kind ?? '')) return null;
    const y = this.ground(d.x, d.z);
    let l: Leaves | null | undefined;
    try { l = this.stage?.drawn?.(d.building, e, [d.x, d.z], y); } catch { l = undefined; }
    if (l === null) return null;
    const at = l ?? { at: e.at, yaw: e.yaw ?? 0, width: e.width ?? (e.main ? 1.8 : 1.1), y };
    let [x, z] = at.at;
    const fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw), ox = d.x - x, oz = d.z - z;
    let depth = ox * fx + oz * fz;
    const side = Math.abs(oz * fx - ox * fz);
    if (depth > DEEPEST || depth < -1 || side > 2.6) return null;
    const sill = l ? l.y : e.doorY;
    if (sill !== undefined && (sill - y > HIGHEST || sill - y < -1.2)) return null;
    if (!l && this.stage?.wall) {
      const from = Math.max(0, depth), wall = this.stage.wall(x + fx * from, y + 1.7, z + fz * from, -fx, -fz, from + 2);
      if (wall < from - 0.4) { const k = from - wall; x += fx * k; z += fz * k; depth -= k; }
    }
    if (depth < 0) { x += fx * depth; z += fz * depth; depth = 0; }
    const steps = [0];
    const stoop = this.stage?.stoop;
    if (stoop) {
      let top = y;
      const n = Math.ceil(Math.max(depth, RISER) / RISER);
      for (let i = 1; i <= n; i++) {
        const k = Math.min(1, (i * RISER) / Math.max(depth, 0.01)) * Math.max(0, 1 - 0.15 / Math.max(depth, 0.15));
        const s = stoop(d.x + (x - d.x) * k, top, d.z + (z - d.z) * k);
        if (s !== undefined && s - top < 1) top = Math.max(top, Math.min(y + HIGHEST, s));
        steps.push(top - y);
      }
      if (sill !== undefined && sill > top + 0.3 && sill > y) {
        for (let i = 1; i <= n; i++) steps[i] = Math.max(steps[i], ((sill - y) * i) / n);
      }
    }
    const sound = soundOf(d.building, e, l);
    return { x, z, fx, fz, depth, atX: d.x, atZ: d.z, half: clamp(at.width / 2 - 0.4, 0, 0.5), steps, sound, hand: !!sound && sound !== 'door_auto', main: !!e.main };
  }

  private floor(t: Through, x: number, z: number) {
    const m = t.mouth;
    if (m.steps.length < 2) return t.endY;
    const u = clamp((m.depth - ((x - m.x) * m.fx + (z - m.z) * m.fz)) / RISER, 0, m.steps.length - 1.001), i = Math.floor(u);
    return t.endY + m.steps[i] + (m.steps[i + 1] - m.steps[i]) * (u - i);
  }

  rank(d: Door) { const m = this.mouth(d); return !m ? 2 : m.main ? 0 : 1; }

  takes(a: Agent, d: Door) { return !!this.mouth(d) && this.heading(d) + (a.group?.members.length ?? 1) <= 4; }
  private heading(d: Door) {
    let n = 0;
    for (const b of this.sim.agents) if (b.goal && b.goal.then === 'door' && b.goal.x === d.x && b.goal.z === d.z) n++;
    return n;
  }

  exits(list: readonly Door[]) {
    const f = this.sim.focus, found: { d: Door; k: number }[] = [];
    for (const d of list) {
      const r = Math.hypot(d.x - f.x, d.z - f.z);
      if (r < 5 || r > 50 || this.busy(d) || !this.seen(d)) continue;
      const m = this.mouth(d);
      if (m) found.push({ d, k: r + (m.main ? 0 : 15) });
    }
    return found.sort((u, v) => u.k - v.k).slice(0, 4).map((o) => o.d);
  }

  opens(d: Door) { return !!this.mouth(d) && !this.busy(d) && this.active() < this.most; }

  private start(a: Agent, out: boolean, m: Mouth, pace: number): Through {
    const p = a.position, brisk = pace > 2.3;
    pace = brisk ? 2.8 : clamp(pace, 1.2, 1.8);
    const len = brisk ? 0.45 : 0.7, { fx, fz } = m;
    let endX = p.x, endZ = p.z;
    const lat = clamp((p.z - m.z) * fx - (p.x - m.x) * fz, -m.half, m.half);
    const x = m.x - fz * lat + fx * 0.2, z = m.z + fx * lat + fz * 0.2;
    const depth = (p.x - x) * fx + (p.z - z) * fz;
    if (out && depth < 0.9) {
      const ex = x + fx * 0.9, ez = z + fz * 0.9;
      if (this.sim.obs.free(ex, ez, 0.3) && !this.sim.obs.crossesWall(p.x, p.z, ex, ez)) { endX = ex; endZ = ez; }
    }
    const run = Math.hypot(endX - x, endZ - z);
    const t: Through = { out, alpha: out ? 0 : 1, veiled: out, goal: a.goal!, x, z, fx, fz, endX, endY: p.y, endZ, mouth: m,
      pace, span: Math.min(run, pace * len), len, t: 0, waited: 0, hold: 0, cued: false, reach: 0, fading: false, took: 0 };
    if (out) {
      t.len = clamp(run / pace, len, 0.9);
      p.x = x; p.z = z; p.y = this.floor(t, x, z);
      if (run > 0.05) a.yaw = a.face = yawFromDir(endX - x, endZ - z);
      a.anim = brisk ? 'run' : 'walk'; a.speed = pace;
    } else if (m.hand && !brisk) { t.span = Math.min(run, 0.6); t.len = 0.6; if (run < 0.5) t.span = run + 1; }
    else if (run < pace * len * 0.8) t.span = run + 1;
    a.passage = t; a.coast = false;
    this.active();
    this.live.push(a);
    return t;
  }

  comeOut(a: Agent, d: Door, later = 0) {
    if (!a.goal || !this.seen(d)) return;
    const m = this.mouth(d);
    if (!m) return;
    this.used.set(d, this.sim.time + later);
    const t = this.start(a, true, m, this.sim.crowd.pace(a));
    t.hold = later;
    if (t.hold <= 0) this.show(a, t, 0);
  }

  goIn(a: Agent, goal: Goal) {
    const d = this.find(goal.x, goal.z), m = d && this.mouth(d);
    if (!d || !m) return false;
    a.goal = goal;
    this.start(a, false, m, this.sim.crowd.pace(a));
    this.used.set(d, this.sim.time);
    return true;
  }

  private walkOn(a: Agent) {
    a.goal = null; a.edge = null; a.timer = 30;
    this.sim.crowd.host.rejoin(a);
  }

  private show(a: Agent, t: Through, dt: number): boolean | null {
    if (this.stage) {
      if (!t.fading && this.faders() >= this.most) return null;
      const r = this.stage.fade(a, t.alpha, dt);
      if (r) t.fading = t.veiled = true;
      return r;
    }
    if (!t.fading && this.faders() >= this.most) return null;
    t.fading = t.veiled = true;
    return true;
  }
  private faders() { let n = 0; for (const b of this.live) if (b.alive && b.passage?.fading) n++; return n; }

  private stand(a: Agent) { a.velocity.x = a.velocity.z = 0; a.speed = 0; a.anim = 'idle'; }

  update(dt: number) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const a = this.live[i];
      if (a?.alive && a.passage) this.tick(a, dt);
    }
  }

  private tick(a: Agent, dt: number) {
    const t = a.passage!, p = a.position, sim = this.sim;
    if (a.coasted > 0) { p.x -= a.coastX * a.coasted; p.z -= a.coastZ * a.coasted; a.coasted = 0; }
    a.coast = false;
    if (a.goal !== t.goal || a.state !== 'walk' || a.mind?.act) {
      if (t.out && t.alpha <= 0) sim.remove(a); else this.drop(a);
      return;
    }
    if (t.hold > 0) { t.hold -= dt; a.speed = 0; return; }
    const tx = t.out ? t.endX : t.x, tz = t.out ? t.endZ : t.z;
    const left = Math.hypot(tx - p.x, tz - p.z);
    const ask = t.out || t.fading || left <= t.span + t.pace * 0.6;
    const ready = ask ? this.show(a, t, dt) : true;
    if (!ready && (t.out || left <= t.span)) {
      t.waited += dt;
      if (t.out) { a.speed = 0; if (t.waited > 3) sim.remove(a); return; }
      this.stand(a); a.face = yawFromDir(-t.fx, -t.fz); face(a, dt);
      if (t.waited > 1 && !this.watched(p.x, p.y, p.z)) sim.remove(a);
      else if (t.waited > 4) { this.drop(a); this.walkOn(a); }
      return;
    }
    let dx = left > 1e-4 ? (tx - p.x) / left : 0, dz = left > 1e-4 ? (tz - p.z) / left : 0;
    if (!t.out && left > t.span + 0.5) {
      const gx = t.x + t.fx * t.span - p.x, gz = t.z + t.fz * t.span - p.z, g = Math.hypot(gx, gz) || 1;
      dx = gx / g; dz = gz / g;
    }
    const byHand = !t.out && t.mouth.hand && t.pace < 2.4;
    if ((t.out || left <= (byHand ? t.span : t.span + 0.8)) && t.fading) this.cue(a, t);
    if (t.reach > 0) { t.reach -= dt; this.stand(a); a.face = yawFromDir(-t.fx, -t.fz); face(a, dt); return; }
    const going = t.out || left <= t.span || t.t > 0;
    const pace = going ? clamp(left / Math.max(0.05, t.len - t.t), t.pace * (byHand ? 0.7 : 0.55), t.pace) : t.pace;
    const step = Math.min(left, pace * dt);
    p.x += dx * step; p.z += dz * step;
    const moving = step > 1e-4;
    if (moving) { a.velocity.x = dx * pace; a.velocity.z = dz * pace; a.speed = pace; a.anim = t.pace > 2.4 ? 'run' : 'walk'; }
    else this.stand(a);
    if (left > 0.1) { a.face = yawFromDir(dx, dz); face(a, dt); }
    p.y += (this.floor(t, p.x, p.z) - p.y) * Math.min(1, dt * 12);
    if (!going) {
      if ((t.took += dt) > 10) { this.drop(a); this.walkOn(a); }
      return;
    }
    t.t += dt;
    const k = ease(clamp(t.t / t.len, 0, 1));
    t.alpha = t.out ? k : 1 - k;
    if (k >= 1) {
      if (!t.out) { sim.remove(a); return; }
      if (left - step < 0.05 || (sim.obs.free(p.x, p.z, 0.3) && !sim.obs.crossesWall(p.x, p.z, t.endX, t.endZ)) || overdue(a, t)) this.drop(a);
    }
    if (a.passage && this.stage && t.fading) this.stage.fade(a, t.alpha, 0);
  }

  private cue(a: Agent, t: Through) {
    if (t.cued) return;
    t.cued = true;
    const m = t.mouth;
    if (!m.sound) return;
    if (!t.out && m.hand && t.pace < 2.4) { t.reach = 0.4; this.stage?.reach?.(a); }
    if (a.dist > 26 || this.sim.time - this.heard < 2.5) return;
    this.heard = this.sim.time;
    this.stage?.sound?.(m.sound, { x: t.x, y: a.position.y + 1, z: t.z });
  }

  private drop(a: Agent) {
    const t = a.passage, p = a.position;
    if (!t) return;
    a.passage = null;
    const i = this.live.indexOf(a);
    if (i >= 0) this.live.splice(i, 1);
    if (!this.sim.obs.free(p.x, p.z, 0.25) || this.sim.obs.crossesWall(p.x, p.z, t.endX, t.endZ)) { p.x = t.endX; p.z = t.endZ; p.y = t.endY; }
    else p.y = this.ground(p.x, p.z);
    a.ground = p.y; a.gx = 1e9; a.checkX = p.x; a.checkZ = p.z; a.checkT = 0;
    this.stage?.unfade(a, true);
  }

  reset() { this.live.length = 0; this.heard = -9; }
}
