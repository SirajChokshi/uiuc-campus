import * as THREE from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { SunLightNode } from 'three/addons/lights/SunLightNode.js';
import { SunLightShadow } from 'three/addons/lights/SunLightShadow.js';
import { SunShadowNode } from 'three/addons/lights/SunShadowNode.js';
import { redoWhenExact } from '../../core/held-uploads.ts';
import { shadowFloor, type Floor } from '../../core/shadow-reach.ts';
import { endsBefore, leastShadow } from './shadow-cover.ts';
import { T, If, float, vec2, vec3, vec4, mix, max, saturate, smoothstep, uf, type N } from './tsl.ts';

const FADE = 0.1;
const CASTER_REACH = 220;
const EVERY = [1, 2, 8, 16];
const MIN_RADIUS = [0, 0.6, 3.2, 6];
const SLACK = 0.06;

export interface Soft {
  splits: number[];
  fade: number;
  every: number[];
  slack: number[];
  cull: number[];
  reach: number[];
  pad: number;
  rows: { place(i: number, m: THREE.Matrix4, cam: THREE.OrthographicCamera): void; span(i: number, end: number, fade: number): void; off(i: number): void };
  build(b: N, needed?: N): N;
  map: { shadowMap: N; depthTexture: N };
  around?(i: number, draw: () => void): void;
  pages?: { render(frame: N, light: THREE.Light, draw: (i: number, cam: THREE.Camera) => void): void; redraw(i: number): void };
}

function stagger(every: number[]): number[] {
  const load = new Array<number>(1680).fill(0);
  return every.map((e, i) => {
    if (e <= 1) return 0;
    let best = 0, least = Infinity;
    for (let p = 0; p < e; p++) {
      let cost = 0;
      for (let t = p; t < load.length; t += e) cost += load[t] * load[t];
      if (cost < least) { least = cost; best = p; }
    }
    for (let t = best; t < load.length; t += e) load[t] += i + 1;
    return best;
  });
}

const EARLY = 2;

interface Slot { pos: THREE.Vector3; fwd: THREE.Vector3; dir: THREE.Vector3; radius: number; fov: number; valid: boolean; early: boolean }

class Cascades extends SunLightShadow {
  readonly splits: number[];
  readonly strength = uf(1);
  readonly mats: THREE.Matrix4[];
  readonly cams: THREE.OrthographicCamera[];
  readonly frusta: THREE.Frustum[];
  readonly data: THREE.Vector4[];
  eager = false;
  lazy = 1;
  coarse = false;
  moonOnly = false;
  dirty = true;
  private wasCoarse = false;
  readonly due: boolean[];
  private slots: Slot[];
  private tick = 0;
  private orient = new THREE.Matrix4();
  private toLight = new THREE.Matrix4();
  private dir = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private c = new THREE.Vector3();
  private up = new THREE.Vector3();
  private o = new THREE.Vector3();
  soft: Soft | null = null;
  private spread = 0;
  readonly sole: number[] = [];
  private cycle: number[] = [];
  private phase: number[] = [];

  refine(soft: Soft) {
    this.soft = soft;
    this.splits.splice(0, this.splits.length, ...soft.splits);
    this.sole.splice(0, this.sole.length, ...soft.splits.map(() => 0));
    while (this.cams.length < soft.splits.length) {
      this.cams.push(new THREE.OrthographicCamera()); this.frusta.push(new THREE.Frustum()); this.mats.push(new THREE.Matrix4());
      this.data.push(new THREE.Vector4()); this.due.push(true);
      this.slots.push({ pos: new THREE.Vector3(), fwd: new THREE.Vector3(), dir: new THREE.Vector3(), radius: 1, fov: 0, valid: false, early: false });
    }
    this.camera.far = soft.splits[soft.splits.length - 1];
    this.dirty = true;
  }

  get indoor() { return this.soft ? Math.max(0, this.splits.length - 2) : this.splits.length - 1; }

  constructor(splits: number[], size: number) {
    super();
    this.splits = splits;
    this.mapSize.set(size, size);
    this.camera.far = splits[splits.length - 1];
    this.cams = splits.map(() => new THREE.OrthographicCamera());
    this.frusta = splits.map(() => new THREE.Frustum());
    this.mats = splits.map(() => new THREE.Matrix4());
    this.data = splits.map(() => new THREE.Vector4());
    this.due = splits.map(() => true);
    this.slots = splits.map(() => ({ pos: new THREE.Vector3(), fwd: new THREE.Vector3(), dir: new THREE.Vector3(), radius: 1, fov: 0, valid: false, early: false }));
  }

