import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../core/types.ts';
import { PainterAway } from './panorama-away.ts';
import { PANO_H, PANO_LOW, PANO_W, Panorama, REACH, type Crown, type Light } from './panorama.ts';
import { Dissolve, type Drawn } from './rendering/mirror-ease.ts';

type N = any;
const T: N = TSL;
const shared = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

const SIZE = PANO_W * PANO_H * 4, layers = new Uint8Array(SIZE * 2), data = layers.subarray(0, SIZE), depths = new Uint8Array(PANO_W * 4);
const ring = new THREE.DataArrayTexture(layers, PANO_W, PANO_H, 2);
Object.assign(ring, { wrapS: THREE.RepeatWrapping, wrapT: THREE.ClampToEdgeWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
const range = new THREE.DataTexture(depths, PANO_W, 1, THREE.RGBAFormat);
Object.assign(range, { wrapS: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, needsUpdate: true });
const ringN: N = T.texture(ring), rangeN: N = T.texture(range);

const U = {
  at: shared(new THREE.Vector4()),
  gain: shared(1),
  was: shared(new THREE.Vector4()),
  share: shared(1),
};

const HAZE: Record<string, number> = { fog: 0.02, storm: 0.004, rain: 0.0025, snow: 0.004 };

export class Surroundings {
  private pano: Panorama | null = null;
  private away: PainterAway | null = null;
  private drawing = false;
  private sent = 0;
  private ctx: Ctx;
  private at = new THREE.Vector3(Infinity, 0, 0);
  private sun = new THREE.Vector3();
  private key = new THREE.Vector3();
  private amb = new THREE.Vector3();
  private level = -1;
  private wait = 0;
  private job: Generator<void> | null = null;
  private dissolve: Dissolve;

  constructor(ctx: Ctx) {
    this.ctx = ctx; U.at.value.w = 0; U.share.value = 1;
    this.dissolve = new Dissolve(!ctx.config.capture, (v, keep) => this.put(v, keep));
    if (!ctx.config.capture) this.away = PainterAway.open(() => new Worker(new URL('./panorama-worker.ts', import.meta.url), { type: 'module' }), () => {
      this.away = null; this.drawing = false; this.sent++; this.at.x = Infinity;
    });
  }

  update(focus: THREE.Vector3, ground: number, dt: number) {
    const env = this.ctx.services.env, E = env?.uniforms as N;
    if (!E || env.indoors) { this.dissolve.hide(); U.at.value.w = 0; U.share.value = 1; return; }
    this.dissolve.step(focus, this.ctx.camera?.position ?? focus, dt);
    U.share.value = this.dissolve.share;
    U.at.value.w = 1;
    let k: THREE.Vector3 = E.lightColor.value, a: THREE.Vector3 = E.ambientColor.value;
    const g = (env as N).host?.shared?.doorLight?.out;
    if (g) { k = this.key.set(k.x * g.sun[0], k.y * g.sun[1], k.z * g.sun[2]); a = this.amb.copy(a).multiplyScalar(g.fill); }
    const s: THREE.Vector3 = E.sunDirection.value, f: THREE.Vector3 = E.fogColor.value;
    this.wait -= dt;
    const moved = Math.hypot(focus.x - this.at.x, focus.z - this.at.z), level = a.y + k.y * 0.1;
    const relit = Math.abs(level - this.level) > 0.08 * Math.max(this.level, 1e-3) || s.distanceTo(this.sun) > 0.05;
    const capture = this.ctx.config.capture, jump = moved > 25;
    if (this.drawing && !jump) return;
    if (!(this.job || this.drawing) || jump || relit) {
      if (!(moved > 1.5 || relit || (this.wait < 0 && !capture))) return;
      this.wait = 3;
      this.at.set(focus.x, ground + 1.2, focus.z); this.sun.copy(s); this.level = level;
      const l = (Math.hypot(s.x, s.y, s.z) || 1) * (s.y < 0 ? -1 : 1);
      const L: Light = { sun: [s.x / l, Math.max(0.1, s.y / l), s.z / l], key: [k.x, k.y, k.z], amb: [a.x, a.y, a.z], fog: [f.x, f.y, f.z], night: env.night, haze: HAZE[env.weather] ?? 0.0008 };
      const ease = this.dissolve.ask();
      if (this.away) { this.send(this.away, L, ease); return; }
      this.job = this.fill(L, ease);
    }
    if (!this.job) return;
    const end = jump || relit || capture ? Infinity : performance.now() + 1.2;
    while (performance.now() < end) if (this.job.next().done) { this.job = null; break; }
  }

  private trees(x: number, z: number): Crown[] {
    const trees = this.ctx.services.nature?.treesNear?.(x, z, REACH * 0.8) ?? [], out: Crown[] = [];
    const stride = Math.max(1, Math.ceil(trees.length / 160));
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (i % stride && Math.hypot(t.x - x, t.z - z) > 30) continue;
      out.push(t);
    }
    return out;
  }

  private send(away: PainterAway, light: Light, ease: boolean) {
    const { x, y, z } = this.at, sent = ++this.sent;
    this.drawing = true;
    away.ask([x, y, z], light, this.ctx.geo.buildingsNear(x, z, REACH), this.trees(x, z), (p) => {
      if (sent !== this.sent) return;
      this.drawing = false;
      this.show(x, y, z, p.gain, this.ctx.services.env?.indoors ? 0 : 1, p.ring, p.depth, ease);
    });
  }

  private *fill(L: Light, ease: boolean) {
    const P = (this.pano ??= new Panorama()), { x, y, z } = this.at;
    P.begin(x, y, z, L);
    for (const b of this.ctx.geo.buildingsNear(x, z, REACH)) { P.building(b); yield; }
    for (const t of this.trees(x, z)) { P.tree(t); yield; }
    const r = new Uint8Array(SIZE), d = new Uint8Array(PANO_W * 4);
    this.show(x, y, z, P.encode(r, d), 1, r, d, ease);
  }

  private show(x: number, y: number, z: number, gain: number, weight: number, ring: Uint8Array, depth: Uint8Array, ease: boolean) {
    this.dissolve.take({ x, y, z, ring, depth, gain, weight, ease });
    U.share.value = this.dissolve.share;
  }

  private put(v: Drawn, keep: boolean) {
    const at = U.at.value as THREE.Vector4;
    if (keep) {
      layers.copyWithin(SIZE, 0, SIZE);
      ring.addLayerUpdate(1);
      U.was.value.set(at.x, at.y, at.z, U.gain.value);
    }
    data.set(v.ring);
    ring.addLayerUpdate(0);
    for (let i = 0; i < depths.length; i += 4) { if (keep) depths[i + 1] = depths[i]; depths[i] = v.depth[i]; }
    U.gain.value = v.gain;
    at.set(v.x, v.y, v.z, v.weight);
    ring.needsUpdate = true; range.needsUpdate = true;
  }
}

const turn = (x: N, z: N) => T.atan(z, x).mul(1 / (2 * Math.PI));

function mirrored(sky: N, r: N, rough: N, gloss: N, at: N, gain: N, layer: number) {
  const { vec2, vec3, mix, max, smoothstep, saturate, length } = T;
  const off = T.positionWorld.sub(at).toVar();
  const run = max(length(r.xz), 1e-3), d = vec2(r.x, r.z).div(run).toVar();
  const far = rangeN.sample(vec2(turn(r.x, r.z), 0.5)).level(0);
  const near = max((layer ? far.g : far.r).mul(REACH), 4);
  const hit = vec3(off.x.add(d.x.mul(near)), r.y.div(run).mul(near).add(off.y), off.z.add(d.y.mul(near))).toVar();
  const away = smoothstep(25, 70, length(off.xz));
  const dir = mix(T.normalize(hit), r, away).toVar();
  const v = T.sqrt(saturate(dir.y.sub(PANO_LOW).div(1 - PANO_LOW)));
  const h = ringN.sample(vec2(turn(dir.x, dir.z), v)).depth(T.int(layer)).level(rough.mul(12).add(0.7)).toVar();
  const c = h.rgb.div(max(h.a, 0.02));
  return mix(sky, c.mul(c).mul(gain), h.a.mul(gloss));
}

export function surroundings(sky: N, r: N, rough: N, key: N | null) {
  const { vec3, mix, float, smoothstep } = T;
  const gloss = smoothstep(0.5, 0.12, rough).mul(U.at.w).toVar();
  const base = vec3(sky).toVar(), q = float(rough).toVar();
  let out: N = T.Fn(() => {
    const o = mirrored(base, r, q, gloss, U.at.xyz, U.gain, 0).toVar();
    T.If(U.share.lessThan(1).and(gloss.greaterThan(0)), () => {
      const k = U.share.mul(U.share).mul(U.share.mul(-2).add(3));
      o.assign(mix(mirrored(base, r, q, gloss, U.was.xyz, U.was.w, 1), o, k));
    });
    return o;
  })();
  if (key) {
    const lit = mix(float(0.45), float(1), key);
    out = out.mul(mix(float(1), lit, smoothstep(0.02, -0.2, r.y).mul(gloss)));
  }
  return out;
}

export function streetAlong(r: N, rough: N) {
  const { vec2, vec3, vec4, mix, max, smoothstep, saturate, length } = T;
  const off = T.positionWorld.sub(U.at.xyz).toVar();
  const run = max(length(r.xz), 1e-3), d = vec2(r.x, r.z).div(run).toVar();
  const near = max(rangeN.sample(vec2(turn(r.x, r.z), 0.5)).level(0).r.mul(REACH), 4);
  const hit = vec3(off.x.add(d.x.mul(near)), r.y.div(run).mul(near).add(off.y), off.z.add(d.y.mul(near))).toVar();
  const dir = mix(T.normalize(hit), r, smoothstep(25, 70, length(off.xz))).toVar();
  const v = T.sqrt(saturate(dir.y.sub(PANO_LOW).div(1 - PANO_LOW)));
  const h = ringN.sample(vec2(turn(dir.x, dir.z), v)).depth(T.int(0)).level(rough.mul(12).add(1.2)).toVar();
  const c = h.rgb.div(max(h.a, 0.02));
  return vec4(c.mul(c).mul(U.gain), h.a.mul(U.at.w));
}
