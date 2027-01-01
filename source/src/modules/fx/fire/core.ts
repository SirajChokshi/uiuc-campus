import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Fire, FireBurst, FirePatch, FirePose, FireService, FireSpec, FireStats, SmokeBurst } from './api.ts';
import { FUELS } from './fuels.ts';
import type { FireLayer, FireLayerModule, FireWorld, LiveFire, LivePatch } from './layer.ts';
import { fireNoise, seeded } from './noise.ts';

type N = any;

const QUALITY: Record<Quality, { density: number; range: number }> = {
  low: { density: 0.4, range: 60 }, medium: { density: 0.7, range: 90 }, high: { density: 1, range: 120 }, ultra: { density: 1.4, range: 160 },
};
const ONE: FirePatch[] = [{ at: { x: 0, y: 0, z: 0 }, width: 1, length: 1 }];
const LIGHTS = 4;
const MOST = 12;
const LINGER = 12;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const fin = (v: number | undefined, d: number) => (v !== undefined && Number.isFinite(v) ? v : d);

export function flickerAt(t: number, seed: number, puff: number) {
  const s = seed * 6.283;
  return 1 + 0.11 * Math.sin(t * puff * 6.283 + s) + 0.08 * Math.sin(t * puff * 10.7 + s * 3.1) + 0.06 * Math.sin(t * 23.3 + s * 5.3)
    + 0.07 * Math.sin(t * 3.1 + s * 2) * Math.sin(t * 7.9 + s * 4.1) + 0.05 * Math.sin(t * 37.7 + s * 7);
}

export function flameHeight(p: FirePatch, k: number, heat: number) {
  if (heat <= 0) return 0;
  const shape = p.shape ?? 'area', w = Math.max(0.02, Math.min(p.width, p.length)), l = Math.max(p.width, p.length);
  const d = shape === 'seam' ? Math.min(l, 0.4 + w * 3) : shape === 'opening' ? l : Math.sqrt(w * Math.min(l, w * 2.5));
  return k * (p.height ?? 1) * Math.pow(d, 0.65) * (0.35 + 0.65 * heat) * Math.min(1, heat * 6);
}

class Burning implements Fire {
  id: number;
  spec: FireSpec;
  fuel: FireSpec['fuel'];
  look: LiveFire['look'];
  patches: LivePatch[] = [];
  x = 0; y = 0; z = 0; radius = 0.5;
  height = 0;
  heat: number; spread: number; smoke: number | undefined; steam: number; douse: number; soot: number | undefined; clear: number;
  surge = 0; flicker = 1; puff = 1.5;
  vx = 0; vy = 0; vz = 0;
  floor = 0; ceiling = 1e5;
  age = 0; dist = 0; lod = 0; seen = true;
  shown = true; ending = false; out = 0; prewarm = false; alive = true;
  seed: number;
  tint: LiveFire['tint'];
  pose: FirePose = { x: 0, y: 0, z: 0, yaw: 0 };
  view: LiveFire;
  left: number;
  lease: number;
  fresh = true;
  gone = 0;
  floorT = 0;
  readonly now = { heat: 0, spread: 0, smoke: 0, steam: 0, douse: 0, soot: 0 };

  constructor(id: number, spec: FireSpec) {
    this.id = id; this.spec = spec; this.fuel = spec.fuel; this.look = FUELS[spec.fuel] ?? FUELS.trash;
    this.heat = spec.heat ?? 1; this.spread = spec.spread ?? 1; this.smoke = spec.smoke; this.steam = spec.steam ?? 0;
    this.douse = spec.douse ?? 0; this.soot = spec.soot; this.clear = spec.clear ?? 0;
    this.seed = spec.seed ?? (id * 0.618034) % 1;
    this.tint = spec.tint ?? null;
    this.left = spec.duration ?? Infinity; this.lease = spec.lease ?? Infinity;
    this.age = spec.age ?? 0;
    this.prewarm = this.age > 0.5;
    this.reshape(spec.patches ?? ONE);
    this.view = viewOf(this);
    if (this.prewarm) {
      this.now.heat = clamp01(this.heat); this.now.spread = clamp01(this.spread); this.now.smoke = this.wantSmoke();
      this.now.steam = this.steam; this.now.douse = this.douse;
      for (const p of this.patches) p.caught = this.caughtOf(p);
    }
    this.now.soot = this.soot ?? this.look.soot;
  }

