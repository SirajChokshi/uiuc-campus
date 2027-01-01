import * as THREE from 'three/webgpu';
import { T, Fn, If, float, vec2, vec3, vec4, mix, max, smoothstep, saturate, type N } from '../modules/render/tsl.ts';



export interface CastView {
  camera: THREE.OrthographicCamera;
  frustum: THREE.Frustum;
  index: number;
  radius: number;
  texel: number;
  minRadius: number;
  center: THREE.Vector3;
}

export interface ShadowPlan { size: number; radii: number[]; taps: number }

const REACH = 260;
const SLACK = 0.2;

interface Map1 {
  cam: THREE.OrthographicCamera; frustum: THREE.Frustum; m: THREE.Matrix4;
  info: THREE.Vector4;
  at: THREE.Vector3; dir: THREE.Vector3; valid: boolean; stale: boolean; age: number; radius: number;
}

const shared = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);
const TAPS: [number, number][] = [[-0.7, -0.3], [0.7, 0.3], [0.3, -0.7], [-0.3, 0.7]];

export class SceneryShadow {
  readonly target: THREE.RenderTarget;
  readonly depth: THREE.DepthTexture;
  readonly strength: N = shared(1);
  readonly stats = { redraws: 0, ms: 0 };
  private r: N;
  private plan: ShadowPlan;
  private maps: Map1[];
  private cast: (v: CastView) => void;
  readonly toLight: N = shared(new THREE.Vector3(0, 1, 0));
  private orient = new THREE.Matrix4();
  private inv = new THREE.Matrix4();
  private c = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private flip: THREE.Matrix4;
  private reversed: boolean;

