import * as THREE from 'three/webgpu';
import { redoWhenExact } from '../../../core/held-uploads.ts';
import type { Soft } from '../sun.ts';
import { keepsFixed, nearShade, spread } from './gpu-sunf3-near.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, dot, normalize, smoothstep, step, type N } from '../tsl.ts';

const STILL = /^(building|roofwork|balcony|landmark|hero|nature|world[.:]|waterside|signage|dressing|transit:(stops|kiosk)|home:|env\.|streetlife|peek|interior|benches|decals)/;
const LOOSE = /^world\.loose/;

export const SLACK = [0.2, 0.25, 0.2, 0.15, 0.12];
const AGE = [90, 120, 180, 300, 600];
const SOON = [6, 15, 30, 60, 150], REFILL = [20, 40, 80, 150, 300];
const TURNED = Math.cos((0.5 * Math.PI) / 180), DRIFTED = Math.cos((0.25 * Math.PI) / 180);
const LAGGED = Math.cos((2 * Math.PI) / 180);
const BAND = 0.15;
const SPARE = 2, FADE = 24;
const SHARE = 0.18, LONGEST = 48, EASED = 2;
const LIVE = [10, 28, 110], LIVE_EVERY = [1, 1, 4];
const NEAR = 2;
const BIAS = 3 / 65535;
const ROWS = 5;

export const layersFor = (n: number) => n + SPARE + LIVE.length;

const AUTHORED = /^authored:/;
const known = new WeakMap<THREE.Object3D, { name: string; still: boolean }>();
export function still(root: THREE.Object3D) {
  let k = known.get(root);
  if (!k || k.name !== root.name) known.set(root, (k = { name: root.name, still: (STILL.test(root.name) || AUTHORED.test(root.name)) && !LOOSE.test(root.name) }));
  return k.still;
}
const live = (root: THREE.Object3D) => !still(root);

interface Page { pos: THREE.Vector3; fwd: THREE.Vector3; dir: THREE.Vector3; r: number; age: number; valid: boolean; spread: number; layer: number; old: number; fade: number; span: number; since: number; sig: number; refill: number; stale: number; centre: THREE.Vector3 }

export interface CasterSplit {
  only: ((root: THREE.Object3D) => boolean) | null;
  each?(only: (root: THREE.Object3D) => boolean, f: (o: THREE.Object3D) => void): boolean;
}

function fill(o: N): number {
  const g = o.geometry, a = g.attributes, at = a.iA ?? a.position;
  return (at ? (at.data ? at.data.version : at.version) : 0) * 131 + (o.instanceMatrix ? o.instanceMatrix.version * 17 + o.count : 0) + (g.index ? g.index.version * 7 : 0);
}

const CARRIED = ['cells', 'triangles', 'residentCells', 'residentTriangles', 'groups', 'states'];

export function carried(hook: { stats?: () => Record<string, number> } | undefined = (globalThis as N).__scenery): number {
  const s = hook?.stats?.();
  if (!s) return 0;
  let v = 1;
  for (let i = 0; i < CARRIED.length; i++) v = (v * 31 + (s[CARRIED[i]] || 0)) % 1e12;
  return v;
}

export class ShadowPages {
  private cs: N;
  private soft: Soft;
  private n: number;
  private size: number;
  private map: N;
  private cmp: N;
  private rows: THREE.Vector4[];
  private arr: N;
  private pages: Page[];
  private spare: number[] = [];
  private lives = LIVE.map(() => ({ cam: new THREE.OrthographicCamera(), mat: new THREE.Matrix4(), fr: new THREE.Frustum(), sig: NaN, at: new THREE.Vector3(), on: false }));
  private dir = new THREE.Vector3();
  private pos = new THREE.Vector3();
  private fwd = new THREE.Vector3();
  private c = new THREE.Vector3();
  private up = new THREE.Vector3();
  private o = new THREE.Vector3();
  private orient = new THREE.Matrix4();
  private toLight = new THREE.Matrix4();
  private spread = 0;
  private coarse = false;
  private must: boolean[] = [];
  private sigs: number[];
  private fills: number[];
  private tick = 0;
  private angle = 0.0065;
  private strength: N;
  private split: CasterSplit;
  private liveSig = 0;
  private liveN = 0;
  moved: { stale(): void } | null = null;
  private depth: N;
  private box = new THREE.Box3();
  private to = new THREE.Vector3();
  readonly stats = { pages: 0, live: 0, frames: 0, fades: 0, changed: 0, rested: 0 };

