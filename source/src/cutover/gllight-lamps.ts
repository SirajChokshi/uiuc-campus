import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { CELL, COVER, GRID, LampGrid, MOST, type LampSource } from '../modules/render/lamp-grid.ts';
import type { Lamp } from '../modules/render/lamps.ts';
import { T, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';
import { MovingLamps } from './envlink-lamps.ts';
import { LampTiles, smooth, type BakedLamp } from './gllight-data.ts';
import { MOVING, U } from './gllight-glsl.ts';



export { CELL, COVER, GRID, MOST };
export const LAMP_W = 1024, LAMP_AT = Math.ceil((GRID * GRID) / LAMP_W) * LAMP_W, LAMP_TEXELS = LAMP_AT + MOST * 2;
const HOLD = 420, DROP = 560;
const HALOS = 600;

export const upload = (r: THREE.WebGPURenderer, t: THREE.Texture) => { t.needsUpdate = true; r.initTexture(t); };

export const table = (data: Float32Array, w: number, h: number, name: string) => {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; t.name = name;
  return t;
};

interface Held { b: BakedLamp; off: (() => void) | null; head: number }

export function headOf(l: BakedLamp) {
  switch (l.kind) {
    case 'street': case 'signal': case 'post': return l.height >= 5.5 ? 0.16 : 0.14;
    case 'lot': return 0.18;
    case 'flood': return 0.35;
    case 'bollard': return 0.08;
    case 'beacon': return 0.1;
    case 'busstop': case 'shelter': case 'infra:fuel': return 0.15;
    case 'door': case 'site': return 0.08;
    case 'shop': case 'dressing': return 0;
    case 'landmark': return l.height >= 2 && l.height < 16 && l.power >= 12 && l.range >= 10 ? 0.12 : 0;
    case 'infra:construction': return l.power >= 100 ? 0.25 : 0.08;
    default: return l.height >= 3 && l.range >= 12 && l.height < 16 ? 0.14 : 0.08;
  }
}

const TUNE: Record<string, [number, number, number, number]> = { emergency: [1, 0.8, 12, 90], search: [1.5, 6, 200, 1e4], torch: [1, 3, 40, 80], flash: [1, 3, 20, 100], fire: [1.5, 1.5, 18, 100], tail: [0.6, 0.3, 8, 40] };

export class Lamps {
  readonly grid: LampGrid;
  readonly data = new Float32Array(LAMP_TEXELS * 4).fill(-1);
  private sent: () => void;
  readonly halos: THREE.Mesh;
  readonly stats = { held: 0, tiles: 0, grid: 0, moving: 0, halos: 0 };
  private ctx: Ctx;
  private pool: Any;
  private src: LampSource;
  private tiles: LampTiles | null = null;
  private live = new Map<string, Held[] | null>();
  private owned = new Map<string, Held[]>();
  private gone: (key: string) => boolean = () => false;
  private moving: MovingLamps;
  private link: Any = { night: 0, lampLevel: 0, lampRange: 100, lampMax: 24, lamps: { count: 0, max: 24, list: Array.from({ length: 24 }, () => ({ pos: [0, 0, 0], color: [0, 0, 0], dir: [0, 0, 0] })) } };
  private at = new THREE.Vector2(1e9, 1e9);
  private haloAt = new THREE.Vector2(1e9, 1e9);
  private haloU: N = T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
  private haloStale = true;
  private shown = 0;
  private budget: number;
  private loading: Promise<void>[] = [];
  gain = 1;

  constructor(ctx: Ctx, env: Any, budget: number, sent: () => void) {
    this.ctx = ctx; this.pool = env.host.lamps; this.budget = Math.min(budget, MOVING);
    this.src = this.pool.source();
    this.grid = new LampGrid({ ...this.src, live: () => {} });
    this.sent = sent;
    this.moving = new MovingLamps(ctx, env);
    this.moving.open();

    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const A = new THREE.InstancedBufferAttribute(new Float32Array(HALOS * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(HALOS * 4), 4);
    A.setUsage(THREE.DynamicDrawUsage); B.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('haloA', A); g.setAttribute('haloB', B); g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    const mat: N = new THREE.NodeMaterial();
    mat.name = 'gllight.halos'; mat.transparent = true; mat.depthWrite = false; mat.fog = false; mat.side = THREE.DoubleSide;
    mat.blending = THREE.CustomBlending; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneFactor; mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
    const place = T.glslFn(`vec4 glHaloAt(vec2 c, vec4 a, vec4 u, mat4 view, mat4 proj, vec3 eye) {
      vec3 v = eye - a.xyz; float d = max(length(v), 1e-3);
      float r = max(a.w * (5.0 + 9.0 * u.y), d * u.z * 5.0);
      vec4 p = view * vec4(a.xyz + v / d * min(0.6 + d * 0.004, d * 0.5), 1.0);
      p.xy += c * r;
      return proj * p;
    }`);
    const tint = T.glslFn(`vec4 glHaloTint(vec4 a, vec4 b, vec4 u, vec3 eye) {
      float d = length(eye - a.xyz), r0 = a.w * (5.0 + 9.0 * u.y), r = max(r0, d * u.z * 5.0);
      float k = u.x * (r0 * r0) / (r * r) * exp(-d * u.w * 0.6) * (1.0 - smoothstep(${(COVER * 0.8).toFixed(1)}, ${(COVER * 1.1).toFixed(1)}, d));
      return vec4(b.rgb * k, b.w);
    }`);
    const shade = T.glslFn(`vec4 glHalo(vec2 c, vec4 t, float haze) {
      float q = dot(c, c); if (q > 1.0) discard;
      float core = exp(-q * 90.0) * 14.0, glow = exp(-q * 14.0) * 0.5 + (1.0 - q) * (1.0 - q) / (1.0 + q * 20.0) * (0.12 + 0.5 * haze);
      return vec4(t.rgb * (core * t.a + glow), 0.0);
    }`);
    const a = T.attribute('haloA', 'vec4'), b = T.attribute('haloB', 'vec4'), c = T.positionGeometry.xy;
    mat.vertexNode = place(c, a, this.haloU, T.cameraViewMatrix, T.cameraProjectionMatrix, T.cameraPosition);
    mat.fragmentNode = shade(T.varying(c), T.varying(tint(a, b, this.haloU, T.cameraPosition)), this.haloU.y);
    this.halos = new THREE.Mesh(g, mat);
    this.halos.name = 'gllight.halos'; this.halos.frustumCulled = false; this.halos.visible = false; this.halos.renderOrder = 9; this.halos.matrixAutoUpdate = false;
    ctx.scene.add(this.halos);
  }

  setTiles(t: LampTiles | null) { this.tiles = t; this.at.set(1e9, 1e9); }

  watch(H: Any) {
    if (!H?.onChange) return;
    this.gone = (k) => !!H.gone?.(k);
    H.onChange((k: string) => { for (const h of this.owned.get(k) ?? []) this.light(h, !this.gone(k)); });
    for (const [k, list] of this.owned) if (this.gone(k)) for (const h of list) this.light(h, false);
  }

  private light(h: Held, on: boolean) {
    if (on === !!h.off) return;
    this.haloStale = true;
    if (!on) { h.off!(); h.off = null; this.stats.held--; return; }
    const b = h.b;
    h.off = this.pool.add({ x: b.x, y: b.y, z: b.z }, new THREE.Color(b.r, b.g, b.b), b.intensity < 0 ? undefined : b.intensity, b.range, false);
    const l: Lamp | undefined = this.pool.full?.get(h.off)?.[0];
    if (l) {
      l.share = b.share; l.rev = Infinity;
      l.knee = Math.min(Math.max(1, b.range / 3) ** 2 / 3, b.height * b.height);
    }
    this.stats.held++;
  }

  follow(x: number, z: number): Promise<void> | null {
    const tiles = this.tiles;
    if (!tiles || Math.hypot(x - this.at.x, z - this.at.y) < 24) return this.loading.length ? Promise.all(this.loading).then(() => {}) : null;
    this.at.set(x, z);
    for (const [k, list] of this.live) {
      if (!list || tiles.gap(k, x, z) < DROP) continue;
      for (const h of list) {
        this.light(h, false);
        const o = this.owned.get(h.b.owner);
        if (o) { o.splice(o.indexOf(h), 1); if (!o.length) this.owned.delete(h.b.owner); }
      }
      this.live.delete(k);
    }
    for (const k of tiles.near(x, z, HOLD)) {
      if (this.live.has(k) || tiles.gap(k, x, z) > HOLD) continue;
      this.live.set(k, null);
      const job = tiles.tile(k).then((all) => {
        if (this.tiles !== tiles) return;
        const list = all.map((b): Held => ({ b, off: null, head: headOf(b) }));
        for (const h of list) {
          let twin = false;
          for (const l of this.pool.around(h.b.x, h.b.z, 0.5) as Iterable<Lamp>) if (Math.abs(l.x - h.b.x) < 0.3 && Math.abs(l.z - h.b.z) < 0.3 && Math.abs(l.y - h.b.y) < 0.5) { twin = true; break; }
          if (twin) continue;
          if (h.b.owner) { const o = this.owned.get(h.b.owner); if (o) o.push(h); else this.owned.set(h.b.owner, [h]); }
          this.light(h, !(h.b.owner && this.gone(h.b.owner)));
        }
        this.live.set(k, list); this.fresh = true;
      }).catch((e) => { console.warn('[gllight] lamps', e); this.live.set(k, []); });
      this.loading.push(job);
      void job.then(() => { this.loading.splice(this.loading.indexOf(job), 1); });
    }
    this.stats.tiles = this.live.size;
    return this.loading.length ? Promise.all(this.loading).then(() => {}) : null;
  }
  private fresh = false;

  update(S: Float32Array, x: number, z: number, dt: number, snap: boolean, night: number, haze: number, pixel: number, fog: number) {
    const level = Math.min(1, Math.max(0, this.src.level()));
    const woke = this.shown <= 0.001;
    this.shown = snap ? level : this.shown + Math.max(-dt * 2.5, Math.min(dt * 2.5, level - this.shown));
    const on = this.shown > 0.001;
    if (on) {
      const ch = this.grid.update(x, z, dt, woke || snap || this.fresh);
      this.fresh = false;
      if (ch) {
        if (ch > 1) this.data.set(this.grid.cells);
        this.data.set(this.grid.lamps, LAMP_AT * 4);
        this.sent();
      }
      this.stats.grid = this.grid.count;
      if (this.haloStale || Math.hypot(x - this.haloAt.x, z - this.haloAt.y) > 30) this.placeHalos(x, z);
      this.haloU.value.set(this.shown, haze, pixel, fog);
    }
    this.halos.visible = on && this.stats.halos > 0;

    let n = 0;
    if (this.budget > 0) {
      this.link.night = night;
      this.moving.gather(this.link);
      const L = this.link.lamps;
      for (let i = 0; i < L.count && n < this.budget; i++) {
        const m = L.list[i], t = TUNE[m.kind];
        if (!t || (m.kind === 'fire' && m.id === (1 << 24) + 1)) continue;
        if (Math.hypot(m.pos[0] - x, m.pos[2] - z) > t[3]) continue;
        const range = Math.min(m.range, t[2]), ref = Math.max(1, range / 3) ** 2, top = Math.max(m.color[0], m.color[1], m.color[2]);
        if (top <= 0) continue;
        const k = Math.min(t[0], (t[1] * ref) / top), o = (U.moving + n * 3) * 4;
        const grey = m.kind === 'emergency' ? 0.3 * top : 0, keep = m.kind === 'emergency' ? 0.7 : 1;
        S[o] = m.pos[0]; S[o + 1] = m.pos[1]; S[o + 2] = m.pos[2]; S[o + 3] = range;
        for (let j = 0; j < 3; j++) { S[o + 4 + j] = (m.color[j] * keep + grey) * k; S[o + 8 + j] = m.dir[j]; }
        S[o + 7] = ref / 2; S[o + 11] = m.cone;
        n++;
      }
    }
    this.stats.moving = n;
    const g = U.grid * 4;
    S[g] = this.grid.x0; S[g + 1] = this.grid.z0; S[g + 2] = on ? this.shown * this.gain : 0; S[g + 3] = n;
  }

  private placeHalos(x: number, z: number) {
    this.haloStale = false; this.haloAt.set(x, z);
    const near: [number, Held][] = [], R = COVER * 1.1 + 30;
    for (const list of this.live.values()) for (const h of list ?? []) {
      if (!h.off || !h.head) continue;
      const d = Math.hypot(h.b.x - x, h.b.z - z);
      if (d < R) near.push([d, h]);
    }
    if (near.length > HALOS) near.sort((a, b) => a[0] - b[0]);
    const g = this.halos.geometry as THREE.InstancedBufferGeometry, A = g.getAttribute('haloA') as THREE.BufferAttribute, B = g.getAttribute('haloB') as THREE.BufferAttribute;
    const n = Math.min(near.length, HALOS);
    for (let i = 0; i < n; i++) {
      const { b, head } = near[i][1], top = Math.max(b.r, b.g, b.b, 1e-3);
      const k = (0.5 + 0.5 * smooth(4, 100, b.power)) / top;
      A.setXYZW(i, b.x, b.y, b.z, head);
      B.setXYZW(i, (b.r * 0.7 + top * 0.3) * k, (b.g * 0.7 + top * 0.3) * k, (b.b * 0.7 + top * 0.3) * k, 1);
    }
    A.needsUpdate = B.needsUpdate = true;
    g.instanceCount = n; this.stats.halos = n;
  }

  dispose() {
    for (const list of this.live.values()) for (const h of list ?? []) this.light(h, false);
    this.live.clear(); this.owned.clear(); this.tiles = null;
    this.moving.close();
    this.halos.removeFromParent(); this.halos.geometry.dispose(); (this.halos.material as THREE.Material).dispose();
  }
}
