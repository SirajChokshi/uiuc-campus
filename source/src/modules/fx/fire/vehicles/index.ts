import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import { doused } from '../../../traffic/nchase/scene.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { damageReport } from '../../../vehicles/wreck/api.ts';
import { fireOf, type Fire, type FirePose, type FireService, type FireSpec, type VehicleBurn } from '../api.ts';
import type { FireLayer, FireWorld } from '../layer.ts';
import { crushKey } from './crumple.ts';
import { bend } from './end.ts';
import { hullOf, hullReady, rehearseHull, type Hull } from './hull.ts';
import { clamp, fin, type BodyPatch } from './kit.ts';
import { burns, fuelOf, fullIn, kindOf, carLike, layout, type BodyKind } from './layout.ts';
import { ledger, vehicleTaken } from './owned.ts';
import { BodyFrame } from './pose.ts';
import { heatOf, lightUp, spreadOf } from './spread.ts';

export { burns, vehicleTaken };

const LEASE = 0.5;
const REFIT = 12;

interface VehicleExtras {
  leanX: number; leanZ: number;
  side: number;
  pipe: number;
  priority: number;
  time: number;
}

const same = (a: BodyPatch, b: BodyPatch) => a.part === b.part && a.shape === b.shape && a.licksOnly === b.licksOnly && Math.abs(a.width - b.width) < 0.1 && Math.abs(a.length - b.length) < 0.1;
const onTop = (p: BodyPatch) => (p.shape === 'area' || p.shape === 'seam') && p.part !== 'pool';

class Burning {
  readonly v: Vehicle;
  readonly frame = new BodyFrame();
  readonly vel = { x: 0, y: 0, z: 0 };
  readonly lean = { x: 0, y: 0, z: 0 };
  readonly extra: VehicleExtras = { leanX: 0, leanZ: 0, side: 0, pipe: 0, priority: 0, time: NaN };
  readonly spec: FireSpec;
  fire!: Fire;
  kind: BodyKind;
  hull: Hull;
  patches: BodyPatch[] = [];
  key = '';
  bias = 0;
  refit = REFIT;
  spread = 0;
  flared = 0;
  licked = 0;
  clock = NaN;
  licking = false;
  lit = false;
  floor = -Infinity;
  dt = 0;
  readonly last = { x: NaN, y: 0, z: 0, yaw: 0 };
  behind = false;
  readonly told = { x: 0, z: 0 };

  constructor(v: Vehicle) {
    this.v = v;
    this.kind = kindOf(v);
    this.hull = hullOf(v);
    this.spec = { fuel: fuelOf(v), owner: v, pose: (p) => this.pose(p), velocity: this.vel, lean: this.lean, lease: LEASE, seed: Math.abs(v.id * 0.618034) % 1 };
  }

  private pose(p: FirePose) {
    const v = this.v as Vehicle & { alive?: boolean; sheltered?: boolean };
    if (v.alive === false || v.sheltered || v.object.visible === false) return false;
    this.frame.read(v);
    this.follow();
    this.carry(p);
    return true;
  }

  private carry(p: FirePose) {
    const F = this.frame, v = this.v, L = this.last, dt = this.dt;
    let turn = 0;
    if (dt > 0 && Number.isFinite(L.x)) {
      const dx = v.position.x - L.x, dy = v.position.y - L.y, dz = v.position.z - L.z;
      if (Math.hypot(dx, dz) < 4) {
        if (Math.hypot(this.told.x, this.told.z) < 0.01) { this.vel.x = dx / dt; this.vel.z = dz / dt; }
        this.vel.y = dy / dt;
        if (this.behind) turn = Math.atan2(Math.sin(v.yaw - L.yaw), Math.cos(v.yaw - L.yaw));
      }
    }
    L.x = v.position.x; L.y = v.position.y; L.z = v.position.z; L.yaw = v.yaw;
    if (this.behind) F.ahead(this.vel.x * dt, this.vel.y * dt, this.vel.z * dt, turn);
    F.fill(p, v.yaw + turn);
  }