  redraw(i: number) { if (this.slots[i]) this.slots[i].valid = false; this.soft?.pages?.redraw(i); }

  schedule(light: THREE.Light, view: THREE.Camera) {
    const cam = view as THREE.PerspectiveCamera, res = this.mapSize.x;
    this.dir.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    this.pos.setFromMatrixPosition(cam.matrixWorld);
    cam.getWorldDirection(this.fwd);
    const steep = Math.abs(this.dir.y) > 0.99;
    this.up.set(0, steep ? 0 : 1, steep ? 1 : 0);
    this.orient.lookAt(this.o, this.dir, this.up);
    this.toLight.copy(this.orient).transpose().multiply(cam.matrixWorld);
    const e = cam.projectionMatrix.elements, k2 = 1 / (e[0] * e[0]) + 1 / (e[5] * e[5]);
    this.tick++;
    if (this.coarse !== this.wasCoarse) { this.wasCoarse = this.coarse; this.dirty = true; }
    if (this.soft) { this.refined(this.soft, cam, k2); return; }
    let near = cam.near;
    this.splits.forEach((far, i) => {
      const fade = far - (far - near) * FADE, slot = this.slots[i];
      if (this.coarse && i < this.splits.length - 1) { this.due[i] = false; slot.valid = false; this.data[i].set(1e10, 1e10, 1e10, 1); return; }
      const every = this.coarse ? 24 : this.eager ? 1 : Math.round(EVERY[Math.min(i, 3)] * (i === 0 ? 1 : this.lazy));
      const moved = slot.pos.distanceTo(this.pos) + (1 - slot.fwd.dot(this.fwd)) ** 0.5 * 1.4 * far;
      const stale = !slot.valid || this.dirty || every <= 1 || moved > slot.radius * SLACK * 0.8 || slot.fov !== e[5] || slot.dir.dot(this.dir) < 0.9998;
      this.due[i] = stale || ((this.tick + i) % every === 0);
      this.data[i].set(i === 0 || this.coarse ? -1e10 : near, far, fade, this.data[i].w);
      if (this.due[i]) {
        const mid = Math.min(far, 0.5 * (far + near) * (1 + k2));
        const r = Math.ceil(Math.sqrt((far - mid) ** 2 + far * far * k2) * (i ? 1 + SLACK : 1) * 4) / 4;
        const texel = (2 * r) / res;
        this.data[i].w = texel;
        Object.assign(slot, { radius: r, fov: e[5], valid: true });
        slot.pos.copy(this.pos); slot.fwd.copy(this.fwd); slot.dir.copy(this.dir);
        this.c.set(0, 0, -mid).applyMatrix4(this.toLight);
        this.c.x = Math.round(this.c.x / texel) * texel;
        this.c.y = Math.round(this.c.y / texel) * texel;
        this.c.z += r + CASTER_REACH;
        this.c.applyMatrix4(this.orient);
        const sc = this.cams[i] as N;
        sc.position.copy(this.c);
        sc.quaternion.setFromRotationMatrix(this.orient);
        sc.left = sc.bottom = -r; sc.right = sc.top = r;
        sc.near = 0.5; sc.far = 2 * r + CASTER_REACH;
        sc.coordinateSystem = this.camera.coordinateSystem;
        sc._reversedDepth = this.camera.reversedDepth;
        sc.updateProjectionMatrix();
        sc.updateMatrixWorld();
        (this as N)._updateMatrix(sc, this.mats[i], this.frusta[i]);
      }
      near = fade;
    });
    this.dirty = false;
  }

  private on(i: number, t: number) { const e = this.cycle[i]; return e > 1 && (t + e - this.phase[i]) % e === 0; }
  private taken(i: number, t: number) { for (let j = 1; j < i; j++) if (this.on(j, t)) return true; return false; }
  private ahead(i: number) {
    if (this.slots[i].early) return false;
    for (let d = 1; d <= EARLY; d++) {
      const hit = this.taken(i, this.tick + d);
      if (this.on(i, this.tick + d)) return hit;
      if (!hit) return false;
    }
    return false;
  }

