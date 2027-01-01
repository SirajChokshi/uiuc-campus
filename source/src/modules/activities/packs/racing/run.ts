import { named } from '../../keys-story/words.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import type { QuestSet } from '../../play-world/api.ts';
import type { Step } from '../../plan.ts';
import { Board } from './board.ts';
import { clearLine, fitGate, SELF_CLEARED, frameClear, Scenery, widenLine, type Frame } from './clearance.ts';
import type { Ride } from './driver.ts';
import { clamp, type Track } from './track.ts';

const LIGHT: VehicleKind[] = ['bike', 'scooter'];
const HEAVY: VehicleKind[] = ['bus', 'truck', 'firetruck', 'ambulance', 'police'];
export const isBike = (k: VehicleKind) => LIGHT.includes(k);
export const isCar = (k: VehicleKind) => !LIGHT.includes(k) && !HEAVY.includes(k);
export const xz = (v: Vehicle): XZ => [v.position.x, v.position.z];
const SCENERY = 2 | 32;
const LEAVE = 40;

export const segDist = (p: XZ, a: XZ, b: XZ) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
  const t = l ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l, 0, 1) : 0;
  return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
};

export class Course {
  readonly s: Session;
  readonly path: Path;
  readonly t: Track;
  readonly board: Board;
  ride: Vehicle;
  prev: XZ;
  cutting = false;
  excused = -1;
  private get excuseReach() { return this.t.ch.bike ? 60 : 110; }
  resets = 0;
  readonly scenery: Scenery;
  list: Gate[] = [];
  grid?: QuestSet;
  skip = -1;
  private hidden(g: Gate) { return !g.finish && g.s <= this.skip; }
  private veiled = false;
  private opened?: Gate;
  private watch = 0;
  private cleared = new Set<string>();
  private gaze = -1;
  off = 0;
  private out = 0;
  private wrong = 0;
  private away = 0;
  private still = 0;
  private kept: { step: Step; text: string; at: XZ } | null = null;
  private burst = false;
  private hp = 0;

  constructor(s: Session, path: Path, t: Track, ride: Vehicle) {
    this.s = s; this.path = path; this.t = t; this.ride = ride;
    this.prev = s.here;
    this.scenery = new Scenery(s.ctx);
    this.board = new Board(s.ctx, s.color);
    s.data.track = t; s.data.course = this;
    s.cleanup(() => { this.restore(); this.board.remove(); });
    s.on('vehicle:crash', (e) => {
      const c = this.ride;
      if ((e.vehicle !== c && e.other !== c) || s.car !== c) return;
      if (c.health < 50) c.health = 50;
      const hp = s.ctx.state.health;
      if (hp > 0 && hp < this.hp) s.ctx.services.player.heal(this.hp - hp);
    });
    s.prompt({ label: 'Back on course', at: null, priority: 5, enabled: () => !!this.car && (this.away > 2 || this.still > 2.5), run: () => this.reset() });
  }

  get car(): Vehicle | null {
    const c = this.s.car;
    return c && (this.t.ch.bike ? isBike(c.kind) : isCar(c.kind)) ? c : null;
  }
  get racing() { return this.s.elapsed > 0; }

  ground = (x: number, z: number, y?: number) => {
    const g = this.s.ctx.services.world?.groundY(x, z, y);
    return g !== undefined && Number.isFinite(g) ? g : this.s.ctx.geo.height(x, z);
  };