  follow() {
    const F = this.frame, a = F.axes, over = a[4] < -0.3, joint = this.v.trailer?.joint.z;
    const m = F.rear.elements;
    for (const p of this.patches) {
      const r = p.rest, top = onTop(p);
      let x = r.x, y = r.y, z = r.z;
      if (top) {
        if (over) y = p.below;
        p.slope = over ? 0 : p.rise;
      }
      let yaw = p.turn, ox = p.aim ? p.aim.x : 0, oy = p.aim ? p.aim.y : 0, oz = p.aim ? p.aim.z : 0;
      if (over && oy > 0 && p.aim) oy = -oy;
      if (joint !== undefined && z > joint) {
        const tx = m[0] * x + m[4] * y + m[8] * z + m[12], ty = m[1] * x + m[5] * y + m[9] * z + m[13];
        z = m[2] * x + m[6] * y + m[10] * z + m[14]; x = tx; y = ty;
        const tox = m[0] * ox + m[4] * oy + m[8] * oz, toy = m[1] * ox + m[5] * oy + m[9] * oz;
        oz = m[2] * ox + m[6] * oy + m[10] * oz; ox = tox; oy = toy;
        yaw += F.bend;
      }
      if (p.part === 'pool' && Number.isFinite(this.floor)) {
        const up = this.floor + 0.03 - (F.y + a[1] * x + a[4] * y + a[7] * z);
        x += a[1] * up; y += a[4] * up; z += a[7] * up;
      }
      if (p.out) { p.out.x = ox; p.out.y = oy; p.out.z = oz; }
      p.yaw = yaw;
      const h = F.y + a[1] * x + a[4] * y + a[7] * z - this.floor;
      if (h < 0.05) { const up = 0.05 - h; x += a[1] * up; y += a[4] * up; z += a[7] * up; }
      p.at.x = x; p.at.y = y; p.at.z = z;
    }
  }

  fit(bias: number, force = false) {
    const rep = damageReport(this.v), H = hullOf(this.v), key = crushKey(rep), f = fits.get(this.v);
    if (!force && key === this.key && H === this.hull && Math.abs(bias - this.bias) < 0.3) return;
    if (force && f?.early && f.H === H) {
      fits.delete(this.v);
      this.key = f.key; this.hull = H; this.bias = f.bias; this.kind = kindOf(this.v); this.patches = f.list;
      if (f.key !== key || Math.abs(bias - f.bias) >= 0.3) this.refit = 3;
      return;
    }
    this.key = key; this.hull = H; this.bias = bias; this.kind = kindOf(this.v);
    const next = fitted(this.v, H, rep, key, bias);
    if (next.length === this.patches.length && next.every((p, i) => same(p, this.patches[i]))) {
      next.forEach((p, i) => {
        const o = this.patches[i];
        Object.assign(o, { at: p.at, rest: p.rest, below: p.below, rise: p.rise, turn: p.turn, aim: p.aim, out: p.out, tall: p.tall, lights: p.lights, most: p.most, above: p.above, low: p.low, back: p.back, lick: p.lick, vent: p.vent, plume: p.plume, side: p.side });
      });
      return;
    }
    this.patches = next;
    this.fire?.reshape(this.patches);
  }

  tick(lit: boolean) {
    const now = Number.isFinite(this.extra.time) ? this.extra.time : performance.now() / 1000;
    const dt = Number.isFinite(this.clock) ? clamp(now - this.clock, 0, 0.1) : 0;
    this.clock = now;
    if (lit) this.licked += dt; else this.licked = Math.max(0, this.licked - dt);
    return now;
  }

  vent(lit: boolean, spread: number) {
    const side = this.extra.side;
    for (const p of this.patches) {
      if (p.part === 'pipe') { p.smoke = lit ? 0 : this.extra.pipe; continue; }
      if (lit) {
        const c = p.catches ?? 0, w = this.licking ? Math.max(p.plume, p.vent) : p.plume;
        p.smoke = spread > c || (c <= 0 && spread > 0) ? w : 0;
      } else p.smoke = p.licksOnly ? 0 : p.vent * (side && p.side === -side ? 0.5 : 1);
    }
  }
}

