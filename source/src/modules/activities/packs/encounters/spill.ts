import { unmark } from '../../play-real/sweep/encounters.ts';
import { stretchNear } from '../../play-fix/road/fixes.ts';
import { rack, strike, tumble, type Cones, type Pin } from '../../play-world/road/cones.ts';
import { inWorld } from '../../play-world/road/scene.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { dist, type Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { add, reachable } from './layout.ts';
import { spilled, trafficCone } from './props.ts';
import { groundAt, type Stage } from './stage.ts';
import { dim } from '../../play-world/encounters/scene.ts';

const KINDS = ['notes', 'snack', 'bottle'] as const;
const PAY = 5;

interface Bit { o: THREE.Object3D; from: XZ; to: XZ; y0: number; y1: number; t: number }

export class Spill {
  got = 0;
  dropped = 0;
  shown = '';
  private show = 0;
  private bits: Bit[] = [];
  private st: Stage;
  private most: number;
  private reach: number;
  private side: number;

  constructor(st: Stage, most: number, reach: number, side: number) { this.st = st; this.most = most; this.reach = reach; this.side = side; }

  get kind() { return KINDS[this.dropped % KINDS.length]; }

  drop(path: Path, s: number, rng: () => number) {
    if (this.dropped >= this.most) return null;
    const q = path.sample(s), k = (this.dropped % 2 ? 1 : -1) * this.side * (0.6 + rng() * 0.6), sites = this.st.host.sites;
    const to = [k, -k, 0].map((o) => add(q.at, [-q.dz, q.dx], o)).find((p) => !sites.blocked(p, 0.5) && reachable(sites, q.at, p));
    if (!to) return null;
    const kind = this.kind;
    this.dropped++;
    const o = this.st.prop(spilled(kind), q.at, 0, 1.2);
    this.st.world?.fate(o, 'stay', lie, 0.15);
    this.bits.push({ o, from: [q.at[0], q.at[1]], to, y0: o.position.y, y1: groundAt(this.st.ctx, to[0], to[1], o.position.y) + 0.9, t: 0 });
    this.st.sound('swish', q.at, 0.7);
    return kind;
  }

  tick(s: Session, dt: number, took: (at: XZ) => void) {
    if (this.show > 0 && (this.show -= dt) <= 0) this.shown = '';
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i], p = b.o.position;
      b.t += dt;
      const k = Math.min(1, b.t / 0.6);
      p.set(b.from[0] + (b.to[0] - b.from[0]) * k, b.y0 + (b.y1 - b.y0) * k + Math.sin(k * Math.PI) * 1.6 + (k === 1 ? Math.sin(b.t * 4) * 0.12 : 0), b.from[1] + (b.to[1] - b.from[1]) * k);
      b.o.rotation.y += dt * 3;
      if (k < 0.5) continue;
      if (dist(s.here, b.to) < this.reach) {
        this.bits.splice(i, 1); this.got++;
        this.st.take(b.o);
        s.bonus += PAY;
        this.shown = `Saved! +$${PAY}`; this.show = 2;
        s.data.spilled = this.got;
        this.st.sound('collect', undefined, 0.6, 0.95 + this.got * 0.08);
        s.ctx.input.rumble?.(0.2, 70);
        if (!s.car) s.ctx.state.stamina = Math.min(100, s.ctx.state.stamina + 20);
        took(b.to);
      } else if (b.t > 14) { this.bits.splice(i, 1); this.lose(b); }
    }
  }

  clear() { for (const b of this.bits.splice(0)) this.lose(b); }

  private lose(b: Bit) {
    const w = this.st.world;
    if (!w) { this.st.take(b.o); return; }
    const o = b.o, p = o.position, floor = b.y1 - 0.9 + 0.15;
    dim(o);
    this.st.every((dt) => {
      if (o.parent !== this.st.root || p.y <= floor) return;
      p.y = Math.max(floor, p.y - 4 * dt); o.rotation.x = Math.min(FLAT, o.rotation.x + 6 * dt);
    });
  }
}

const FLAT = Math.PI / 2;
const lie = (o: THREE.Object3D) => { o.rotation.x = FLAT; };

export class Bowling {
  private st: Stage;
  private bins: Pin[] = [];
  private kept: Cones | null = null;
  at: XZ | null = null;
  hit = false;
  dared = false;

  private rng: () => number;

  constructor(st: Stage, path: Path, s: number, rng: () => number) {
    this.st = st; this.rng = rng;
    s = stretchNear(st.host.sites, path, s);
    const q = path.sample(s), sites = st.host.sites;
    if (!sites.onRoadway(q.at) || !sites.onRoadway(path.sample(s - 20).at)) return;
    const r = q.width > 6 ? Math.min(2.5, q.width / 4) : 1.5;
    this.at = add(q.at, [-q.dz, q.dx], r);
    this.kept = rack(st.host, this.at, () => [[0, 0], [1.1, -0.6], [1.1, 0.6], [2.2, -1.2], [2.2, 0], [2.2, 1.2]].map(([f, o]) => {
      const c = trafficCone();
      for (const m of c.children) { m.scale.multiplyScalar(1.5); m.position.multiplyScalar(1.5); }
      unmark(c);
      const home = add(add(q.at, [q.dx, q.dz], f), [-q.dz, q.dx], r + o);
      c.position.set(home[0], groundAt(st.ctx, home[0], home[1]), home[1]);
      return { o: c, v: null, y: c.position.y, t: 0, home };
    }));
    this.bins = this.kept.pins;
  }

  get up() { return !!this.kept?.up; }
  hold() { this.kept?.hold(); }
  tend() { this.kept?.tend(); }

  tick(s: Session, dt: number) {
    const car = s.car;
    let struck = false;
    if (!this.at || !this.kept) return false;
    if (!this.kept.up) { this.kept.tend(); return false; }
    if (!this.hit && (!car || Math.hypot(this.at[0] - car.position.x, this.at[1] - car.position.z) > 12)) return false;
    for (const b of this.bins) {
      if (b.v) { tumble(this.st.host, b, dt); continue; }
      const p = b.o.position;
      if (!car || Math.abs(car.speed) < 4 || Math.hypot(p.x - car.position.x, p.z - car.position.z) > car.size.z / 2 + 1.2) continue;
      strike(b, car, this.rng);
      if (!this.hit) { this.hit = struck = true; this.st.sound('impact_plastic', [p.x, p.z], 1); this.st.sound('ball_bounce', [p.x, p.z], 0.8); }
    }
    return struck;
  }

  clear() { this.kept?.done(); this.kept = null; this.bins = []; this.at = null; }
}
