import { Quaternion, Vector3 } from 'three';
import type { Physics, RAPIER } from '../../core/physics.ts';
import { breakPane, brokenPanes, mendPanes } from './broken-glass.ts';
import { grounding } from './drive-rollover/hook.ts';
import { MOST, wornCost, wornDent } from './durable/rules.ts';
import type { PaneName } from './panes.ts';
import { placeBent } from './wreck/bendy/contact.ts';
import { placeBlow } from './wreck/dents/contact.ts';
import type { Wreck } from './wreck/state.ts';
import { cornerOf, lampsOf } from './wreck/lamps/lamps.ts';

export const ZONE = { fl: 0, fr: 1, rl: 2, rr: 3, leftF: 4, leftR: 5, rightF: 6, rightR: 7 } as const;
export const ZONES = 8;
export const LAMP_OUT = 0.25;
export const GLASS_CRACKS = 0.3;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function severity(dv: number, tough = 1, otherCar = false) {
  const k = dv * Math.sqrt(tough) * (otherCar ? 1.35 : 1);
  return Math.sqrt(clamp01((k - 4) / 40));
}

export class Dents {
  readonly zones = new Float32Array(ZONES);
  gone = 0;
  bare = 0;
  charged: number | null = null;
  wreck: Wreck | null = null;
  changed?: (k: number) => void;
  holds?: () => boolean;
  private health = 100;
  private seed: number;
  private look: number;

  constructor(seed: number) { this.seed = seed; this.look = 2 * Math.floor(((Math.abs(seed) * 0.618034) % 1) * 64); }

  hit(x: number, z: number, nx: number, nz: number, spread: number, amount: number, w: number, l: number) {
    if (amount <= 0) return;
    const hw = w / 2, hl = l / 2;
    const add = (i: number, k: number) => { if (k > 0.01) this.zones[i] = Math.min(1, Math.max(this.zones[i], amount * k) + Math.min(this.zones[i], amount * k) * 0.35); };
    const end = smooth(0.35, 0.75, Math.abs(nz)), side = smooth(0.35, 0.75, Math.abs(nx));
    const reach = (at: number, mid: number, half: number) => 1 - smooth(half * 0.45, half * 1.25, Math.abs(at - mid) - spread);
    if (end > 0) {
      const left = nz < 0 ? ZONE.fl : ZONE.rl;
      add(left, end * reach(x, -hw / 2, hw / 2));
      add(left + 1, end * reach(x, hw / 2, hw / 2));
    }
    if (side > 0) {
      const fore = nx < 0 ? ZONE.leftF : ZONE.rightF;
      add(fore, side * reach(z, -hl / 2, hl / 2));
      add(fore + 1, side * reach(z, hl / 2, hl / 2));
      const corner = smooth(0.45, 0.8, Math.abs(z) / hl) * 0.8 * side;
      add((z < 0 ? ZONE.fl : ZONE.rl) + (nx < 0 ? 0 : 1), corner);
    }
  }

  follow(health: number, worn = false) {
    const h = Math.min(100, Math.max(0, health));
    if (h === this.health) return;
    if (h >= 99.5) { this.zones.fill(0); this.bare = 0; this.changed?.(0); }
    else if (h > this.health) { if (this.holds?.()) { this.health = h; return; } const k = (100 - h) / (100 - this.health); for (let i = 0; i < ZONES; i++) this.zones[i] *= k; this.changed?.(k); }
    else if (worn) {
      const a = clamp01((this.health - h) / 70) * 0.85, s = this.seed;
      const r = (i: number) => { const q = Math.sin(s * 12.9898 + i * 78.233) * 43758.5453; return q - Math.floor(q); };
      const wear = (i: number, k: number) => { this.zones[i] = Math.min(1, this.zones[i] + a * k); };
      wear(r(0) < 0.5 ? ZONE.fl : ZONE.fr, 1); wear(r(0) < 0.5 ? ZONE.fr : ZONE.fl, 0.5 + r(1) * 0.4);
      wear(r(2) < 0.5 ? ZONE.leftR : ZONE.rightR, 0.7);
      if (h < 40) { wear(r(3) < 0.5 ? ZONE.rl : ZONE.rr, 0.8); wear(r(3) < 0.5 ? ZONE.rr : ZONE.rl, 0.6); }
      this.changed?.(1);
    }
    this.health = h;
  }