  private shape?: object;
  clear = (x: number, y: number, z: number, yaw: number, self?: Ride) => {
    const ph = this.s.ctx.physics, R = ph.R, ch = this.t.ch;
    this.shape ??= new R.Cuboid(ch.halfW, 0.35, ch.halfL);
    return !ph.world.intersectionWithShape({ x, y: y + 0.95, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) },
      this.shape as InstanceType<typeof R.Cuboid>, R.QueryFilterFlags.EXCLUDE_SENSORS, (0xffff << 16) | SCENERY, undefined, (self as Vehicle | undefined)?.body ?? undefined);
  };
  feel = (self: Ride, len: number) => {
    const r = self as Vehicle, fx = -Math.sin(r.yaw), fz = -Math.cos(r.yaw);
    const hit = this.s.ctx.physics.raycast({ x: r.position.x, y: r.position.y + 0.85, z: r.position.z }, { x: fx, y: 0, z: fz }, len, SCENERY);
    return hit && Math.abs(hit.normal.y) < 0.6 ? hit.dist : Infinity;
  };

  survey(from: number, to: number) {
    const { world, nature } = this.s.ctx.services, t = this.t;
    for (let d = from; d < Math.min(to, t.length); d += 10) {
      const i = t.i(d + 5), x = t.x[i], z = t.z[i], r = 6 + Math.max(-t.lo[i], t.hi[i]) + 1;
      for (const p of world?.propsNear?.(x, z, r) ?? []) {
        if (/crossing|marking|manhole|drain|paint|decal/.test(p.kind) || (p.height !== undefined && p.height < 0.4)) continue;
        t.block(p.x, p.z, clamp(p.radius ?? 0.3, 0.2, 4), d + 5);
      }
      for (const q of nature?.treesNear?.(x, z, r) ?? []) t.block(q.x, q.z, (q.trunk || 0.3) + 0.1, d + 5);
    }
    t.settle();
  }

  private restore() {
    if (!this.kept) return;
    const { step, text, at } = this.kept;
    step.text = text; step.at = at; this.kept = null;
  }

  tick(dt: number): boolean {
    const s = this.s, c = this.car, step = s.step;
    this.board.tick(dt);
    this.hp = s.ctx.state.health;
    if (this.kept && this.kept.step !== step) this.restore();
    const along = this.path.sample(s.along).at, p = s.here;
    this.off = Math.hypot(p[0] - along[0], p[1] - along[1]);
    if (!c) {
      this.out += dt;
      if (this.out > LEAVE) { s.fail('You left your ride behind'); return false; }
      this.kept ??= { step, text: step.text, at: step.at };
      const has = s.ctx.services.vehicles.all.includes(this.ride);
      step.text = `${this.t.ch.bike ? `Get back on ${has ? 'your' : 'a'} bike` : `Get in ${has ? 'your' : 'a'} car`} (${named(s.ctx.input, 'vehicle', 'F', 'foot')})`;
      if (has) step.at = xz(this.ride);
      step.progress = `Hurry back · ${Math.ceil(LEAVE - this.out)} s`;
      return true;
    }
    this.ride = c; this.out = 0;
    this.restore();
    const live = s.elapsed > 3;
    this.away = this.off > (this.t.ch.bike ? 14 : 30) && !this.cutting ? this.away + dt : 0;
    this.still = live && Math.abs(c.speed) < 1 && (s.ctx.input.held('forward') || s.ctx.input.held('back')) ? this.still + dt : Math.abs(c.speed) < 1 ? this.still * 0.995 : 0;
    const back = !this.cutting && Math.abs(wrapAngle(c.yaw - this.t.yaw(s.along))) > 2.2 && c.speed > 3;
    this.wrong = back ? this.wrong + dt : 0;
    if (this.wrong > 1.2) this.board.call('Wrong way', 'Turn around', '#ff7b82', 0.3);
    else if (this.away > 2) this.board.call('Off course', '', '#ffc35a', 0.3);
    return true;
  }

  reset() {
    const c = this.car;
    if (!c) return;
    const vs = this.s.ctx.services.vehicles, t = this.t;
    let at = this.s.along;
    for (let k = 0; k < 8; k++) {
      const q = t.at(Math.max(0, at), 0);
      if (!vs.near(q.x, q.z, t.ch.halfL * 2 + 2).some((v) => v !== c)) break;
      at = Math.max(0, at - t.ch.halfL * 2 - 4);
    }
    const q = t.at(at, t.line[t.i(at)]);
    c.place(q.x, this.ground(q.x, q.z, c.position.y) + 0.3, q.z, t.yaw(at), 0);
    this.prev = [q.x, q.z];
    this.away = this.still = this.wrong = 0;
    this.resets++;
    this.excused = -1;
  }

  keepClear(dt: number, around = this.s.along) {
    if ((this.watch -= dt) > 0) return;
    this.watch = 0.3;
    const t = this.t, c = this.car, sc = this.scenery, ahead = t.ch.bike ? 18 : 30;
    if (!c) return;
    sc.level = c.position.y;
    const m = t.at(around + ahead);
    clearLine(t, sc, around + ahead, m.x, m.z, ahead + 8, c.position.y, this.cleared);
    for (const g of this.list) {
      const d = g.s - around;
      if (d < -5 || d > 450) continue;
      const stage = d < 35 ? 3 : d < 90 ? 2 : 1;
      if (g.fit >= stage && (!g.shown || d > 90 || frameClear(sc, { x: g.at[0], z: g.at[1], yaw: g.yaw, width: g.width }, t.ch.halfL))) continue;
      g.fit = stage;
      if (stage > 1) widenLine(t, sc, g.home, c.position.y);
      this.place(g);
    }
  }

  shift(g: Gate, s: number, seen?: (f: Frame) => boolean) { g.home = s; g.fit = 0; g.moved = g.onward = true; g.seen = seen; this.place(g); }

  private place(g: Gate) {
    const t = this.t, bike = t.ch.bike, step = bike ? 4 : 8, k = this.list.indexOf(g);
    const min = (this.list[k - 1]?.s ?? 0) + 25, max = (this.list[k + 1]?.s ?? t.length) - 25;
    const slides = g.finish ? [0] : [0, 1, -1, 2, -2, 3, 4, -3, 5, -4].filter((n) => n >= 0 || !g.onward).map((n) => n * step).filter((d) => g.home + d > min && g.home + d < max);
    const cur = { x: g.at[0], z: g.at[1], yaw: g.yaw, width: g.width };
    const was = !g.moved && g.s === g.home && g.shown ? cur : undefined;
    const ways = slides.length ? slides : [0], f = (g.seen && fitGate(this.scenery, t, g.home, g.full, ways, undefined, undefined, g.seen)) || fitGate(this.scenery, t, g.home, g.full, ways, was);
    g.moved = false;
    g.shown = !!f;
    if (!f) return;
    g.at = [f.x, f.z]; g.yaw = f.yaw; g.width = f.width; g.s = f.s;
    g.step.at = g.at; g.step.s = g.s;
    if (!g.finish) { const q = this.path.sample(g.s + 45).at; g.turn = wrapAngle(Math.atan2(-(q[0] - f.x), -(q[1] - f.z)) - g.yaw); }
  }

  reached(g: Gate) {
    if (!this.car) return false;
    const p = this.s.here, a = this.s.along;
    const from = Math.hypot(p[0] - this.prev[0], p[1] - this.prev[1]) > 30 ? p : this.prev;
    this.prev = p;
    if (segDist(g.at, from, p) < g.radius || (g.s <= this.excused && a > g.s - this.excuseReach)) return true;
    if (!(a > g.s + 12)) return false;
    if (this.off < g.radius * 1.5) return true;
    return !g.finish && a >= g.s + 39 && this.path.project(p, g.s, g.s + this.excuseReach).d < g.radius;
  }

  passed() { this.burst = true; }

  draw(fx: Markers, g: Gate, next: Gate | undefined) {
    if (this.burst) { this.burst = false; const p = this.s.ctx.services.player.position; fx.burst(p.x, p.y, p.z, this.s.color); }
    if (!this.car) { if (this.s.ctx.services.vehicles.all.includes(this.ride)) fx.cue(this.ride.position.x, this.ride.position.z, this.s.color, this.s.icon); }
    while (this.hidden(g) && next) { g = next; next = this.list[this.list.indexOf(g) + 1]; }
    if (next && this.hidden(next)) next = this.list.slice(this.list.indexOf(next)).find((q) => !this.hidden(q));
    if (!this.cutting) this.opened = undefined;
    else if (this.opened !== g) this.veiled = true;
    if (this.veiled) {
      if (this.car && (this.cutting || g.s - this.s.along > 20)) {
        const now = this.s.ctx.time;
        if (now < this.gaze) return;
        const eye = this.s.ctx.camera.position, f = { x: g.at[0], z: g.at[1], yaw: g.yaw, width: g.width };
        if ((this.cutting && g.seen?.(f) === false) || this.scenery.screened(eye.x, eye.z, f)) { this.gaze = now + 0.1; return; }
      }
      this.veiled = false;
      if (this.cutting) this.opened = g;
    }
    if (this.cutting) next = undefined;
    if (next?.shown) fx.gate(next.at[0], next.at[1], next.yaw, next.width, this.s.color, 'after', 0);
    if (g.shown) fx.gate(g.at[0], g.at[1], g.yaw, g.width, this.s.color, g.finish ? 'finish' : 'next', g.turn);
  }
}