  private refined(S: Soft, cam: THREE.PerspectiveCamera, view: number) {
    const res = this.mapSize.x, n = this.splits.length;
    if (view > this.spread + 1e-6 || view < this.spread * 0.6 || (this.dirty && view < this.spread * 0.88)) this.spread = 1.1 ** Math.ceil(Math.log(view * 1.0005) / Math.log(1.1));
    const k2 = this.spread;
    let near = Math.max(cam.near, 0.1), busy = false;
    let recycled = this.cycle.length !== n;
    this.cycle.length = n;
    for (let i = 0; i < n; i++) {
      const e = this.coarse ? 24 : this.eager ? 1 : i === 0 ? 1 : Math.min(16, Math.round(S.every[i] * this.lazy));
      if (this.cycle[i] !== e) { this.cycle[i] = e; recycled = true; }
    }
    if (recycled) { this.phase = stagger(this.cycle); for (const s of this.slots) s.early = false; }
    for (let i = 0; i < n; i++) {
      const far = this.splits[i], fade = far - (far - near) * (i === n - 1 ? 0.3 : S.fade), slot = this.slots[i], slack = S.slack[i];
      this.sole[i] = fade;
      if (this.coarse && i !== this.indoor) { this.due[i] = false; slot.valid = false; this.data[i].set(1e10, 1e10, 1e10, 1); S.rows.off(i); continue; }
      const every = this.cycle[i];
      const moved = slot.pos.distanceTo(this.pos) + (1 - slot.fwd.dot(this.fwd)) ** 0.5 * 1.4 * far;
      const turn = this.on(i, this.tick);
      const early = !busy && !this.coarse && every >= 2 * EARLY && this.ahead(i);
      const stale = !slot.valid || this.dirty || every <= 1 || moved > slot.radius * slack * 0.8 || slot.fov !== k2 || slot.dir.dot(this.dir) < 0.9998;
      this.due[i] = stale || early || (turn && !slot.early);
      slot.early = early || (slot.early && !turn);
      if (this.due[i] && every > 1) busy = true;
      this.data[i].set(i === 0 || this.coarse ? -1e10 : near, far, fade, this.data[i].w);
      if (this.due[i]) {
        const mid = Math.min(far, 0.5 * (far + near) * (1 + k2));
        const r = Math.ceil(Math.sqrt(Math.max((far - mid) ** 2 + far * far * k2, (mid - near) ** 2 + near * near * k2)) * (1 + slack + S.pad) * 4) / 4;
        const texel = (2 * r) / res;
        this.data[i].w = texel;
        Object.assign(slot, { radius: r, fov: k2, valid: true });
        slot.pos.copy(this.pos); slot.fwd.copy(this.fwd); slot.dir.copy(this.dir);
        this.c.set(0, 0, -mid).applyMatrix4(this.toLight);
        this.c.x = Math.round(this.c.x / texel) * texel;
        this.c.y = Math.round(this.c.y / texel) * texel;
        this.c.z = Math.ceil((this.c.z + r + S.reach[i]) / 8) * 8;
        this.c.applyMatrix4(this.orient);
        const sc = this.cams[i] as N;
        sc.position.copy(this.c);
        sc.quaternion.setFromRotationMatrix(this.orient);
        sc.left = sc.bottom = -r; sc.right = sc.top = r;
        sc.near = 0.5; sc.far = 2 * r + S.reach[i] + 8.5;
        sc.coordinateSystem = this.camera.coordinateSystem;
        sc._reversedDepth = this.camera.reversedDepth;
        sc.updateProjectionMatrix();
        sc.updateMatrixWorld();
        (this as N)._updateMatrix(sc, this.mats[i], this.frusta[i]);
        S.rows.place(i, this.mats[i], sc);
      }
      S.rows.span(i, far, fade);
      near = fade;
    }
    this.dirty = false;
  }
}

const TAPS: [number, number][] = [[-0.7, -0.3], [0.3, -0.7], [0.7, 0.3], [-0.3, 0.7]];

interface Kind { r: number; person: boolean; free: boolean; inst: boolean }