  constructor(renderer: THREE.WebGPURenderer, plan: ShadowPlan, cast: (v: CastView) => void) {
    this.r = renderer; this.plan = plan; this.cast = cast;
    this.reversed = !!this.r.reversedDepthBuffer;
    const n = Math.max(2, plan.radii.length), s = plan.size;
    const d: N = new (THREE.DepthTexture as N)(s, s, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, n);
    d.compareFunction = this.reversed ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    d.isArrayTexture = true; d.minFilter = d.magFilter = THREE.LinearFilter; d.name = 'gllight.shadow';
    const t: N = new (THREE.RenderTarget as N)(s, s, { count: 0, depth: n, useArrayDepthTexture: true });
    t.depthTexture = d;
    this.target = t; this.depth = d;
    this.r._textures?.updateRenderTarget?.(t);
    this.flip = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, this.reversed ? 1 : 0.5, this.reversed ? 0 : 0.5, 0, 0, 0, 1);
    this.maps = plan.radii.map((radius) => ({ cam: new THREE.OrthographicCamera(), frustum: new THREE.Frustum(), m: new THREE.Matrix4(), info: new THREE.Vector4(1, 1, 0, 0),
      at: new THREE.Vector3(), dir: new THREE.Vector3(), valid: false, stale: false, age: 0, radius }));
  }

  invalidate(lo?: ArrayLike<number>, hi?: ArrayLike<number>) {
    for (const m of this.maps) {
      if (lo && hi && m.valid) {
        const dx = Math.max(lo[0] - m.at.x, m.at.x - hi[0], 0), dz = Math.max(lo[2] - m.at.z, m.at.z - hi[2], 0);
        if (Math.hypot(dx, dz) > m.radius * 1.5 + 60) continue;
      }
      m.stale = true;
    }
  }

  update(view: THREE.Camera, dir: THREE.Vector3, ground: number, dt: number, now: boolean) {
    const e = view.matrixWorld.elements;
    this.fwd.set(-e[8], 0, -e[10]);
    const l = this.fwd.length();
    if (l > 1e-3) this.fwd.multiplyScalar(1 / l);
    let drawn = 0;
    for (let i = 0; i < this.maps.length; i++) {
      const M = this.maps[i], R = M.radius;
      M.age += dt;
      const ahead = R * 0.55 * Math.min(1, l * 1.5);
      this.c.set(e[12] + this.fwd.x * ahead, ground, e[14] + this.fwd.z * ahead);
      const moved = Math.hypot(this.c.x - M.at.x, this.c.z - M.at.z) > R * SLACK || Math.abs(ground - M.at.y) > 30;
      const turned = M.dir.dot(dir);
      const urgent = !M.valid || moved || turned < 0.995;
      const due = urgent || (turned < 0.99995 && M.age > 1 + i * 2) || (M.stale && (now || M.age > 1 + i * 2));
      if (!due || (drawn && !now && M.valid && turned > 0.9)) continue;
      this.draw(i, dir);
      drawn++;
    }
    this.toLight.value.copy(dir);
  }

  private draw(i: number, dir: THREE.Vector3) {
    const M = this.maps[i], R = M.radius, texel = (2 * R) / this.plan.size, cam = M.cam as N;
    M.at.copy(this.c); M.dir.copy(dir); M.valid = true; M.stale = false; M.age = 0;
    const up = Math.abs(dir.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : THREE.Object3D.DEFAULT_UP;
    this.orient.lookAt(dir, new THREE.Vector3(), up);
    this.inv.copy(this.orient).transpose();
    const c = this.c.applyMatrix4(this.inv);
    c.x = Math.round(c.x / texel) * texel; c.y = Math.round(c.y / texel) * texel;
    c.z = Math.ceil(c.z / 8) * 8 + R + REACH;
    c.applyMatrix4(this.orient);
    cam.position.copy(c); cam.quaternion.setFromRotationMatrix(this.orient);
    cam.left = cam.bottom = -R; cam.right = cam.top = R; cam.near = 1; cam.far = 2 * R + REACH + 40;
    cam.coordinateSystem = this.r.coordinateSystem ?? THREE.WebGLCoordinateSystem;
    cam._reversedDepth = this.reversed;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    M.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    M.frustum.setFromProjectionMatrix(M.m, cam.coordinateSystem, this.reversed);
    M.m.premultiply(this.flip);
    M.info.set(texel, cam.far - cam.near, 1, 0);

    const r = this.r, was = r.getRenderTarget(), clear = r.autoClear, fn = r.getRenderObjectFunction?.() ?? null, mrt = r.getMRT?.() ?? null;
    const t0 = performance.now();
    r.setRenderTarget(this.target, i); r.autoClear = true;
    if (mrt) r.setMRT(null);
    try {
      this.cast({ camera: cam, frustum: M.frustum, index: i, radius: R, texel, minRadius: Math.max(0.25, texel * 6), center: M.at });
    } finally {
      r.setRenderObjectFunction?.(fn);
      if (mrt) r.setMRT(mrt);
      r.autoClear = clear; r.setRenderTarget(was);
    }
    this.stats.redraws++; this.stats.ms += performance.now() - t0;
  }

  vis(p: N, n: N, taps = this.plan.taps, needed?: N): N {
    const res = this.plan.size, sign = this.reversed ? -1 : 1, count = this.maps.length;
    const set = taps <= 1 ? [[0, 0]] : TAPS.slice(0, taps);
    return Fn(() => {
      const out = float(1).toVar(), pos = vec3(p).toVar(), nrm = vec3(n).toVar();
      const body = () => {
        const ndl = T.dot(nrm, this.toLight).toVar();
        const facing = nrm.mul(ndl.lessThan(0).select(float(-1), float(1))).toVar();
        const slope = T.sqrt(saturate(ndl.mul(ndl).oneMinus())).toVar();
        const done = float(0).toVar();
        for (let i = 0; i < count; i++) {
          const M = shared(this.maps[i].m), I = shared(this.maps[i].info);
          If(done.lessThan(0.5).and(I.z.greaterThan(0)), () => {
            const q = M.mul(vec4(pos.add(facing.mul(I.x.mul(slope.mul(1.5).add(0.6)))).add(this.toLight.mul(I.x.mul(0.8))), 1)).xyz.toVar();
            const edge = max(T.abs(q.x.sub(0.5)), T.abs(q.y.sub(0.5))).toVar();
            If(edge.lessThan(0.49), () => {
              const st = vec2(q.x, q.y.oneMinus()), z = q.z.sub(I.x.mul(0.5 * sign).div(I.y));
              const k = i === count - 1 && count > 1 ? set.slice(0, 2) : set;
              const s = k.map(([x, y]) => T.texture(this.depth, st.add(vec2((x * 1.2) / res, (y * 1.2) / res))).depth(T.int(i)).compare(z)).reduce((a: N, b: N) => a.add(b)).mul(1 / k.length);
              out.assign(i === count - 1 ? mix(s, 1, smoothstep(0.4, 0.49, edge)) : s);
              done.assign(1);
            });
          });
        }
      };
      if (needed) If(needed, body); else body();
      return mix(float(1), out, this.strength);
    })();
  }

  at(p: N): N {
    const count = this.maps.length;
    return Fn(() => {
      const q = vec4(0, 0, 0, -1).toVar(), pos = vec4(p, 1).toVar();
      for (let i = count - 1; i >= 0; i--) {
        const c = shared(this.maps[i].m).mul(pos).toVar(), e = max(T.abs(c.x.sub(0.5)), T.abs(c.y.sub(0.5)));
        q.assign(T.select(e.lessThan(0.49).and(shared(this.maps[i].info).z.greaterThan(0)), vec4(c.xyz, i), q));
      }
      const s = T.texture(this.depth, vec2(q.x, q.y.oneMinus())).depth(T.int(max(q.w, 0))).compare(q.z);
      return mix(float(1), s, T.step(0, q.w).mul(this.strength));
    })();
  }

  dispose() { this.target.dispose(); this.depth.dispose(); }
}

export function castRoot(renderer: THREE.WebGPURenderer, scene: THREE.Scene, root: THREE.Object3D) {
  const r: N = renderer, sc: N = scene, mat: N = new THREE.NodeMaterial();
  mat.colorNode = vec4(0, 0, 0, 1); mat.isShadowPassMaterial = true; mat.name = 'ShadowMaterial'; mat.blending = THREE.NoBlending; mat.fog = false;
  const only = (o: N, s: N, cam: N, geo: N, m: N, grp: N, ln: N, cc: N, pid: N) => { if (o.castShadow && o.parent === root) r.renderObject(o, s, cam, geo, m, grp, ln, cc, pid); };
  return (v: CastView) => {
    const over = sc.overrideMaterial, name = sc.name, auto = sc.matrixWorldAutoUpdate, bg = sc.background;
    sc.overrideMaterial = mat; sc.name = 'Shadow Map / gllight'; sc.matrixWorldAutoUpdate = false; sc.background = null;
    r.setRenderObjectFunction(only);
    try { r.render(sc, v.camera); } finally {
      sc.overrideMaterial = over; sc.name = name; sc.matrixWorldAutoUpdate = auto; sc.background = bg;
    }
  };
}