  private wantSmoke() { return Math.max(0, Math.min(1.5, this.smoke ?? this.look.smoke * Math.pow(clamp01(this.heat), 0.8))); }
  private caughtOf(p: LivePatch) { const c = p.spec.catches ?? 0;
    return this.now.spread <= 0 ? 0 : c <= 0 ? clamp01(this.now.spread * 5) : clamp01((this.now.spread - c) / Math.min(0.2, Math.max(0.05, 1 - c))); }

  get burning() { return this.alive && !this.ending; }
  snap() {
    const n = this.now;
    n.heat = this.ending ? 0 : clamp01(fin(this.heat, 0)); n.spread = clamp01(fin(this.spread, 1)); n.smoke = this.ending ? 0 : this.wantSmoke();
    n.steam = this.ending ? 0 : clamp01(fin(this.steam, 0)); n.douse = clamp01(fin(this.douse, 0)); n.soot = clamp01(this.soot ?? this.look.soot);
  }
  keep() { this.lease = this.spec.lease ?? Infinity; }
  reshape(patches: readonly FirePatch[]) {
    const old = this.patches;
    this.patches = patches.map((spec, i) => ({
      spec, shape: spec.shape ?? 'area', x: 0, y: 0, z: 0, rx: 1, ry: 0, rz: 0, bx: 0, by: 0, bz: 1, ox: 0, oy: 1, oz: 0,
      width: Math.max(0.02, spec.width), length: Math.max(0.02, spec.length), caught: old[i]?.caught ?? 0, heat: old[i]?.heat ?? 0,
      height: old[i]?.height ?? 0, smoke: old[i]?.smoke ?? 0, seed: (this.seed + i * 0.381966) % 1,
    }));
  }
  flare(power = 1) { this.surge = Math.min(1, this.surge + clamp01(power)); }
  stop(now = false) {
    this.ending = true;
    if (now) this.alive = false;
  }

  step(dt: number, w: FireWorld) {
    const s = this.spec, n = this.now, p = this.pose;
    if ((this.left -= dt) <= 0 || (this.lease -= dt) <= 0) this.ending = true;
    const px = p.x, py = p.y, pz = p.z;
    if (typeof s.pose === 'function') this.shown = s.pose(p);
    else { p.x = s.pose.x; p.y = s.pose.y; p.z = s.pose.z; p.yaw = s.pose.yaw; p.axes = s.pose.axes; this.shown = true; }
    if (!Number.isFinite(p.x + p.y + p.z)) { this.shown = false; this.lod = 0; return; }
    if (s.velocity) { this.vx = s.velocity.x; this.vy = s.velocity.y; this.vz = s.velocity.z; }
    else if (this.fresh || dt <= 0 || Math.hypot(p.x - px, p.z - pz) > 8) this.vx = this.vy = this.vz = 0;
    else { this.vx = ease(this.vx, (p.x - px) / dt, 12, dt); this.vy = ease(this.vy, (p.y - py) / dt, 12, dt); this.vz = ease(this.vz, (p.z - pz) / dt, 12, dt); }
    this.age += dt;
    if ((this.floorT -= dt) <= 0 || s.floor !== undefined) { this.floor = s.floor ?? w.floorAt(p.x, p.y + 0.3, p.z); this.floorT = 0.25; }
    this.ceiling = s.ceiling ?? 1e5;
    n.douse = ease(n.douse, clamp01(fin(this.douse, 0)), 6, dt);
    const heat = this.ending ? 0 : clamp01(fin(this.heat, 0));
    n.heat = ease(n.heat, heat, this.ending ? 2.5 : heat > n.heat ? 3 : 2, dt);
    n.spread = ease(n.spread, clamp01(fin(this.spread, 1)), 2, dt);
    n.smoke = ease(n.smoke, this.ending ? 0 : this.wantSmoke(), this.ending ? 0.9 : 2, dt);
    const steam = clamp01(fin(this.steam, 0) + n.douse * 0.8);
    n.steam = ease(n.steam, this.ending ? 0 : Math.min(1, steam), this.ending ? 1 : 4, dt);
    n.soot = ease(n.soot, clamp01(this.soot ?? this.look.soot), 2, dt);
    this.surge = ease(this.surge, 0, 2.5, dt);
    if (this.ending) { this.gone += dt; this.out = clamp01(this.gone / 1.5); }
    this.place();
    this.puff = (this.look.rate * 1.5) / Math.sqrt(Math.max(0.3, this.radius * 2));
    this.flicker = flickerAt(w.time, this.seed, this.puff);
    this.dist = Math.hypot(this.x - w.cam.x, this.y - w.cam.y, this.z - w.cam.z);
    this.lod = this.shown ? clamp01(1.25 - this.dist / w.range) : 0;
    this.fresh = false;
  }