function classify(o: N, geo: N): Kind {
  let person = !!o.isSkinnedMesh;
  for (let p = o; p && !person; p = p.parent) person = p.name === 'character' || p.name === 'crowd';
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  const inst = !!o.isInstancedMesh;
  let r = geo.boundingSphere ? geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() : Infinity;
  if (inst) { const a = o.instanceMatrix.array; r *= Math.hypot(a[0], a[1], a[2]) || 1; }
  else if (o.isBatchedMesh || !o.frustumCulled) r = Infinity;
  return { r, person, free: !o.frustumCulled, inst };
}

class CascadeNode extends SunShadowNode {
  private pass = 0;
  private into: N = null;
  private draw = (i: number, cam: THREE.Camera) => { this.pass = i; this.into.renderer.render(this.into.scene, cam); };
  private kinds = new WeakMap<object, Kind>();
  private sph = new THREE.Sphere();
  private cull: N = null;
  private inv = new THREE.Matrix4();
  private dir = new THREE.Vector3();
  private floor: Floor | null = null;

  override setupRenderTarget(shadow: N, builder: N) {
    if (shadow.soft) return shadow.soft.map;
    const n = Math.max(2, shadow.splits.length), s = shadow.mapSize.x;
    const depthTexture = new (THREE.DepthTexture as N)(s, s, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, n);
    depthTexture.compareFunction = builder.renderer.reversedDepthBuffer ? THREE.GreaterEqualCompare : THREE.LessEqualCompare;
    depthTexture.isArrayTexture = true;
    const shadowMap = new (THREE.RenderTarget as N)(s, s, { count: 0, depth: n, useArrayDepthTexture: true });
    shadowMap.depthTexture = depthTexture;
    return { shadowMap, depthTexture } as N;
  }

  override getShadowRenderObjectFunction(renderer: N, shadow: N): N {
    if (!this.cull) {
      const base: N = super.getShadowRenderObjectFunction(renderer, shadow);
      this.cull = (o: N, scene: N, cam: N, geo: N, mat: N, grp: N, ln: N, cc: N, pid: N) => {
        if (!o.castShadow) return;
        let k = this.kinds.get(o);
        if (!k) this.kinds.set(o, (k = classify(o, geo)));
        const S: Soft | null = shadow.soft;
        if (this.pass < 0) { base(o, scene, cam, geo, mat, grp, ln, cc, pid); return; }
        if (S) {
          const i = this.pass;
          if (k.person ? S.splits[i] > 100 : k.r < S.cull[i]) return;
          if (i > 0 && !shadow.coarse && !k.free && !o.isBatchedMesh) {
            const bs = k.inst ? o.boundingSphere ?? (o.computeBoundingSphere(), o.boundingSphere) : o.boundingSphere ?? geo.boundingSphere;
            if (bs) {
              const sp = this.sph.copy(bs).applyMatrix4(o.matrixWorld);
              if (this.floor ? this.endsEarly(shadow, this.floor, i, o, geo, sp) : this.covered(shadow, i, sp.center.x, sp.center.y, sp.center.z, sp.radius)) return;
            }
          }
          base(o, scene, cam, geo, mat, grp, ln, cc, pid);
          return;
        }
        const i = this.pass, tier = shadow.coarse ? 2 : i === 0 ? 0 : shadow.splits[i - 1] >= 60 ? 2 : 1;
        if (k.person) { if (tier > 1) return; }
        else if (k.r < MIN_RADIUS[tier]) return;
        if (i > 0 && !shadow.coarse && !k.free && !o.isBatchedMesh) {
          const bs = k.inst ? o.boundingSphere ?? (o.computeBoundingSphere(), o.boundingSphere) : o.boundingSphere ?? geo.boundingSphere;
          if (bs) { const sp = this.sph.copy(bs).applyMatrix4(o.matrixWorld); if (this.covered(shadow, i, sp.center.x, sp.center.y, sp.center.z, sp.radius)) return; }
        }
        base(o, scene, cam, geo, mat, grp, ln, cc, pid);
      };
    }
    return this.cull;
  }