  owed(health: number) { return this.health - health; }

  write(out: Float32Array, at: number) { out.set(this.zones, at); out[at] += 2 * this.gone; out[at + 2] += this.look; out[at + 1] += 2 * (this.bare % 256); out[at + 3] += 2 * Math.floor(this.bare / 256); }

  any() { if (this.gone) return true; for (let i = 0; i < ZONES; i++) if (this.zones[i] > 0) return true; return false; }

  at(front: boolean, side: number) { return this.zones[(front ? ZONE.fl : ZONE.rl) + (side < 0 ? 0 : 1)]; }
  works(front: boolean, side: number) { const l = lampsOf(this); return l ? l.light[cornerOf(front, side)] > 0 : this.at(front, side) < LAMP_OUT; }
  share(front: boolean) { const l = lampsOf(this); if (l) return l.share(front); return (Number(this.works(front, -1)) + Number(this.works(front, 1))) / 2; }
}

interface Touch { x: number; z: number; nx: number; nz: number; spread: number }

const p = new Vector3(), q = new Quaternion(), inv = new Quaternion(), d = new Vector3();

function touchOf(physics: Physics, body: RAPIER.RigidBody, other?: RAPIER.RigidBody | null, reach = 0.4): Touch | null {
  let sx = 0, sz = 0, snx = 0, snz = 0, best = -Infinity, pts: number[] = [];
  for (let i = 0; i < body.numColliders(); i++) {
    const c = body.collider(i);
    physics.world.contactPairsWith(c, (o) => {
      const ob = o.parent();
      if (other ? ob?.handle !== other.handle : (physics.tagOf(o)?.kind ?? 'ground') === 'ground') return;
      physics.world.contactPair(c, o, (m, flipped) => {
        const n = m.normal();
        if (Math.abs(n.y) > 0.6) return;
        const live: number[] = [];
        let push = 0, gap = Infinity;
        const src = flipped ? o : c;
        q.copy(src.rotation());
        const t = src.translation();
        for (let k = 0; k < m.numContacts(); k++) {
          if (m.contactDist(k) > reach) continue;
          const at = m.localContactPoint1(k);
          if (!at) continue;
          p.set(at.x, at.y, at.z).applyQuaternion(q);
          live.push(p.x + t.x, p.z + t.z); push += m.contactImpulse(k); gap = Math.min(gap, m.contactDist(k));
        }
        push -= gap;
        if (!live.length || push <= best) return;
        const s = (flipped ? 1 : -1) / (Math.hypot(n.x, n.z) || 1);
        best = push; pts = live; snx = n.x * s; snz = n.z * s;
        sx = sz = 0;
        for (let k = 0; k < pts.length; k += 2) { sx += pts[k]; sz += pts[k + 1]; }
        sx /= pts.length / 2; sz /= pts.length / 2;
      });
    });
  }
  if (!pts.length) return null;
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < pts.length; k += 2) { const a = (pts[k] - sx) * snz - (pts[k + 1] - sz) * snx; lo = Math.min(lo, a); hi = Math.max(hi, a); }
  return { x: sx, z: sz, nx: snx, nz: snz, spread: (hi - lo) / 2 };
}

interface Body { body?: RAPIER.RigidBody | null; position: Vector3; yaw: number; spec: { w: number; l: number } }