  constructor(cs: N, soft: Soft, layers: { shadowMap: N; depthTexture: N }, split: CasterSplit) {
    this.cs = cs; this.soft = soft; this.n = cs.splits.length; this.size = cs.mapSize.x; this.map = layers.shadowMap; this.split = split;
    this.depth = layers.depthTexture;
    this.cmp = T.texture(layers.depthTexture);
    this.strength = cs.strength;
    const slots = 2 * this.n + LIVE.length;
    this.rows = Array.from({ length: slots * ROWS }, () => new THREE.Vector4());
    for (let i = 0; i < slots; i++) this.off(i);
    this.arr = T.uniformArray(this.rows, 'vec4').setGroup(T.renderGroup);
    this.pages = cs.splits.map((_: number, i: number) => ({ pos: new THREE.Vector3(), fwd: new THREE.Vector3(), dir: new THREE.Vector3(), r: 1, age: 0, valid: false, spread: 0, layer: i, old: -1, fade: 0, span: FADE, since: 0, sig: 0, refill: 0, stale: 0, centre: new THREE.Vector3() }));
    for (let i = 0; i < SPARE; i++) this.spare.push(this.n + i);
    this.sigs = cs.splits.map(() => 0); this.fills = cs.splits.map(() => 0);
  }

  soften(a: number) { this.angle = a; }

  private R(slot: number, k: number) { return this.rows[slot * ROWS + k]; }
  private off(i: number) {
    this.R(i, 0).set(0, 0, 0, 2); this.R(i, 1).set(0, 0, 0, 2); this.R(i, 2).set(0, 0, 0, 0); this.R(i, 3).set(-1e9, 1, 1, 0); this.R(i, 4).set(-2e9, 0, 0, 0);
  }

  private place(slot: number, layer: number, cam: N, m: THREE.Matrix4, f: THREE.Frustum, near: number, far: number, k2: number, slack: number, reach: number, gap: number) {
    const mid = Math.min(far, 0.5 * (far + near) * (1 + k2));
    const r = Math.ceil(Math.sqrt(Math.max((far - mid) ** 2 + far * far * k2, (mid - near) ** 2 + near * near * k2)) * (1 + slack + 0.03) * 4) / 4;
    const texel = (2 * r) / this.size;
    this.c.set(0, 0, -mid).applyMatrix4(this.toLight);
    this.c.x = Math.round(this.c.x / texel) * texel;
    this.c.y = Math.round(this.c.y / texel) * texel;
    this.c.z = Math.ceil((this.c.z + r + reach) / 8) * 8;
    this.c.applyMatrix4(this.orient);
    cam.position.copy(this.c);
    cam.quaternion.setFromRotationMatrix(this.orient);
    cam.left = cam.bottom = -r; cam.right = cam.top = r;
    cam.near = 0.5; cam.far = 2 * r + reach + 8.5;
    cam.coordinateSystem = this.cs.camera.coordinateSystem;
    cam._reversedDepth = false;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.cs._updateMatrix(cam, m, f);
    const e = m.elements, range = cam.far - cam.near;
    this.R(slot, 0).set(e[0], e[4], e[8], e[12]);
    this.R(slot, 1).set(-e[1], -e[5], -e[9], 1 - e[13]);
    this.R(slot, 2).set(e[2], e[6], e[10], e[14]);
    this.R(slot, 3).set(far, texel, 1 / range, layer);
    const width = Math.min(2.5, Math.max(0.8, (this.angle * gap) / texel));
    const follows = slot < NEAR || slot === 2 * this.n;
    this.R(slot, 4).set(far - (far - near) * BAND, width / this.size, 0, follows ? spread(this.angle, range, texel) : 0);
    return r;
  }