  private place() {
    const p = this.pose, a = p.axes, c = Math.cos(p.yaw), s = Math.sin(p.yaw), n = this.now;
    const rx = a ? a[0] : c, ry = a ? a[1] : 0, rz = a ? a[2] : -s, ux = a ? a[3] : 0, uy = a ? a[4] : 1, uz = a ? a[5] : 0, bx = a ? a[6] : s, by = a ? a[7] : 0, bz = a ? a[8] : c;
    let sum = 0, x = 0, y = 0, z = 0, top = 0;
    const heat = Math.min(1, n.heat + this.surge * 0.3);
    for (const q of this.patches) {
      const f = q.spec, k = Math.cos(f.yaw ?? 0), m = Math.sin(f.yaw ?? 0);
      q.x = p.x + rx * f.at.x + ux * f.at.y + bx * f.at.z;
      q.y = p.y + ry * f.at.x + uy * f.at.y + by * f.at.z;
      q.z = p.z + rz * f.at.x + uz * f.at.y + bz * f.at.z;
      q.rx = rx * k - bx * m; q.ry = ry * k - by * m; q.rz = rz * k - bz * m;
      const slope = f.slope ?? 0, l = Math.hypot(1, slope);
      q.bx = (rx * m + bx * k + ux * slope) / l; q.by = (ry * m + by * k + uy * slope) / l; q.bz = (rz * m + bz * k + uz * slope) / l;
      if (f.out) {
        const o = f.out, d = Math.hypot(o.x, o.y, o.z) || 1;
        q.ox = (rx * o.x + ux * o.y + bx * o.z) / d; q.oy = (ry * o.x + uy * o.y + by * o.z) / d; q.oz = (rz * o.x + uz * o.y + bz * o.z) / d;
      } else if (q.shape === 'opening' || q.shape === 'jet') { q.ox = -q.bx; q.oy = -q.by; q.oz = -q.bz; }
      else { q.ox = 0; q.oy = 1; q.oz = 0; }
      q.caught = this.caughtOf(q);
      q.heat = heat * q.caught;
      q.height = Math.min(flameHeight(f, this.look.height * (this.spec.height ?? 1), q.heat) * (1 + this.surge * 0.5) * (1 - n.douse * 0.15), Math.max(0.1, this.ceiling - q.y));
      q.smoke = n.smoke * Math.max(q.caught, n.heat < 0.05 ? 1 : 0) * (f.smoke ?? 1);
      const w = q.heat + q.smoke * 0.3 + 0.01;
      sum += w; x += q.x * w; y += q.y * w; z += q.z * w;
      top = Math.max(top, q.height);
    }
    if (sum > 0) { this.x = x / sum; this.y = y / sum; this.z = z / sum; }
    else { this.x = p.x; this.y = p.y; this.z = p.z; }
    let r = 0.1;
    for (const q of this.patches) if (q.caught > 0 || n.heat < 0.05) r = Math.max(r, Math.hypot(q.x - this.x, q.z - this.z) + Math.max(q.width, q.length) * 0.5);
    this.radius = r; this.height = top;
  }
}

