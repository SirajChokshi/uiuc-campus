import type { V3 } from '../../../../core/physics.ts';
import { doused } from '../../../traffic/nchase/scene.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { damageReport } from '../../../vehicles/wreck/api.ts';
import type { Fire, FirePose, FireService, FireSpec, VehicleBurn } from '../api.ts';
import { bikeBias, frontHurt } from './damage.ts';
import { bikeFrame, bikeFuel, bikeKind, type BikeKind } from './kind.ts';
import { bikePatches, type BikePatch } from './layout.ts';
import { BikePose } from './pose.ts';

const LEASE = 0.5;
const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const fin = (x: number, d: number) => (Number.isFinite(x) ? x : d);
const FULL: Record<BikeKind, number> = { pedal: 3.5, ebike: 2.5, scooter: 2, moped: 2.5 };

class Burning {
  readonly v: Vehicle;
  readonly frame = new BikePose();
  readonly vel = { x: 0, y: 0, z: 0 };
  readonly spec: FireSpec;
  fire!: Fire;
  kind: BikeKind;
  patches: BikePatch[] = [];
  key = '';
  spread = 0;
  licked = 0;
  popped = 1;
  floor = -Infinity;

  constructor(v: Vehicle) {
    this.v = v;
    this.kind = bikeFrame(v).kind;
    this.spec = { fuel: bikeFuel(this.kind), owner: v, pose: (p) => this.pose(p), velocity: this.vel, lease: LEASE, seed: Math.abs(v.id * 0.618034) % 1, light: 0.8 };
    this.fit();
  }

  fit() {
    const r = damageReport(this.v), f = bikeFrame(this.v), front = frontHurt(r), bias = bikeBias(r);
    const key = `${f.kind}${front}${bias < 0}${f.fz}${f.sy}`;
    if (key === this.key) return;
    this.key = key; this.kind = f.kind;
    this.patches = bikePatches(f, front, bias);
    this.fire?.reshape(this.patches);
  }

  private pose(p: FirePose) {
    const v = this.v as Vehicle & { alive?: boolean; sheltered?: boolean };
    if (v.alive === false || v.sheltered || v.object.visible === false) return false;
    this.frame.read(v);
    this.frame.lay(this.patches, this.floor);
    this.frame.fill(p, v.yaw);
    return true;
  }

  vent(lit: boolean, wrecked: boolean, t: number) {
    for (let i = 0; i < this.patches.length; i++) {
      const p = this.patches[i];
      p.catches = wrecked || p.lights < 0.2 ? p.lights : 1.5;
      p.smoke = lit ? (p.catches <= this.spread ? p.plume : 0) : p.vent;
      p.height = p.shape === 'jet' ? p.tall * (1 + 0.3 * Math.sin(t * 3 + i * 2.1)) : p.tall;
    }
    let sum = 0;
    for (const p of this.patches) sum += p.smoke!;
    const want = lit ? 0.8 + 0.8 * this.spread : 0.8, n = sum > want ? want / sum : 1;
    for (const p of this.patches) p.smoke = p.smoke! * n;
  }
}

interface Ledger { ours: Map<Vehicle, Burning>; spent: WeakSet<Vehicle> }
const ledgers = new WeakMap<FireService, Ledger>();
const ledger = (s: FireService) => { let l = ledgers.get(s); if (!l) ledgers.set(s, (l = { ours: new Map(), spent: new WeakSet() })); return l; };

export function bikeTaken(s: FireService, v: Vehicle) {
  const L = ledger(s), o = s.of(v);
  if (o && o !== L.ours.get(v)?.fire) { if (v.health <= 0) L.spent.add(v); return true; }
  if (!L.spent.has(v)) return false;
  if (v.health <= 0) return true;
  L.spent.delete(v);
  return false;
}

