import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import * as render from '../render.ts';
import type { Lamps } from '../driving/lamps.ts';
import type { PlumeLight } from '../rendering/lightpop/plume-light.ts';
import { provideFire, type Fire, type FireService } from './api.ts';
import { FireCore } from './core.ts';
import type { FireLayerModule } from './layer.ts';
import { LegacyStreams, legacyBurst, legacySpec, type LegacyOpts, type LegacyStream } from './legacy.ts';
import { fireNoise } from './noise.ts';

export * from './api.ts';

function found<T>(f: () => Record<string, T>): T[] {
  try { return Object.values(f()); } catch { return []; }
}

export const fireLayers = () => found<Partial<FireLayerModule>>(() => (import.meta.glob<Partial<FireLayerModule>>('./*/index.ts', { eager: true }))).filter((m): m is FireLayerModule => typeof m.createLayer === 'function');

export interface FireHost {
  ctx: ConstructorParameters<typeof FireCore>[0];
  cam: V3;
  wind: { x: number; z: number };
  dark: number;
  rain: number;
  indoors: boolean;
  fire: { x: number; y: number; z: number; d: number; power: number; hold: number };
  emitters: LegacyStream[];
  lamps: Lamps;
  fx: { spawned: { fire: number; smoke: number }; shared: SharedFire | null };
  floor(x: number, y: number, nearY: number): number;
}

interface Stream { kind: 'fire' | 'smoke' | 'steam'; x: number; y: number; z: number; fire: Fire }

export class SharedFire {
  readonly core: FireCore;
  private host: FireHost;
  private emitters = new LegacyStreams();
  private streams: Stream[] = [];
  private spawnedFire = 0;
  private spawnedSmoke = 0;

  constructor(host: FireHost, root: THREE.Object3D, lamp: THREE.PointLight | null = null, plumes: PlumeLight | null = null, layers = fireLayers()) {
    this.host = host;
    const shade = (render as { glowScale?: { node: unknown } }).glowScale?.node ?? null;
    this.core = new FireCore(host.ctx, root, (x, y, z) => host.floor(x, z, y), fireNoise(), shade);
    this.core.world.lamp = lamp; this.core.world.lamps = host.lamps; this.core.world.plumes = plumes;
    provideFire(host.ctx, this.core);
    this.core.add(layers);
    host.fx.shared = this;
  }

  get service(): FireService { return this.core; }

  emit(kind: 'fire' | 'smoke', at: V3, o: LegacyOpts) {
    if (!o.stream) { legacyBurst(this.core, kind, at, o); return; }
    const r = Math.max(0.8, (o.scale ?? 1) * 0.8) + (o.velocity ? Math.hypot(o.velocity.x, o.velocity.z) * 0.1 : 0);
    let s = this.streams.find((q) => q.kind === kind && q.fire.burning && Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) < r);
    if (!s) {
      const made: Stream = { kind, x: at.x, y: at.y, z: at.z, fire: null as unknown as Fire };
      made.fire = this.core.burn({ ...legacySpec(kind, at, o), pose: (p) => { p.x = made.x; p.y = made.y; p.z = made.z; p.yaw = 0; return true; }, lease: 0.4 });
      this.streams.push((s = made));
    }
    s.x = at.x; s.y = at.y; s.z = at.z;
    s.fire.keep();
  }

  steam(at: V3, o: LegacyOpts) {
    if (o.stream) {
      const s = this.streams.find((q) => q.kind === 'steam' && q.fire.burning && Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) < 1.5);
      if (s) { s.x = at.x; s.y = at.y; s.z = at.z; s.fire.keep(); return; }
      const made: Stream = { kind: 'steam', x: at.x, y: at.y, z: at.z, fire: null as unknown as Fire };
      made.fire = this.core.burn({ ...legacySpec('smoke', at, { ...o, steam: true }), pose: (p) => { p.x = made.x; p.y = made.y; p.z = made.z; p.yaw = 0; return true; }, lease: 0.4 });
      this.streams.push(made);
      return;
    }
    this.core.smoke(at, { radius: o.radius ?? 0.8 * (o.scale ?? 1), dir: o.dir, velocity: o.velocity, steam: 1, soot: 0, density: Math.max(0.3, Math.min(1.2, (o.count ?? 12) / 12)) * (o.alpha ?? 1), linger: o.linger, floor: o.floor });
  }

  step(dt: number) {
    const h = this.host, w = this.core.world, env = h.ctx.services.env;
    w.time = h.ctx.time; w.cam.x = h.cam.x; w.cam.y = h.cam.y; w.cam.z = h.cam.z;
    w.wind.x = h.wind.x; w.wind.z = h.wind.z; w.night = h.dark; w.rain = h.rain; w.indoors = h.indoors;
    const sun = env?.sunDirection;
    if (sun) { w.sun.x = sun.x; w.sun.y = sun.y; w.sun.z = sun.z; }
    w.uniforms.glow.value = h.indoors ? 0.8 : 1 - (env?.night ?? 0) * 0.3;
    this.emitters.sync(this.core, h.emitters);
    if (this.streams.length) this.streams = this.streams.filter((s) => s.fire.burning);
    this.core.step(dt);
    const st = w.stats;
    h.fx.spawned.fire += st.spawnedFire - this.spawnedFire; h.fx.spawned.smoke += st.spawnedSmoke - this.spawnedSmoke;
    this.spawnedFire = st.spawnedFire; this.spawnedSmoke = st.spawnedSmoke;
    const f = this.core.nearest;
    if (f) { h.fire.x = f.x; h.fire.y = f.y; h.fire.z = f.z; h.fire.d = f.dist; h.fire.power = Math.min(3, f.heat * (0.5 + f.radius)); h.fire.hold = 0.3; }
  }

  sync() { this.core.sync(); }
  sweep() { this.core.sweep(); }
  near(at: V3) { return this.core.world.fires.some((f) => f.lod > 0 && f.fuel !== 'candle' && f.fuel !== 'hearth' && Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z) < f.radius + 3); }
  clear() { this.emitters.clear(); this.streams.length = 0; this.core.clear(); }
}