  private endsEarly(shadow: Cascades, floor: Floor, i: number, o: N, geo: N, sp: THREE.Sphere) {
    const S = shadow.soft!, cam = shadow.cams[i], e = this.inv.elements, d = this.dir, c = sp.center, r = sp.radius;
    const limit = shadow.sole[i - 1] - cam.top * (S.slack[i] + 0.02);
    if (-(e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14]) - r >= limit) return false;
    const b: THREE.Box3 | null = o.boundingSphere === undefined ? geo.boundingBox : null;
    if (!b || b.min.distanceTo(b.max) / 2 < geo.boundingSphere.radius - 0.05) {
      return endsBefore(e, d, floor, c.x, c.y, c.z, r, r, r, limit, Math.min(120, (2 * r + 1) / Math.max(0.12, -d.y)), cam.far);
    }
    const m = o.matrixWorld.elements, hx = (b.max.x - b.min.x) / 2, hy = (b.max.y - b.min.y) / 2, hz = (b.max.z - b.min.z) / 2;
    const x = b.min.x + hx, y = b.min.y + hy, z = b.min.z + hz;
    return endsBefore(e, d, floor,
      m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14],
      Math.abs(m[0]) * hx + Math.abs(m[4]) * hy + Math.abs(m[8]) * hz, Math.abs(m[1]) * hx + Math.abs(m[5]) * hy + Math.abs(m[9]) * hz, Math.abs(m[2]) * hx + Math.abs(m[6]) * hy + Math.abs(m[10]) * hz,
      limit, leastShadow(r, d), cam.far);
  }

  private covered(shadow: Cascades, i: number, x: number, y: number, z: number, r: number) {
    const e = this.inv.elements, d = this.dir;
    const depth = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
    const along = Math.max(0, -(e[2] * d.x + e[6] * d.y + e[10] * d.z)), reach = Math.min(40, (2 * r + 1) / Math.max(0.12, -d.y));
    if (shadow.soft) {
      const long = Math.min(120, (2 * r + 1) / Math.max(0.12, -d.y));
      return depth + r + along * long < shadow.sole[i - 1] - shadow.cams[i].top * (shadow.soft.slack[i] + 0.02);
    }
    return depth + r + along * reach < shadow.splits[i - 1] * (1 - FADE);
  }

  _setupCascades(builder: N): N {
    const self = this as N, shadow = self.shadow as Cascades, map = self.shadowMap.depthTexture;
    builder.observer.hasNode = true;
    const needed = NEEDED.get(builder.flowNodes);
    if (shadow.soft) return shadow.soft.build(builder, needed);
    const res: number = shadow.mapSize.x, zSign = builder.renderer.reversedDepthBuffer ? -1 : 1;
    const depth = T.positionView.z.negate().toVar();
    const pos = T.shadowPositionWorld.toVar(), nrm = T.normalWorldGeometry.toVar();
    const toLight = T.normalize(T.lightPosition(self.light)).toVar();
    const ndl = T.dot(nrm, toLight).toVar();
    const out = float(1).toVar('shadowValue');
    const count = shadow.splits.length;

    const slope = T.sqrt(saturate(ndl.mul(ndl).oneMinus())).toVar();
    const taps = TAPS.map(([x, y]) => vec2((x * 1.15) / res, (y * 1.15) / res));
    const facing = nrm.mul(ndl.lessThan(0).select(float(-1), float(1))).toVar();
    for (let i = count - 1; i >= 0; i--) {
      const m = T.uniform(shadow.mats[i]).setGroup(T.renderGroup);
      const c = T.uniform(shadow.data[i]).setGroup(T.renderGroup);
      const here = depth.greaterThanEqual(c.x).and(depth.lessThan(c.y));
      If(needed ? here.and(needed) : here, () => {
        const t = c.w;
        const p = pos.add(facing.mul(t.mul(slope.mul(1.1).add(0.35)))).add(toLight.mul(t.mul(0.4)));
        const q = m.mul(vec4(p, 1)).xyz.toVar();
        const R = T.transpose(T.mat3(m)).toVar();
        const rx = R.element(T.int(0)).toVar(), ry = R.element(T.int(1)).toVar(), rz = R.element(T.int(2)).toVar();
        const sx2 = T.dot(rx, rx).toVar(), sz2 = T.dot(rz, rz).toVar();
        const n = vec3(T.dot(rx, facing).div(sx2), T.dot(ry, facing).div(sx2).negate(), T.dot(rz, facing).div(sz2)).toVar();
        const lim = T.sqrt(sz2.div(sx2)).mul(5).toVar();
        const g = n.xy.mul(zSign).div(max(T.abs(n.z), 1e-3)).clamp(lim.negate(), lim).toVar();
        const st = vec2(q.x, q.y.oneMinus()).toVar();
        const set = i === count - 1 && count > 2 ? [taps[0], taps[2]] : taps;
        const s = T.add(...set.map((o) => T.texture(map, st.add(o)).depth(T.int(i)).compare(q.z.add(T.dot(g, o))))).mul(1 / set.length);
        out.assign(mix(s, out, smoothstep(c.z, c.y, depth)));
      });
    }
    return mix(1, out, shadow.strength);
  }

  override renderShadow(frame: N) {
    const self = this as N, shadow = self.shadow as Cascades, { renderer, scene, camera } = frame;
    if (shadow.soft?.pages) {
      this.inv = camera.matrixWorldInverse;
      this.floor = shadowFloor(scene);
      this.dir.setFromMatrixPosition(self.light.matrixWorld).negate().normalize();
      this.into = frame;
      shadow.soft.pages.render(frame, self.light, this.draw);
      return;
    }
    shadow.schedule(self.light, camera);
    const name = scene.name;
    scene.name = `Shadow Map / ${self.light.name}`;
    renderer.autoClear = true;
    this.inv = camera.matrixWorldInverse;
    this.floor = shadowFloor(scene);
    this.dir.setFromMatrixPosition(self.light.matrixWorld).negate().normalize();
    shadow.cams.forEach((cam, i) => {
      if (!shadow.due[i]) return;
      this.pass = i;
      renderer.setRenderTarget(self.shadowMap, i);
      if (shadow.soft?.around) shadow.soft.around(i, () => renderer.render(scene, cam));
      else renderer.render(scene, cam);
      redoWhenExact(() => shadow.redraw(i));
    });
    scene.name = name;
  }
}