let viewProto: object | null = null;
function viewOf(b: Burning): LiveFire {
  if (!viewProto) {
    const proto = (viewProto = {});
    const keys = new Set([...Object.keys(b), ...Object.getOwnPropertyNames(Burning.prototype)]);
    for (const k of keys) {
      if (k === 'constructor') continue;
      const get = k in b.now ? function (this: N) { return this.of.now[k]; } : function (this: N) { return this.of[k]; };
      Object.defineProperty(proto, k, { get, set(this: N, v: unknown) { this.of[k] = v; }, enumerable: true });
    }
  }
  const v = Object.create(viewProto);
  Object.defineProperty(v, 'of', { value: b });
  return v;
}

export class FireCore implements FireService {
  readonly world: FireWorld;
  readonly layers: FireLayer[] = [];
  private list: Burning[] = [];
  private views: LiveFire[] = [];
  private owners = new Map<object, Burning>();
  private serial = 0;
  private most: number;
  private frustum = new THREE.Frustum();
  private proj = new THREE.Matrix4();
  private ball = new THREE.Sphere();

  constructor(ctx: Ctx, root: THREE.Object3D, floorAt: FireWorld['floorAt'], noise: THREE.Texture = fireNoise(), shade: N = null) {
    const quality = ctx.config.quality, q = QUALITY[quality] ?? QUALITY.high, T: N = TSL;
    this.most = Math.round(MOST * Math.max(0.6, q.density));
    this.world = {
      lamp: null, lamps: null, plumes: null,
      ctx, quality, density: q.density, range: q.range, time: 0, cam: { x: 0, y: 0, z: 0 }, sun: { x: 0.3, y: 0.9, z: 0.2 }, night: 0, rain: 0, indoors: false,
      wind: { x: 0, z: 0 }, fires: this.views, root, softDepth: quality !== 'low', noise, rand: seeded(11), floorAt,
      uniforms: {
        time: T.uniform(0), glow: T.uniform(1), shade: shade ?? T.float(1), night: T.uniform(0), sun: T.uniform(new THREE.Vector3(0.3, 0.9, 0.2)),
        lights: Array.from({ length: LIGHTS }, () => ({ at: T.uniform(new THREE.Vector4(0, 0, 0, 1)), color: T.uniform(new THREE.Vector4()) })),
      },
      stats: { fires: 0, flames: 0, smoke: 0, embers: 0, lights: 0, drawCalls: 0, spawnedFire: 0, spawnedSmoke: 0, warm: false },
    };
  }

  add(mods: FireLayerModule[]) {
    for (const m of [...mods].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      const l = m.createLayer(this.world);
      this.layers.push(l);
      for (const o of l.meshes ?? []) this.world.root.add(o);
    }
    for (const l of this.layers) l.join?.(this.layers);
  }

  async prepare() { await Promise.all(this.layers.map((l) => l.prepare?.(this.world))); }

  burn(spec: FireSpec): Fire {
    if (spec.owner) {
      const had = this.owners.get(spec.owner);
      if (had?.alive && !had.ending) {
        if ((spec.priority ?? 0) <= (had.spec.priority ?? 0)) return had;
        had.stop();
      }
    }
    const b = new Burning(++this.serial, spec);
    this.list.push(b);
    if (spec.owner) this.owners.set(spec.owner, b);
    return b;
  }

