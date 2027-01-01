import * as THREE from 'three/webgpu';
import { T, Fn, If, float, vec2, vec3, mix, max, min, smoothstep, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';
import { bind, draw, into, pass, uniform, type Pass } from './compose-gpu.ts';
import { CELLS, gather } from './compose-wgsl.ts';
import { chrome } from '../modules/vehicles/r-carchrome.ts';
import { lightCars } from './r-daycar-paint2.ts';
import { openPeopleLight, type PeopleLight } from './r-daycar-refl-people.ts';
import { nearestVis } from './wmovers.ts';
import { MoverSun, tentVis } from './mover-sun.ts';



const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const shared = (v: Any): N => T.uniform(v).setGroup(T.renderGroup);
const CASCADES = 4;
const CELL = 4, LIFT = 1.3;

function borrow(r: Any, gpu: GPUTexture, smooth = false): THREE.DepthTexture {
  const n = gpu.depthOrArrayLayers, d: Any = new (THREE.DepthTexture as N)(4, 4, THREE.FloatType, undefined, undefined, undefined, undefined, undefined, undefined, undefined, n);
  d.compareFunction = THREE.LessEqualCompare; d.isArrayTexture = true;
  if (smooth) d.magFilter = d.minFilter = THREE.LinearFilter;
  const rt: Any = new (THREE.RenderTarget as N)(4, 4, { count: 0, depth: n, useArrayDepthTexture: true });
  rt.depthTexture = d;
  r._textures.updateRenderTarget(rt);
  const data = r.backend.get(d);
  data.texture.destroy();
  data.texture = gpu;
  return d;
}

export class EngineLight {
  gain = 1;
  tune = { sun: 1, fill: 1 };
  lean = false;
  private shared: N[] | null = null;
  private people: PeopleLight | null = null;
  sunlit: MoverSun | null = null;
  private soft: THREE.DepthTexture | null = null;
  private X: Any;
  private env: Any;
  private r: Any;
  private dev: GPUDevice;
  private rows: THREE.Vector4[] = [];
  private maps: THREE.DepthTexture | null = null;
  private grid: THREE.RenderTarget | null = null;
  private gridAt = shared(new THREE.Vector4(0, 0, 1 / (CELLS * CELL), 0));
  private gatherPass: Pass | null = null;
  private gatherGroup: GPUBindGroup | null = null;
  private gatherBuf: GPUBuffer | null = null;
  private gatherDesc: GPURenderPassDescriptor | null = null;
  private G = new Float32Array(8);
  private age = 1e9;
  private light: number[];
  private amb: number[];
  private sun: number[];

  constructor(r: Any, env: Any, X: Any) {
    this.r = r; this.env = env; this.X = X; this.dev = X.device;
    const { U, AT } = X;
    this.light = Array.from(U.slice(AT.light, AT.light + 3));
    this.amb = Array.from(U.slice(AT.amb, AT.amb + 3));
    this.sun = Array.from(X.L.sun);
    const own = lum(env.host.state.direct);
    this.gain = own > 0.5 ? lum(this.light) / own : 1;
    if (X.csm?.tex?.t) {
      this.maps = borrow(r, X.csm.tex.t);
      for (let i = 0; i < CASCADES * 4; i++) this.rows.push(new THREE.Vector4(0, 0, 0, i % 4 === 3 ? 1 : 0));
      for (let i = 0; i < CASCADES; i++) this.rows[i * 4 + 3].set(-1e9, -2e9, 1, 1);
      this.sunlit = MoverSun.open(r, X);
      if (this.sunlit) this.soft = borrow(r, X.csm.tex.t, true);
    }
  }

  async open() {
    await this.gather();
    const g = this.grid?.texture;
    chrome.vis = this.maps ? (p, n) => this.vis(p, n) : null;
    this.people = await openPeopleLight(this.dev, this.r, this.sun, g ? { texture: this.r.backend.get(g).texture, at: this.gridAt.value, cells: CELLS } : null, this.maps ? (p, n) => this.vis(p, n) : null);
  }

  private async gather() {
    const gi = this.X.shared?.gi;
    if (!gi?.bind) return;
    try {
      const B = gi.bind(0, 0);
      if (!/fn giFetch\(/.test(B.wgsl)) return;
      this.gatherPass = await pass(this.dev, 'compose.gather', gather(B.wgsl), ['rgba16float']);
      this.gatherBuf = uniform(this.dev, 32);
      this.gatherGroup = bind(this.dev, this.gatherPass, [...B.resources, this.gatherBuf]);
      const t = (this.grid = new THREE.RenderTarget(CELLS * 6, CELLS, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
      t.texture.name = 'compose.ambient';
      this.r._textures.updateRenderTarget(t);
      lightCars(t.texture, this.gridAt, this.X, this.gain);
      this.gatherDesc = { label: 'compose.gather', colorAttachments: [into(this.r.backend.get(t.texture).texture.createView(), false)] };
    } catch (e) { console.warn('compose: no baked ambient light', e); this.grid = null; this.gatherPass = null; }
  }

  solve(s: Any) {
    const L: THREE.DirectionalLight = this.env.host.sun.light, U = this.env.uniforms, k = this.tune.sun / this.gain;
    const c = this.light.map((v) => v * k), top = Math.max(...c);
    L.color.setRGB(c[0] / top, c[1] / top, c[2] / top); L.intensity = top;
    L.position.fromArray(this.sun);
    s.keyDir.copy(L.position); s.direct = c;
    this.env.host.sun.strength.value = 1;
    U.lightColor.value.set(c[0], c[1], c[2]);
    U.sunDirection.value.copy(L.position);
    if (!this.grid) {
      s.ambient = (lum(this.amb) / this.gain) * 0.7 * this.tune.fill;
      const a = lum(this.amb) || 1;
      U.ambientColor.value.set(this.amb[0] / a, this.amb[1] / a, this.amb[2] / a).multiplyScalar(s.ambient);
    }
    const f = this.env.movers.fog, F = this.X.L.fog;
    f.color.value.set(F[0] / this.gain, F[1] / this.gain, F[2] / this.gain);
    f.density.value = 0.00015;
  }

  vis(p: N, n: N): N {
    if (!this.maps) return float(1);
    if (!this.sunlit || !this.soft) return this.taps(p, n);
    const soft = this.soft;
    return this.sunlit.over(p, () => tentVis(soft, (this.shared ??= this.rows.map((v) => shared(v))), this.X.csm.size, CASCADES, p, n), () => this.taps(p, n));
  }

  private taps(p: N, n: N): N {
    if (!this.maps) return float(1);
    if (this.lean) return nearestVis(this.maps, (this.shared ??= this.rows.map((v) => shared(v))), this.X.csm.size, CASCADES, p, n);
    const map = this.maps, rows = this.rows.map((v) => shared(v));
    return Fn(() => {
      const out = float(1).toVar(), depth = T.positionView.z.negate().toVar();
      for (let i = CASCADES - 1; i >= 0; i--) {
        const [A, B, C, D] = rows.slice(i * 4, i * 4 + 4);
        If(depth.lessThan(D.x), () => {
          const q = vec3(p).add(vec3(n).mul(D.z.mul(1.5))).sub(C.xyz.mul(D.z.mul(2))).toVar();
          const st = vec2(T.dot(A.xyz, q).add(A.w), T.dot(B.xyz, q).add(B.w)).toVar(), z = T.dot(C.xyz, q).add(C.w).div(D.w).toVar();
          const o = 1 / this.X.csm.size;
          out.assign(T.texture(map, st.add(vec2(o * 0.7, o * 0.3))).depth(T.int(i)).compare(z).add(T.texture(map, st.sub(vec2(o * 0.7, o * 0.3))).depth(T.int(i)).compare(z)).mul(0.5));
        });
      }
      return out;
    })();
  }

  ambient(b: N, model: N) {
    this.people?.light(b, model);
    if (!this.grid) return;
    const tex = T.texture(this.grid.texture), c = b.context;
    const p = vec3(T.positionWorld).toVar(), n = vec3(T.normalWorld).toVar();
    const st = p.xz.sub(this.gridAt.xy).mul(this.gridAt.z).toVar();
    const edge = max(T.abs(st.x.sub(0.5)), T.abs(st.y.sub(0.5)));
    const w = smoothstep(0.5, 0.38, edge).mul(this.gridAt.w).toVar();
    If(w.greaterThan(0), () => {
      const at = st.clamp(0.5 / CELLS, 1 - 0.5 / CELLS).toVar();
      const face = (k: N): N => tex.sample(vec2(at.x.add(k).div(6), at.y)).level(float(0));
      const side = (v: N, k: number): N => v.greaterThanEqual(0).select(float(k), float(k + 1));
      const q = n.mul(n).toVar();
      const e = face(side(n.x, 0)).mul(q.x).add(face(side(n.y, 2)).mul(q.y)).add(face(side(n.z, 4)).mul(q.z)).toVar();
      const was = max(T.luminance(c.irradiance), 1e-4);
      const now = e.rgb.mul(Math.PI).toVar();
      const k = min(max(T.luminance(now).div(was), 0.25), 1.5).toVar();
      c.irradiance.assign(mix(c.irradiance, now, w));
      const dim = mix(float(1), k, w.mul(0.7));
      c.radiance.mulAssign(dim);
      model.clearcoatRadiance?.mulAssign(dim);
    });
  }

  follow(enc: GPUCommandEncoder, x: number, y: number, z: number) {
    const { U, AT, csm } = this.X;
    this.people?.follow(enc);
    this.sunlit?.follow(enc, y);
    if (this.maps) for (let i = 0; i < CASCADES * 4; i++) this.rows[i].fromArray(U, csm.at + i * 4);
    if (this.maps && U[AT.light + 3] < 0.5) for (let i = 0; i < CASCADES; i++) this.rows[i * 4 + 3].x = -1e9;
    if (!this.gatherPass) return;
    const x0 = Math.floor(x / CELL - CELLS / 2) * CELL, z0 = Math.floor(z / CELL - CELLS / 2) * CELL, G = this.G, k = this.tune.fill / this.gain;
    if (++this.age < 30 && G[0] === x0 && G[2] === z0 && Math.abs(G[1] - y - LIFT) < 1 && G[4] === Math.fround(k)) return;
    this.age = 0;
    G[0] = x0; G[1] = y + LIFT; G[2] = z0; G[3] = CELL; G[4] = k;
    this.dev.queue.writeBuffer(this.gatherBuf!, 0, G);
    draw(enc, this.gatherPass, this.gatherGroup!, this.gatherDesc!);
    this.gridAt.value.set(x0, z0, 1 / (CELLS * CELL), 1);
  }

  info() { return { gain: +this.gain.toFixed(3), shadows: !!this.maps, ambient: !!this.grid }; }
}