export function burnVehicle(fire: FireService, v: Vehicle, b: VehicleBurn): Fire | null {
  const L = ledger<Burning>(fire).ours;
  let e = L.get(v);
  if (vehicleTaken(fire, v)) {
    if (e) { e.fire.stop(); L.delete(v); }
    return null;
  }
  if (!burns(v)) { endVehicle(fire, v); return null; }
  const bias = clamp(fin(b.bias, 0), -1, 1), damage = clamp(fin(b.damage, 0)), age = Math.max(0, fin(b.age, 0));
  const heat = heatOf(damage, fin(b.heat, 0)), wrecked = v.health <= 0, licking = !wrecked && heat > 0.01;
  const fresh = !e || !e.fire.burning;
  if (!e || fresh) { e = new Burning(v); e.fit(bias, true); }
  else if (--e.refit <= 0) { e.refit = REFIT; e.fit(bias); }
  const now = e.tick(licking);
  e.licking = licking;
  const spread = spreadOf(damage, heat, age, fullIn(e.kind), wrecked, e.licked, carLike(e.kind) ? 'car' : e.kind === 'bus' ? 'bus' : 'truck');
  e.spread = wrecked ? Math.max(e.spread, spread) : spread;
  lightUp(e.patches, licking, now, e.spec.seed ?? 0, e.spread);
  const lit = heat > 0.05 || (wrecked && e.spread > 0.35);
  e.vent(lit, e.spread);
  if (fresh) {
    e.flared = e.spread > 0.8 ? 2 : e.spread > 0.4 ? 1 : 0;
    Object.assign(e.spec, { patches: e.patches, heat, spread: e.spread, age, smoke: clamp(fin(b.smoke, 0) * clamp(fin(b.share, 1), 0, 1.5), 0, 1.5), height: e.kind === 'bus' || e.kind === 'truck' ? Math.max(1.12, 0.95 + 0.03 * Math.min(v.size.z, 14)) : 1 });
    e.fire = fire.burn(e.spec);
    if (e.fire.spec !== e.spec) return null;
    L.set(v, e);
  }
  const f = e.fire, share = clamp(fin(b.share, 1), 0, 1.5);
  f.heat = heat;
  f.spread = e.spread;
  f.smoke = clamp(fin(b.smoke, 0) * share, 0, 1.5);
  e.spec.linger = 1 - 0.35 * clamp(fin(b.clear, 0));
  f.steam = clamp(fin(b.steam, 0) * share);
  f.soot = clamp(fin(b.soot, 0.9));
  f.clear = clamp(fin(b.clear, 0));
  f.douse = wrecked && doused(v) && age < 70 ? 1 : 0;
  e.told.x = fin(b.vx, 0); e.told.z = fin(b.vz, 0);
  if (Math.hypot(e.told.x, e.told.z) >= 0.01) { e.vel.x = e.told.x; e.vel.z = e.told.z; }
  else if (Math.abs(v.speed ?? 0) < 0.01) { e.vel.x = e.vel.z = 0; }
  else if (fresh) { e.vel.x = -Math.sin(v.yaw) * v.speed; e.vel.z = -Math.cos(v.yaw) * v.speed; }
  e.lean.x = e.extra.leanX; e.lean.z = e.extra.leanZ;
  e.floor = fin(b.floor, -Infinity);
  e.spec.floor = Number.isFinite(b.floor) ? b.floor : undefined;
  e.spec.priority = Math.min(1, e.extra.priority);
  if (wrecked && heat > 0.3) {
    const stage = e.spread > 0.8 ? 2 : e.spread > 0.4 ? 1 : 0;
    if (stage > e.flared) { e.flared = stage; f.flare(carLike(e.kind) ? 0.2 : 0.5); }
  } else if (!wrecked) e.flared = 0;
  if (wrecked && heat > 0.05 && !e.lit) { e.lit = true; f.snap?.(); f.flare(0.4); }
  f.keep();
  return f;
}

export function endVehicle(fire: FireService, v: Vehicle, now = false) {
  const L = ledger<Burning>(fire).ours, e = L.get(v);
  if (!e) return;
  e.fire.stop(now);
  L.delete(v);
}

export function vehicleExtras(fire: FireService, v: Vehicle) { return ledger<Burning>(fire).ours.get(v)?.extra ?? null; }

export function vehicleFire(fire: FireService, v: Vehicle) {
  const e = ledger<Burning>(fire).ours.get(v);
  return e?.fire.burning ? e.fire : null;
}

export function vehicleVent(fire: FireService, v: Vehicle, k: number, out: V3, dir?: V3) {
  if (!burns(v) || vehicleTaken(fire, v)) return null;
  const e = ledger<Burning>(fire).ours.get(v), list = e?.patches ?? ahead(v);
  let n = 0;
  for (const p of list) if (p.vent > 0) n++;
  let i = Math.floor(clamp(k, 0, 0.999) * n);
  for (const p of list) {
    if (p.vent <= 0 || i-- > 0) continue;
    const F = e?.frame ?? spare;
    F.read(v);
    if (e) e.follow();
    const at = e ? p.at : bend(v, p.at.x, p.at.z, { x: 0, y: p.at.y, z: 0 });
    F.world(at.x, at.y, at.z, out);
    if (dir) {
      const a = F.axes, o = p.out ?? UP;
      dir.x = a[0] * o.x + a[3] * o.y + a[6] * o.z; dir.y = a[1] * o.x + a[4] * o.y + a[7] * o.z; dir.z = a[2] * o.x + a[5] * o.y + a[8] * o.z;
    }
    return out;
  }
  return null;
}
const spare = new BodyFrame(), UP: V3 = { x: 0, y: 1, z: 0 };

const fits = new WeakMap<Vehicle, { H: Hull; key: string; bias: number; list: BodyPatch[]; early?: boolean }>();
function fitted(v: Vehicle, H: Hull, rep: ReturnType<typeof damageReport>, key: string, bias: number) {
  const f = fits.get(v);
  if (f && f.H === H && f.key === key && Math.abs(f.bias - bias) < 0.3) { fits.delete(v); return f.list; }
  return layout(v, H, rep, bias);
}
function ahead(v: Vehicle, early = false) {
  const rep = damageReport(v), H = hullOf(v), key = crushKey(rep), f = fits.get(v);
  if (f && f.H === H && (f.key === key || f.early)) return f.list;
  const list = layout(v, H, rep, 0);
  fits.set(v, { H, key, bias: 0, list, early });
  return list;
}