  of(owner: object): Fire | null {
    const b = this.owners.get(owner);
    return b?.alive && !b.ending ? b : null;
  }

  burst(at: V3, o: FireBurst = {}) {
    if (!Number.isFinite(at.x + at.y + at.z)) return;
    for (const l of this.layers) l.burst?.(at, o, this.world);
  }

  smoke(at: V3, o: SmokeBurst = {}) {
    if (!Number.isFinite(at.x + at.y + at.z)) return;
    for (const l of this.layers) l.puff?.(at, o, this.world);
  }

  sweep() {
    for (const l of this.layers) (l.sweep ?? l.clear).call(l);
    for (const b of this.list) if (b.ending) b.alive = false; else b.prewarm = b.age > 0.5;
  }

  clear() {
    for (const b of this.list) b.alive = false;
    this.list.length = 0; this.views.length = 0; this.owners.clear();
    for (const l of this.layers) l.clear();
  }

  stats(): FireStats { return { ...this.world.stats }; }

  get nearest(): LiveFire | null { return this.views.find((f) => f.lod > 0 && f.heat > 0.05) ?? null; }

  step(dt: number) {
    const w = this.world, st = w.stats;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.alive) b.step(dt, w);
      if (b.alive && b.ending && b.out >= 1 && (b.gone > LINGER || !this.layers.some((l) => l.holds?.(b.id)))) b.alive = false;
      if (!b.alive) {
        this.list.splice(i, 1);
        if (b.spec.owner && this.owners.get(b.spec.owner) === b) this.owners.delete(b.spec.owner);
      }
    }
    this.list.sort((a, b) => a.dist - (a.spec.priority ?? 0) * 20 - (b.dist - (b.spec.priority ?? 0) * 20));
    this.views.length = 0;
    let shown = 0, small = 0;
    const cam = w.ctx.camera;
    if (cam) this.frustum.setFromProjectionMatrix(this.proj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, (cam as THREE.PerspectiveCamera).reversedDepth);
    for (const b of this.list) {
      if (cam) {
        const r = b.radius + 4 + (b.view.smoke > 0.05 ? 8 : 2);
        this.ball.center.set(b.x, b.y + r * 0.5, b.z); this.ball.radius = r;
        b.seen = this.frustum.intersectsSphere(this.ball);
      }
      if (b.lod > 0 && (b.fuel === 'candle' ? ++small > this.most * 3 : ++shown > this.most)) b.lod = 0;
      this.views.push(b.view);
    }
    const u = w.uniforms;
    u.time.value = w.time; u.night.value = w.night; u.sun.value.set(w.sun.x, w.sun.y, w.sun.z);
    let k = 0;
    for (const f of this.views) {
      if (k >= LIGHTS) break;
      if (f.lod <= 0 || f.heat < 0.03) continue;
      const l = u.lights[k++], t = f.tint, power = f.heat * f.look.light * f.flicker * (f.spec.light ?? 1) * Math.min(2.5, 0.6 + f.radius * 0.6);
      l.at.value.set(f.x, f.y + f.height * 0.4, f.z, 4 + f.radius * 2 + f.height * 2);
      l.color.value.set(t ? t[0] : 1, t ? t[1] : 0.42, t ? t[2] : 0.1, power);
    }
    for (; k < LIGHTS; k++) u.lights[k].color.value.w = 0;
    st.fires = Math.min(shown, this.most) + Math.min(small, this.most * 3);
    st.flames = st.smoke = st.embers = st.lights = st.drawCalls = 0;
    for (const l of this.layers) l.step(dt, w);
    for (const b of this.list) if (b.shown) b.prewarm = false;
  }

  sync() {
    for (const l of this.layers) l.sync(this.world);
    let n = 0;
    for (const l of this.layers) for (const m of l.meshes ?? []) if (m.visible) n++;
    this.world.stats.drawCalls = n;
  }
}