export function burnBike(s: FireService, v: Vehicle, b: VehicleBurn, dt = 0, t = 0): Fire | null {
  const L = ledger(s), wrecked = v.health <= 0, damage = clamp01(fin(b.damage, 0)), age = Math.max(0, fin(b.age, 0));
  const heat = clamp01(fin(b.heat, 0)) * (0.6 + 0.4 * damage);
  let e = L.ours.get(v);
  if (bikeTaken(s, v)) { if (e) endBike(s, v, true); return null; }
  if (e && bikeFuel(bikeKind(v)) !== e.spec.fuel) { endBike(s, v, true); e = undefined; }
  if (!e || !e.fire.burning) {
    e = new Burning(v);
    e.spread = wrecked ? 0.2 + 0.8 * (1 - (1 - clamp01(age / FULL[e.kind])) ** 2) : 0.1;
    e.vent(heat > 0.05, wrecked, t);
    Object.assign(e.spec, { patches: e.patches, heat, spread: e.spread, age });
    e.fire = s.burn(e.spec);
    if (e.fire.spec !== e.spec) return null;
    L.ours.set(v, e);
  } else e.fit();
  if (heat > 0.01) e.licked += dt;
  const spread = wrecked ? 0.2 + 0.8 * (1 - (1 - clamp01(age / FULL[e.kind])) ** 2) : heat > 0.01 ? 0.1 + 0.15 * clamp01(e.licked / 2) : 0.1;
  const was = e.spread;
  e.spread = wrecked ? Math.max(was, spread) : spread;
  e.vent(heat > 0.05 || (wrecked && e.spread > 0.35), wrecked, t);
  const f = e.fire, share = Math.max(0, fin(b.share, 1));
  f.heat = heat; f.spread = e.spread;
  f.smoke = Math.min(1.5, Math.max(0, fin(b.smoke, 0)) * share);
  f.steam = clamp01(fin(b.steam, 0) * share);
  f.soot = clamp01(fin(b.soot, 0.8));
  f.clear = clamp01(fin(b.clear, 0));
  f.douse = wrecked && doused(v) && age < 70 ? 1 : 0;
  e.vel.x = fin(b.vx, 0); e.vel.z = fin(b.vz, 0);
  e.floor = fin(b.floor, -Infinity);
  e.spec.floor = Number.isFinite(b.floor) ? b.floor : undefined;
  if (heat > 0.3) {
    if (e.kind === 'moped' && was < 0.5 && e.spread >= 0.5) f.flare(0.8);
    if ((e.kind === 'ebike' || e.kind === 'scooter') && (e.popped -= dt) <= 0) { e.popped = 0.7 + ((t * 5.3) % 1.5); f.flare(0.4); }
  }
  f.keep();
  return f;
}

export function endBike(s: FireService, v: Vehicle, now = false) {
  const L = ledger(s), e = L.ours.get(v);
  if (!e) return;
  e.fire.stop(now);
  L.ours.delete(v);
}

export function bikeFire(s: FireService, v: Vehicle) {
  const e = ledger(s).ours.get(v);
  return e?.fire.burning ? e.fire : null;
}

export function forgetBike(s: FireService, v: Vehicle) {
  endBike(s, v);
  ledger(s).spent.delete(v);
}

const spare = new BikePose();
export function bikeVentAt(s: FireService | null, v: Vehicle, k: number, out: V3) {
  const e = s ? ledger(s).ours.get(v) : undefined;
  let list = e?.patches;
  const F = e?.frame ?? spare;
  if (!list) list = bikePatches(bikeFrame(v), frontHurt(damageReport(v)), 0);
  F.read(v);
  F.lay(list, e?.floor ?? -Infinity);
  let n = 0;
  for (const p of list) if (p.vent > 0) n++;
  let i = Math.floor(clamp01(k) * n * 0.999);
  for (const p of list) if (p.vent > 0 && i-- <= 0) return F.world(p.at.x, p.at.y, p.at.z, out);
  return F.world(0, 0.5, 0, out);
}

export function sweepBikes(s: FireService) {
  const L = ledger(s);
  for (const [v, e] of L.ours) {
    if (!e.fire.burning) L.ours.delete(v);
    else if (bikeTaken(s, v)) endBike(s, v, true);
  }
}
export function clearBikes(s: FireService) { ledger(s).ours.clear(); }