const readers: ((v: Vehicle) => void)[] = [];
export const readAheadWith = (f: (v: Vehicle) => void) => { readers.push(f); };

export function fitAhead(v: Vehicle) {
  if (!burns(v)) return hullOf(v);
  for (const f of readers) f(v);
  return ahead(v, true);
}

function rehearse() {
  rehearseHull();
  const v = { id: 1, kind: 'sedan', object: { userData: { electric: false }, children: [] }, position: { x: 0, y: 0, z: 0 }, yaw: 0, health: 0, size: { x: 1.9, y: 1.5, z: 4.6 }, seat: { x: -0.4, y: 0.5, z: 0 } } as unknown as Vehicle;
  const rep = { zones: [0.5, 0.4, 0, 0, 0.2, 0, 0, 0], lamps: [], wheels: [], tyres: [], glass: [1, 0, 0, 0, 0, 0], parts: {}, engine: 1, blows: [{ x: 0, y: 0.6, z: -2.3, nx: 0, nz: -1, spread: 0.6, amount: 0.6 }] } as unknown as NonNullable<ReturnType<typeof damageReport>>;
  for (let i = 0; i < 8; i++) {
    v.object.userData.electric = i === 3;
    const e = new Burning(v), list = layout(v, e.hull, rep, 0);
    e.patches = list;
    crushKey(rep);
    e.frame.read(v);
    e.follow();
    lightUp(list, i === 0, 1, 0.5, 0.5);
    e.vent(i > 0, 0.5);
  }
  rehearseBurn(v);
}

const drills: ((f: FireService, v: Vehicle) => void)[] = [];
export const rehearseWith = (f: (f: FireService, v: Vehicle) => void) => { drills.push(f); };

function rehearseBurn(v: Vehicle) {
  let made: Fire | null = null;
  const fire = {
    burn(spec: FireSpec) {
      made = { id: 1, spec, burning: true, heat: 0, spread: 0, smoke: 0, steam: 0, douse: 0, soot: 0, clear: 0, snap() {}, keep() {}, reshape() {}, flare() {}, stop() {} } as unknown as Fire;
      return made;
    },
    of: () => made, burst() {}, smoke() {},
  } as unknown as FireService;
  const b = { damage: 1, heat: 1, smoke: 1, steam: 0, soot: 0.9, age: 0, clear: 0, share: 1, bias: 0, vx: 0, vz: 0, floor: 0 };
  try {
    vehicleVent(fire, v, 0.5, { x: 0, y: 0, z: 0 });
    for (const f of drills) f(fire, v);
    for (let i = 0; i < 15; i++) { b.age = i * 0.5; burnVehicle(fire, v, b); }
    endVehicle(fire, v, true);
  } catch (err) {
    console.warn('[fire] vehicle rehearsal failed', err);
  }
  ledger(fire).ours.clear();
  fits.delete(v);
}

export const vehicleFires = (ctx: Ctx) => fireOf(ctx) ?? ctx.services?.fx?.fire ?? null;

function readAhead(w: FireWorld) {
  const list = w.ctx.services?.vehicles?.near?.(w.cam.x, w.cam.z, 40);
  if (!list) return;
  for (const v of list) {
    if (!(v.health < 100) || !burns(v) || (v as Vehicle & { waiting?: unknown }).waiting || hullReady(v)) continue;
    hullOf(v);
    return;
  }
}

export const order = -10;
export function createLayer(w: FireWorld): FireLayer {
  const service = () => vehicleFires(w.ctx);
  let rehearsed = false, wait = 0;
  return {
    prepare() { if (!rehearsed) { rehearsed = true; rehearse(); } },
    step(dt) {
      const s = service();
      if (!s) return;
      if (!rehearsed) { rehearsed = true; rehearse(); }
      else if (--wait <= 0) { wait = 5; readAhead(w); }
      const L = ledger<Burning>(s).ours;
      if (!L.size) return;
      for (const [v, e] of L) {
        e.dt = dt;
        if (!e.fire.burning) L.delete(v);
        else if (vehicleTaken(s, v)) { e.fire.stop(); L.delete(v); }
      }
    },
    sync() {
      const s = service();
      if (!s) return;
      for (const [v, e] of ledger<Burning>(s).ours) e.behind = Number.isFinite(e.last.x) && Math.hypot(v.position.x - e.last.x, v.position.z - e.last.z) > 1e-4;
    },
    sweep() {},
    clear() { const s = service(); if (s) ledger(s).ours.clear(); },
  };
}