type Placed = (x: number, z: number, nx: number, nz: number, spread: number) => void;
export function dent(dents: Dents, physics: Physics | undefined, v: Body, other: Body | undefined, x: number, z: number, amount: number, placed?: Placed, wide?: number) {
  if (placeBent(dents, physics, v, other, x, z, amount, placed, wide)) return;
  if (placed && placeBlow(dents, physics, v, other, x, z, amount, placed, wide)) return;
  const { w, l } = v.spec, b = v.body;
  const o = b ? b.translation() : v.position;
  if (b) inv.copy(b.rotation()).invert(); else inv.setFromAxisAngle(d.set(0, 1, 0), -v.yaw);
  const touch = b && physics && (!other || other.body) ? touchOf(physics, b, other?.body) : null;
  p.set((touch?.x ?? x) - o.x, 0, (touch?.z ?? z) - o.z).applyQuaternion(inv);
  const lx = p.x, lz = p.z;
  let nx: number, nz: number;
  if (touch) { d.set(-touch.nx, 0, -touch.nz).applyQuaternion(inv); nx = d.x; nz = d.z; } else {
    const ends = Math.abs(lz) / (l / 2) >= Math.abs(lx) / (w / 2);
    nx = ends ? 0 : Math.sign(lx); nz = ends ? Math.sign(lz) : 0;
  }
  const spread = wide ?? (touch?.spread ?? 0.3) + 0.15;
  dents.hit(lx, lz, nx, nz, spread, amount, w, l);
  if (amount > 0) placed?.(lx, lz, nx, nz, spread);
}

interface Struck extends Body { id: number; health: number; spec: { w: number; h: number; l: number; tough: number; two?: boolean }; depth?: number }
type Crash = { vehicle: object; other?: object; force: number; x: number; y?: number; z: number };
export interface Watch {
  spare?(v: Struck, d: Dents, by: Struck | undefined, force: number, x: number, y: number, z: number): boolean;
  hit(v: Struck, d: Dents, by: Struck | undefined, e: { force: number; x: number; y: number; z: number }, amount: number, cost: number, x: number, z: number, nx: number, nz: number, spread: number): void;
  worn(v: Struck, d: Dents, k: number): void;
  holds?(d: Dents): boolean;
}

export class DentBook {
  private book = new WeakMap<object, Dents>();
  private physics?: Physics;
  watch: Watch | null = null;
  constructor(events: { on(name: 'vehicle:crash', fn: (e: Crash) => void): unknown } | undefined, physics?: Physics) {
    this.physics = physics;
    const bus = events as { on(name: string, fn: (e: { vehicle: Struck; pane: PaneName }) => void): unknown } | undefined;
    bus?.on('vehicle:repaired', (e) => mendPanes(e.vehicle));
    bus?.on('vehicle:glass-shatter', (e) => { if (e.vehicle) breakPane(e.vehicle, e.pane); });
    events?.on('vehicle:crash', ({ vehicle, other, force, x, y, z }) => {
      const a = vehicle as Struck, b = other as Struck | undefined;
      this.strike(a, b, force, x, z, y);
      if (b) this.strike(b, a, force, x, z, y);
    });
  }

  private of(v: Struck) {
    let d = this.book.get(v);
    if (!d) { this.book.set(v, (d = new Dents(v.id))); const made = d; if (this.watch) { d.changed = (k) => this.watch?.worn(v, made, k); d.holds = () => !!this.watch?.holds?.(made); } }
    return d;
  }
  entry(v: Struck) { return this.of(v); }
  peek(v: object) { return this.book.get(v); }
  marked(v: object) { const d = this.book.get(v); return d?.wreck ? d : null; }

  private strike(v: Struck, by: Struck | undefined, force: number, x: number, z: number, y = NaN) {
    if (v.spec.two) return;
    const d = this.of(v), cost = wornCost(v) ?? 0, worn = wornDent(v);
    d.charged = worn === null ? null : Math.min(1, cost / MOST);
    if (this.watch?.spare?.(v, d, by, force, x, y, z)) return;
    if (v.health >= 99.5) return;
    const amount = worn === null ? severity(force, v.spec.tough, !!by) : worn && Math.sqrt(clamp01((cost - 0.5) / 46)), W = this.watch;
    const paid = worn === null ? Math.max(0, d.owed(v.health)) : cost;
    if (W && !by && grounding.takes?.(v, d, amount, paid)) return;
    dent(d, this.physics, v, by, x, z, amount, W ? (...at) => { d.follow(v.health); W.hit(v, d, by, { force, x, y, z }, amount, paid, ...at); } : undefined);
    d.follow(v.health);
  }

  get(v: Struck): Dents | null {
    const gone = brokenPanes(v);
    let d = this.book.get(v);
    if (!d) { if ((v.health >= 99.5 && !gone) || v.spec.two) return null; d = this.of(v); }
    d.gone = gone;
    d.follow(v.health, !v.depth);
    return d.any() ? d : null;
  }
}