const PBR = THREE.PhysicalLightingModel.prototype.direct;
const NEEDED = new WeakMap<object, N>();

function factors(color: N, from: N): N[] | null {
  if (color === from) return [];
  if (!color?.isOperatorNode || color.op !== '*') return null;
  for (const [inner, k] of [[color.aNode, color.bNode], [color.bNode, color.aNode]]) { const f = factors(inner, from); if (f) return [...f, k]; }
  return null;
}

export interface KeyGate { lit: N | null }

class KeyLightNode extends SunLightNode {
  override setup(builder: THREE.NodeBuilder) {
    const b = builder as N, self = this as N, model = b.context.lightingModel;
    const gate: KeyGate | undefined = model?.keyGate;
    if (!model || (!gate && (model.direct !== PBR || Object.hasOwn(model, 'direct')))) return super.setup(builder);
    const own = gate ? model.direct : PBR;
    model.direct = (input: N, at: N) => {
      const shaded = self.colorNode, light = shaded && shaded === self.shadowColorNode ? factors(input.lightColor, shaded) : null;
      if (!light) return own.call(model, input, at);
      let facing: N = T.normalView.dot(input.lightDirection);
      if (model.clearcoat) facing = max(facing, T.clearcoatNormalView.dot(input.lightDirection));
      const open = vec3(light.reduce((c: N, k: N) => c.mul(k), self.baseColorNode)).toVar();
      const lit = facing.greaterThan(0).and(max(max(open.r, open.g), open.b).greaterThan(gate ? 0 : 1e-4));
      NEEDED.set(at.flowNodes, (gate?.lit ? lit.and(gate.lit) : lit).toVar());
      return own.call(model, input, at);
    };
    try { return super.setup(builder); } finally { if (gate) model.direct = own; else delete model.direct; }
  }
}

export function makeSun(splits: number[], size: number) {
  SunLight.registerNode(KeyLightNode);
  const light = new SunLight(0xffffff, 3);
  light.name = 'env.sun';
  if (splits.length) {
    const shadow = new Cascades(splits, size) as Cascades & { shadowNode: N };
    light.shadow = shadow;
    shadow.shadowNode = new CascadeNode(light, shadow);
    light.castShadow = true;
    return { light, strength: shadow.strength, cascades: shadow as Cascades | null };
  }
  return { light, strength: uf(1), cascades: null as Cascades | null };
}