  private aim(dir: THREE.Vector3, camera: THREE.Camera) {
    const steep = Math.abs(dir.y) > 0.99;
    this.up.set(0, steep ? 0 : 1, steep ? 1 : 0);
    this.orient.lookAt(this.o, dir, this.up);
    this.toLight.copy(this.orient).transpose().multiply(camera.matrixWorld);
  }

  redraw(i: number) { if (this.pages[i]) this.pages[i].valid = false; }

  private settle(i: number) {
    const p = this.pages[i];
    if (p.old < 0) return;
    this.spare.push(p.old); p.old = -1; p.fade = 0;
    this.R(i, 4).z = 0;
  }

  private watch = (o: N) => {
    if (!o.castShadow || !o.visible) return;
    const g = o.geometry, e = o.matrixWorld.elements;
    const s = (o.id * 7919 + g.id * 31 + Math.round((e[12] + e[13] * 3 + e[14] * 7) * 10)) % 1000003, f = fill(o);
    const b = o.frustumCulled ? o.boundingSphere ?? g.boundingSphere : null;
    if (!b) { for (let i = 0; i < this.n; i++) this.fills[i] += s + f; return; }
    const c = b.center, x = e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], z = e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14];
    for (let i = 0; i < this.n; i++) {
      const p = this.pages[i], q = p.centre, d = p.r * 0.8 + b.radius;
      if (b.radius < this.soft.cull[i]) continue;
      if (Math.abs(x - q.x) < d && Math.abs(z - q.z) < d) { this.sigs[i] += s; this.fills[i] += f; }
    }
  };
  private scan() {
    this.sigs.fill(0); this.fills.fill(carried());
    return !!this.split.each?.(still, this.watch);
  }

  private stir = (o: N) => {
    if (!o.castShadow || !o.visible || this.liveN < 0) return;
    if (o.geometry.isInstancedBufferGeometry || o.isInstancedMesh || o.isSkinnedMesh) { this.liveN = -1; return; }
    this.liveN++;
    const e = o.matrixWorld.elements;
    this.liveSig += e[12] * 3.1 + e[13] * 5.3 + e[14] * 7.7 + e[0] + e[6];
  };

  render(frame: N, light: THREE.Light, draw: (i: number, cam: THREE.Camera) => void) {
    const cs = this.cs, S = this.soft, { renderer, scene, camera } = frame, n = this.n;
    this.tick++; this.stats.frames++;
    this.dir.setFromMatrixPosition(light.matrixWorld).negate().normalize();
    this.pos.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.fwd);
    this.aim(this.dir, camera);
    const e = camera.projectionMatrix.elements, view = 1 / (e[0] * e[0]) + 1 / (e[5] * e[5]);
    if (view > this.spread + 1e-6 || view < this.spread * 0.6) this.spread = 1.1 ** Math.ceil(Math.log(view * 1.0005) / Math.log(1.1));
    const k2 = this.spread, all = cs.dirty || cs.eager || this.coarse !== cs.coarse;
    if (this.coarse !== cs.coarse) { this.coarse = cs.coarse; for (const p of this.pages) p.valid = false; }
    cs.dirty = false;
    const name = scene.name;
    scene.name = 'Shadow Map / env.sun';
    renderer.autoClear = true;

    const seen = this.tick % 6 === 0 && this.scan();
    let pick = -1, worst = 0;
    const must = this.must;
    for (let i = 0; i < n; i++) {
      const p = this.pages[i];
      must[i] = false;
      if (this.coarse && i !== cs.indoor) {
        if (this.R(i, 3).x > -1e8 && this.R(i, 3).x < 1e8) { this.settle(i); this.off(i); S.rows.off(i); }
        if (i > cs.indoor) this.R(i, 3).x = 1e9;
        cs.data[i].set(1e10, 1e10, 1e10, 1); cs.due[i] = false;
        continue;
      }
      p.age++; p.since++;
      if (p.old >= 0) { if (++p.fade >= p.span) this.settle(i); else this.R(i, 4).z = 1 - p.fade / p.span; }
      if (seen) p.stale = this.sigs[i] !== p.sig ? 2 : this.fills[i] !== p.refill ? 1 : 0;
      const far = cs.splits[i];
      const moved = (p.pos.distanceTo(this.pos) + Math.sqrt(Math.max(0, 1 - p.fwd.dot(this.fwd))) * 1.4 * far) / (p.r * SLACK[i]);
      const turned = p.dir.dot(this.dir);
      if (all || !p.valid || moved > 0.9 || p.spread !== k2 || turned < 0.995) { must[i] = true; continue; }
      const turn = turned < TURNED && this.spare.length > 0 && p.old < 0 ? 1.6 - i * 0.1 : 0;
      const fresh = p.stale && p.age >= (p.stale === 2 ? SOON[i] : REFILL[i]) ? 1.4 - i * 0.05 : 0;
      let aged = p.age / (AGE[i] * cs.lazy);
      if (i < EASED && aged < 3 && turned < 1 - 1e-9 && (turned >= DRIFTED || !this.spare.length)) aged = 0;
      const urge = p.old >= 0 ? 0 : Math.max(moved / 0.6, aged, turn, fresh);
      if (urge >= 1 && urge > worst) { worst = urge; pick = i; }
    }
    this.split.only = still;
    try {
      let drew = false;
      for (let i = 0; i < n; i++) {
        cs.due[i] = must[i] || i === pick;
        if (!cs.due[i]) continue;
        const p = this.pages[i], far = cs.splits[i], cam = cs.cams[i];
        const near = i === 0 || this.coarse ? 0.1 : cs.splits[i - 1] * (1 - BAND);
        this.settle(i);
        const turned = p.dir.dot(this.dir);
        let dir = this.dir;
        if (!must[i] && turned < DRIFTED && this.spare.length) {
          for (let k = 0; k < ROWS; k++) this.R(n + i, k).copy(this.R(i, k));
          const spare = this.spare.pop()!;
          if (this.copy(renderer, p.layer, spare)) { p.old = spare; this.R(n + i, 3).w = spare; } else { p.old = p.layer; p.layer = spare; }
          p.fade = 0; p.span = i < EASED ? Math.min(LONGEST, Math.max(FADE, Math.round(p.since * SHARE))) : FADE;
          this.stats.fades++;
        } else if (!all && p.valid && turned >= LAGGED) dir = p.dir;
        if (dir === this.dir) p.since = 0;
        this.aim(dir, camera);
        if (p.stale && !must[i]) this.stats.changed++;
        p.r = this.place(i, p.layer, cam, cs.mats[i], cs.frusta[i], near, far, k2, SLACK[i], S.reach[i], 12);
        if (p.old >= 0) this.R(i, 4).z = 1;
        if (i === n - 1 || this.coarse) this.R(i, 4).x = this.coarse ? far * 2 : far * 0.77;
        p.pos.copy(this.pos); p.fwd.copy(this.fwd); p.dir.copy(dir); p.age = 0; p.valid = true; p.spread = k2; p.stale = 0;
        p.centre.set(0, 0, -Math.min(far, far * 0.5 * (1 + k2))).applyMatrix4(camera.matrixWorld);
        cs.data[i].set(i === 0 || this.coarse ? -1e10 : near, far, far, (2 * p.r) / this.size);
        cs.sole[i] = far * (1 - BAND);
        S.rows.place(i, cs.mats[i], cam); S.rows.span(i, far, far);
        renderer.setRenderTarget(this.map, p.layer);
        if (S.around) S.around(i, () => draw(i, cam)); else draw(i, cam);
        redoWhenExact(() => this.redraw(i));
        this.stats.pages++;
        drew = true;
      }
      if (drew && this.scan()) for (let i = 0; i < n; i++) if (cs.due[i]) { this.pages[i].sig = this.sigs[i]; this.pages[i].refill = this.fills[i]; }

      if (drew) this.aim(this.dir, camera);
      this.split.only = live;
      this.liveSig = this.liveN = 0;
      const listed = !this.coarse && !!this.split.each?.(live, this.stir);
      for (let j = 0; j < LIVE.length; j++) {
        const L = this.lives[j], slot = 2 * n + j, layer = n + SPARE + j;
        if (this.coarse || (listed && !this.liveN)) { this.off(slot); L.on = false; continue; }
        const rest = listed && this.liveN > 0 && L.on && L.sig === this.liveSig && L.at.distanceToSquared(this.pos) < 1 && !all;
        if (rest) { this.stats.rested++; continue; }
        if (L.on && !all && (this.tick + j) % LIVE_EVERY[j] !== 0) continue;
        const far = LIVE[j];
        this.place(slot, layer, L.cam, L.mat, L.fr, j ? LIVE[j - 1] * 0.8 : 0.1, far, k2, j ? 0.08 : 0, 30, 6);
        this.R(slot, 4).x = far * 0.8;
        L.sig = this.liveSig; L.at.copy(this.pos); L.on = true;
        renderer.setRenderTarget(this.map, layer);
        draw(-1, L.cam);
        this.stats.live++;
      }
    } finally { this.split.only = null; scene.name = name; this.moved?.stale(); }
  }

  private copy(renderer: N, from: number, to: number): boolean {
    const be = renderer.backend, gpu = be?.get?.(this.depth)?.texture;
    if (!gpu || (gpu.usage & 3) !== 3 || typeof be.copyTextureToTexture !== 'function') return false;
    this.box.min.set(0, 0, from); this.box.max.set(this.size, this.size, from + 1);
    be.copyTextureToTexture(this.depth, this.depth, this.box, this.to.set(0, 0, to));
    return true;
  }

  private row(i: N, k: number): N { return this.arr.element(typeof i === 'number' ? T.int(i * ROWS + k) : i.mul(T.int(ROWS)).add(T.int(k))); }

  private coord(i: N, p: N): N {
    const A = this.row(i, 0), B = this.row(i, 1), C = this.row(i, 2);
    return vec3(dot(A.xyz, p).add(A.w), dot(B.xyz, p).add(B.w), dot(C.xyz, p).add(C.w));
  }

  private tap(st: N, i: N, z: N): N { return this.cmp.sample(st).depth(i).compare(z); }

  build(b: N, needed?: N): N {
    const m = b.material, model = b.context.lightingModel, n = this.n;
    const leaf = !!(m.leaf?.isNode || m.receivedShadowPositionNode || !(model instanceof THREE.PhysicalLightingModel));
    const follows = !leaf && !keepsFixed(b.object, b.geometry);
    const depth = T.positionView.z.negate().toVar();
    const out = float(1).toVar('shadowValue');
    let pick: N = float(0);
    for (let i = 0; i < n; i++) pick = pick.add(step(this.row(i, 3).x, depth));
    const first = T.int(pick).toVar();
    const here = first.lessThan(n);
    If(needed ? here.and(needed) : here, () => {
      const pos = vec3(T.shadowPositionWorld).toVar();
      const g = leaf ? null : vec3(T.normalWorldGeometry).toVar();
      const W = normalize(this.row(first, 2).xyz).toVar();
      const f = g ? dot(g, W).negate().toVar() : null;
      const side = g ? g.mul(T.sign(f).mul(f.mul(f).oneMinus().mul(1.2).add(0.4))).toVar() : null;
      const face = follows ? g.mul(T.sign(f)).toVar() : null;
      const E0 = this.row(first, 4).toVar();
      const hand = smoothstep(E0.x, this.row(first, 3).x, depth).toVar();
      const next = min(first.add(T.int(1)), T.int(n - 1));
      const more = first.lessThan(n - 1).and(this.row(next, 3).x.lessThan(1e8)).toVar();
      const two = hand.greaterThan(0).and(more).toVar();
      const old1 = this.row(next, 4).z.toVar();
      let beyond: N = step(this.row(2 * n, 3).x, depth);
      for (let j = 1; j < LIVE.length - 1; j++) beyond = beyond.add(step(this.row(2 * n + j, 3).x, depth));
      const mover = T.int(beyond).add(T.int(2 * n)).toVar();
      const reach = this.row(mover, 3).x.toVar();
      const bit = (c: N, v: number): N => c.select(T.int(v), T.int(0));
      const owed = T.uint(bit(E0.z.greaterThan(0), 2).add(bit(two, 4)).add(bit(two.and(old1.greaterThan(0)), 8)).add(bit(depth.lessThan(reach), 16)).add(T.int(1))).toVar();
      const s = float(more.select(float(0), hand)).toVar();
      Loop(owed.notEqual(T.uint(0)), () => {
        const k = T.int(T.countTrailingZeros(owed)).toVar();
        owed.assign(owed.bitAnd(owed.sub(T.uint(1))));
        const isMover = k.equal(4).toVar(), pg = k.shiftRight(T.int(1)).toVar(), out1 = k.bitAnd(T.int(1)).toVar();
        const page = first.add(pg).toVar();
        const slot = isMover.select(mover, page.add(out1.mul(T.int(n)))).toVar();
        const D = this.row(slot, 3).toVar(), E = this.row(slot, 4).toVar();
        const l = T.int(D.w).toVar();
        const fixed = (): N => {
          let p: N = pos.sub(W.mul(D.y.mul(leaf ? 1.5 : 0.8).add(leaf ? 0.12 : 0)));
          if (side) p = p.add(side.mul(D.y));
          const c = this.coord(slot, p.toVar()).toVar(), z = c.z.sub(BIAS).toVar();
          const r = (leaf ? max(E.y.mul(1.6), 1.6 / this.size) : E.y).toVar();
          const o1 = vec2(r, r.mul(0.4)).toVar(), o2 = vec2(r.mul(-0.4), r).toVar();
          return this.tap(c.xy.add(o1), l, z).add(this.tap(c.xy.sub(o1), l, z)).add(this.tap(c.xy.add(o2), l, z)).add(this.tap(c.xy.sub(o2), l, z)).mul(0.25);
        };
        let v: N;
        if (!follows) v = fixed().toVar();
        else {
          v = float(1).toVar();
          If(E.w.greaterThan(0), () => {
            const p = pos.sub(W.mul(D.y.mul(0.4))).add(side.mul(D.y.mul(0.6))).toVar();
            const A = this.row(slot, 0).toVar(), B = this.row(slot, 1).toVar(), C = this.row(slot, 2).toVar();
            const st = vec2(dot(A.xyz, p).add(A.w), dot(B.xyz, p).add(B.w)).toVar();
            const perTexel = D.y.mul(D.z).toVar(), span = D.y.mul(this.size).toVar();
            const z = dot(C.xyz, p).add(C.w).sub(BIAS).toVar();
            const slope = vec2(dot(A.xyz, face), dot(B.xyz, face)).mul(span).div(max(T.abs(f), 0.02)).clamp(-6, 6).mul(span.mul(D.z)).toVar();
            v.assign(nearShade(this.cmp, this.size, st, z, l, E.w, slope, perTexel));
          }).Else(() => { v.assign(fixed()); });
        }
        If(isMover, () => {
          s.mulAssign(mix(v, float(1), smoothstep(LIVE[LIVE.length - 1] * 0.8, LIVE[LIVE.length - 1], depth)));
        }).Else(() => {
          const old = this.row(page, 4).z.toVar(), f = float(pg);
          s.addAssign(v.mul(mix(hand.oneMinus(), hand, f)).mul(mix(old.oneMinus(), old, float(out1))));
        });
      });
      out.assign(s);
    });
    return mix(1, out, this.strength);
  }

  vis(p: N): N {
    return Fn((b: N) => {
      const q = vec3(p).toVar(), pick = vec4(0, 0, 0, -1).toVar();
      for (let i = this.n - 1; i >= 0; i--) {
        const c = this.coord(i, q).toVar(), D = this.row(i, 3), e = T.abs(c.xy.sub(0.5));
        const inside = max(e.x, e.y).lessThan(0.495).and(c.z.lessThan(1));
        pick.assign(inside.select(vec4(c.xy, max(c.z.sub(D.y.mul(D.z).mul(1.5).add(3 / 65535)), 0), D.w), pick));
      }
      const layer = T.int(max(pick.w, 0).add(0.5));
      const v = b.shaderStage === 'fragment' ? this.tap(pick.xy, layer, pick.z)
        : step(pick.z, this.cmp.load(T.ivec2(min(max(pick.xy.mul(this.size), vec2(0)), vec2(this.size - 1)))).depth(layer));
      return mix(1, v, step(0, pick.w));
    })();
  }
}