export interface Gate {
  at: XZ; s: number; yaw: number; width: number; radius: number; finish: boolean; turn: number; text: string; progress: string;
  home: number; full: number; stock: XZ; step: Step; fit: number; shown: boolean; moved: boolean;
  onward: boolean;
  seen?: (f: Frame) => boolean;
}

export function gates(path: Path, steps: Step[], on: (s: Session) => Course | undefined, cross: (s: Session, i: number, g: Gate) => boolean, made?: (list: Gate[]) => void) {
  const list: Gate[] = steps.map((q, i) => {
    const at = path.sample((q.s ?? 0) + 45).at;
    return { at: q.at, s: q.s ?? 0, yaw: q.yaw ?? 0, width: q.width ?? 8, radius: q.radius, finish: i === steps.length - 1,
      turn: i < steps.length - 1 ? wrapAngle(Math.atan2(-(at[0] - q.at[0]), -(at[1] - q.at[1])) - (q.yaw ?? 0)) : 0, text: q.text, progress: q.progress ?? '',
      home: q.s ?? 0, full: q.width ?? 8, stock: q.at, step: q, fit: 0, shown: true, moved: false, onward: false };
  });
  const out = steps.map((q, i): Step => ({
    ...q, type: 'custom',
    script: {
      tick: (s) => {
        const c = on(s), g = list[i];
        if (!c || !c.reached(g)) return false;
        if (cross(s, i, g)) return false;
        c.passed();
        return true;
      },
      draw: (s, fx) => on(s)?.draw(fx, list[i], list[i + 1]),
    },
  }));
  list.forEach((g, i) => { g.step = out[i]; });
  SELF_CLEARED.add(out);
  made?.(list);
  return out;
}

export function blocked(s: Session): string {
  const S = s.ctx.services;
  if ((S.police?.level ?? 0) > 0) return 'Lose the police first';
  if (S.transit?.riding) return 'Get off the bus first';
  return '';
}
