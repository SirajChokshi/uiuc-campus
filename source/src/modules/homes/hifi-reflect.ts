import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Twin } from '../../core/early-twin.ts';
import { aheadOf, type OffscreenPass, type Preparation, type Preparer } from '../../core/prepare-ahead.ts';
import { uploadsOwed } from '../../core/held-uploads.ts';
import type { Ctx } from '../../core/types.ts';
import { Ahead } from './reflect-ahead.ts';
import { spare, spared as left } from './reflect-trim.ts';
import type { Pane, Vec } from './hifi-panes.ts';
import { Handover } from './rendering/handover.ts';
import { inView, REACH, type MirrorSight } from './mirror-sight.ts';

export type N = any;
export const T: N = TSL;
export const shared = (v: unknown, type?: string): N => (type ? T.uniform(v, type) : T.uniform(v)).setGroup(T.renderGroup);

export interface Tier { probe: boolean; mirror: number; lamps: number; casters: boolean }
export const TIERS: Record<string, Tier> = {
  low: { probe: false, mirror: 0, lamps: 0, casters: false },
  medium: { probe: true, mirror: 384, lamps: 3, casters: false },
  high: { probe: true, mirror: 640, lamps: 5, casters: true },
  ultra: { probe: true, mirror: 1024, lamps: 8, casters: true },
};

const blank = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };

export function outdoors(d: N): N {
  const { ambientColor: amb, lightColor: key } = skyU;
  const sky = amb.mul(2.3).add(key.mul(0.06)), ground = amb.mul(0.35).add(key.mul(0.05));
  return T.mix(T.mix(ground, sky.mul(1.15), T.smoothstep(-0.25, 0.02, d.y)), sky.mul(T.vec3(0.75, 0.85, 1.05)), T.smoothstep(0.05, 0.8, d.y));
}
const skyU: { ambientColor: N; lightColor: N } = { ambientColor: shared(new THREE.Vector3(0.2, 0.2, 0.2)), lightColor: shared(new THREE.Vector3()) };
export const skyLight = (): N => skyU.ambientColor.mul(1.6).add(skyU.lightColor.mul(0.06));

export interface Shot { at: THREE.Vector3; min: THREE.Vector3; max: THREE.Vector3; key: string }

const FRESH = 300, REMEMBERED = 3;
const PASSING = 2;

export class Reflections {
  readonly tier: Tier;
  readonly probeOn = shared(0);
  readonly probeAt = shared(new THREE.Vector3()); readonly probeMin = shared(new THREE.Vector3()); readonly probeMax = shared(new THREE.Vector3());
  private handover = new Handover(this.probeOn);
  readonly mirrorOn = shared(0);
  readonly mirrorXf = shared(new THREE.Matrix4());
  cube: N = null; flat: N = null;
  private ctx: Ctx;
  private source?: THREE.CubeRenderTarget; private pmrem?: THREE.PMREMGenerator; private filtered: N = null;
  private eye?: THREE.CubeCamera;
  private wait = ''; private since = 0; private face = -1; private job: Shot | null = null; private held = ''; private heldAt = 0; private place = '';
  private target?: THREE.RenderTarget;
  private twin: Twin | null = null; private side?: THREE.RenderTarget;
  private cam = new THREE.PerspectiveCamera();
  private dome: THREE.Mesh;
  private hidden: THREE.Object3D[] = [];
  private v = new THREE.Vector3(); private fr = new THREE.Frustum(); private m = new THREE.Matrix4(); private sph = new THREE.Sphere();
  broken = false;
  before: (() => void) | null = null;
  private prep: Ahead | null = null; private ahead: Ahead | null = null;
   
  private kept: { id: string; shot: Shot; at: number; map: THREE.RenderTarget }[] = []; private spared: THREE.Object3D[] = [];
  private need: { id: string; job: Preparation; off: THREE.Object3D[] } | null = null;
  private early: Preparer | null = null; private due: Preparation | null = null; private body: Preparation | null = null; private late = false; private rehearsed = false;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.tier = TIERS[ctx.config.quality] ?? TIERS.high;
    const { probe, mirror } = this.tier;
    const dm = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false });
    dm.colorNode = outdoors(T.normalize(T.positionWorld.sub(T.cameraPosition)));
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(300, 16, 8), dm);
    this.dome.frustumCulled = false; this.dome.renderOrder = -10; this.dome.visible = false;
    if (!ctx.config.capture) this.twin = Twin.of(ctx.renderer, (ctx.services.env as N)?.host?.post?.graph?.pass);
    if (probe) {
      const size = 256;
      this.source = new THREE.CubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, depthBuffer: !this.twin });
      if (this.twin) this.side = this.twin.target(size, size);
      this.pmrem = new THREE.PMREMGenerator(ctx.renderer);
      this.eye = new THREE.CubeCamera(0.1, 400, this.source);
      this.eye.coordinateSystem = ctx.renderer.coordinateSystem; this.eye.updateCoordinateSystem();
      this.filtered = this.pmrem.fromScene(new THREE.Scene(), 0, 0.1, 10, { size });
      this.cube = T.pmremTexture(this.filtered.texture);
    }
    if (mirror) {
      this.target = this.twin ? this.twin.target(64, 64) : new THREE.RenderTarget(mirror, mirror, { type: THREE.HalfFloatType });
      this.flat = T.texture(this.target.texture);
    } else this.flat = T.texture(blank());
  }

  sky() {
    const u = this.ctx.services.env?.uniforms;
    if (u) { skyU.ambientColor.value.copy(u.ambientColor.value); skyU.lightColor.value.copy(u.lightColor.value); }
  }

  radiance(d: N, rough: N): N { return this.cube.context({ getUV: () => d, getTextureLevel: () => rough }); }

  clear() { this.probeOn.value = 0; this.handover.stop(); this.leaving = false; this.forget(); }
  private forget() { this.mirrorOn.value = 0; this.held = ''; this.place = ''; this.face = -1; this.job = null; this.wait = ''; this.spared = []; this.need?.job.stop(); this.need = null; if (this.twin) this.target?.setSize(64, 64); this.again(); }

  leaving = false;
  leave() {
    if (this.ctx.config.capture || this.broken || !this.handover.leave()) { this.clear(); return false; }
    this.leaving = true; this.forget();
    return true;
  }
  ebb(dt: number) {
    if (!this.leaving) return false;
    this.handover.step(dt);
    if (this.probeOn.value > 0) return true;
    this.handover.stop(); this.leaving = false;
    return false;
  }
  recorded: { u: { value: number }; at: number } | null = null;
  stay() { this.leaving = false; this.handover.stay(); }

  pass(): OffscreenPass | null {
    const target = this.side ?? this.source ?? this.target;
    if (!target || this.broken) return null;
    return { name: PASS, target, mrt: this.twin?.mrt, eye: (this.eye?.children[0] as THREE.Camera | undefined) ?? this.cam, lights: (all) => all.filter((l) => l.parent === this.ctx.scene), after: 15 };
  }
  get shared() { return !!this.twin; }
  get backdrop(): THREE.Object3D { return this.dome; }
  rehearsal(): (() => void)[] {
    const { pmrem, source, filtered } = this;
    if (this.rehearsed || !pmrem || !source) return [];
    return [() => { if (this.rehearsed) return; this.rehearsed = true; pmrem.fromCubemap(source.texture as THREE.CubeTexture, filtered); }];
  }
  expect(job: Preparation | null, body: Preparation | null = null) { this.due = job; this.body = body; }
  unexpect(job: Preparation, body: Preparation | null) { if (this.due === job) this.due = null; if (body && this.body === body) this.body = null; }

  private waiting() {
    if (this.due?.ready(this.twin ? 'view' : PASS)) this.due = null;
    return this.late || (this.due !== null && !this.twin);
  }
  private lacking(home: THREE.Object3D, id: string, shot: Shot) {
    if (this.due?.ready(this.twin ? 'view' : PASS)) this.due = null;
    if (!this.due || !this.early) return false;
    if (this.need?.id !== id) {
      this.settle();
      this.need?.job.stop();
      const pass = this.twin ? 'view' : this.pass();
      if (!pass) return false;
      const off = spare(home, shot.at, shot.min, shot.max), out = new Set(off);
      this.need = { id, off, job: this.early.need({ roots: [home, this.dome], passes: [pass], eye: shot.at, skip: (m) => left(out, m) }) };
    }
    return !this.need.job.ready();
  }
  private paint(draw: () => void) {
    const early = (this.early ??= aheadOf(this.ctx.renderer));
    if (!early) { draw(); return true; }
    const wait = early.defer(draw);
    if (!wait) return true;
    this.late = true;
    void wait.then(() => { this.late = false; });
    return false;
  }

  private again() {
    if ((this.early ??= this.ctx.config.capture ? null : aheadOf(this.ctx.renderer))) return;
    this.prep ??= Ahead.of(this.ctx, this.side ?? this.source, (keep, at, draw) => this.isolate(keep, at, () => (this.twin ? this.twin.during(draw) : draw())));
    if (this.prep) { this.prep.reset(); this.ahead = this.prep; }
  }

  ready() {
    const sun = this.sun();
    return !sun || !sun.castShadow || !!sun.shadow.map;
  }
  private suns?: (THREE.Light & { shadow: THREE.LightShadow })[];
  private sun() { return (this.suns ??= this.ctx.scene.children.filter((o) => (o as THREE.DirectionalLight).isLight && (o as THREE.DirectionalLight).shadow && o.castShadow) as (THREE.Light & { shadow: THREE.LightShadow })[])[0]; }

  private settle() { const f = this.before; if (f) { this.before = null; f(); } }

  private isolate(keep: (THREE.Object3D | null | undefined)[], at: THREE.Vector3, draw: () => void) {
    this.settle();
    const { scene, renderer: r } = this.ctx, auto = r.autoClear, prev = r.getRenderTarget();
    this.sun();
    const saved = this.suns!.map((s) => [s.shadow.autoUpdate, s.shadow.needsUpdate]);
    for (const s of this.suns!) { s.shadow.autoUpdate = false; s.shadow.needsUpdate = false; }
    for (const o of scene.children) if (o.visible && !(o as THREE.Light).isLight && !keep.includes(o)) { o.visible = false; this.hidden.push(o); }
    this.dome.position.copy(at); this.dome.visible = true; scene.add(this.dome);
    r.autoClear = true; this.mirrorOn.value = 0;
    try { draw(); } catch (e) { this.broken = true; console.warn('[homes] reflections off', e); } finally {
      scene.remove(this.dome); r.autoClear = auto; r.setRenderTarget(prev);
      for (const o of this.hidden) o.visible = true;
      this.hidden.length = 0;
      this.suns!.forEach((s, i) => { [s.shadow.autoUpdate, s.shadow.needsUpdate] = saved[i]; });
    }
  }

  probe(home: THREE.Object3D, place: string, shot: Shot, urgent: boolean) {
    if (!this.eye || !this.source || this.broken) return;
    if (uploadsOwed()) { if (this.face > 0) this.face = 0; return; }
    const r = this.ctx.renderer, live = !this.ctx.config.capture, id = `${place}|${shot.key}`, src = this.source;
    if (place !== this.place && place !== this.wait) { this.wait = place; this.since = this.ctx.time; if (this.face < 0 && !this.ahead) this.again(); }
    if (live && this.kept.length && id !== this.held && place !== this.place) {
      const k = this.kept.findIndex((q) => q.id === id && this.ctx.time - q.at < FRESH);
      if (k >= 0) {
        const [q] = this.kept.splice(k, 1); this.kept.push(q);
        this.held = id; this.place = place; this.heldAt = this.ctx.time; this.face = -1; this.job = null; this.spared = [];
        this.filtered = q.map; this.show(q.shot, true);
        return;
      }
    }
    if (this.ahead !== null || this.late) return;
    if ((this.ctx.services.env as N)?.host?.shared?.doorLight?.easing) { if (this.face > 0) this.face = 0; return; }
    if (this.face < 0 || (this.place !== place && live && this.ctx.time - this.since > 0.4)) {
      if (id === this.held) return;
      if (live && place === this.place && !urgent && this.ctx.time - this.heldAt < 8) return;
      if (live && place !== this.place && this.ctx.time - this.since <= 0.4) return;
      if (live && this.place && place !== this.place && this.ctx.time - this.since < PASSING && this.walking()) return;
      if (this.lacking(home, id, shot)) return;
      this.spared = !live ? [] : this.need?.id === id ? this.need.off : spare(home, shot.at, shot.min, shot.max);
      this.need = null;
      if (live) this.handover.expect(place === this.place ? shot : null);
      this.job = shot; this.face = 0; this.held = id; this.place = place;
      this.eye.position.copy(shot.at); this.eye.updateMatrixWorld(true);
    }
    if (this.face === 6 && this.handover.holds) return;
    const job = this.job!, off = this.spared.filter((o) => o.visible);
    for (const o of off) o.visible = false;
    this.isolate([home], job.at, () => {
      const was = this.probeOn.value; this.probeOn.value = 0;
      const rec = this.recorded, shown = rec?.u.value;
      if (rec) rec.u.value = rec.at;
      try {
        for (let i = live ? 2 : 6; i > 0 && this.face < 6; i--, this.face++) {
          const eye = this.eye!.children[this.face] as THREE.Camera;
          const whole = this.paint(() => {
            if (this.twin) this.twin.face(this.side!, src, this.face, this.ctx.scene, eye);
            else { r.setRenderTarget(src, this.face); r.render(this.ctx.scene, eye); }
          });
          if (!whole) return;
        }
        if (uploadsOwed()) { this.face = 0; return; }
        if (this.face === 6 && this.handover.holds) return;
        if (this.face === 6) { this.rehearsed = true; this.filtered = this.pmrem!.fromCubemap(src.texture as THREE.CubeTexture, live ? this.slot() : this.filtered); }
      } finally { this.probeOn.value = was; if (rec) rec.u.value = shown!; }
    });
    for (const o of off) o.visible = true;
    if (this.broken) { this.clear(); return; }
    if (this.face < 6) return;
    this.face = -1; this.heldAt = this.ctx.time; this.spared = [];
    if (live) this.kept.push({ id: this.held, shot: job, at: this.ctx.time, map: this.filtered! });
    this.show(job, live);
  }
  private walking() { const v = this.ctx.services.player?.velocity; return !!v && Math.hypot(v.x, v.z) > 1; }
  private slot(): THREE.RenderTarget | null {
    if (!this.kept.length) return this.filtered ?? null;
    let k = this.kept.findIndex((q) => q.id.slice(0, q.id.lastIndexOf('|')) === this.place);
    if (k < 0 && this.kept.length >= REMEMBERED) k = 0;
    return k < 0 ? null : this.kept.splice(k, 1)[0].map;
  }
  private show(job: Shot, live: boolean) {
    const map = this.filtered!.texture;
    this.handover.arrive(job, () => {
      this.cube.value = map;
      this.probeAt.value.copy(job.at); this.probeMin.value.copy(job.min); this.probeMax.value.copy(job.max);
    }, live);
  }
  fade(dt: number) { if (!this.leaving) this.handover.step(dt); }

  mirror(keep: (THREE.Object3D | null | undefined)[], panes: Pane[], hide: (on: boolean) => void, sight?: MirrorSight | null) {
    this.mirrorOn.value = 0;
    if (this.ahead !== null) { if (!this.ahead.ok(keep)) return; this.ahead = null; }
    if (!this.target || this.broken || !panes.length || this.waiting()) return;
    const cam = this.ctx.camera, r = this.ctx.renderer, eye = this.v.setFromMatrixPosition(cam.matrixWorld);
    this.fr.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    let best: Pane | null = null, score = 0;
    for (const p of panes) {
      this.sph.center.fromArray(p.c);
      const dx = eye.x - p.c[0], dy = eye.y - p.c[1], dz = eye.z - p.c[2], off = dx * p.n[0] + dy * p.n[1] + dz * p.n[2], d = Math.hypot(dx, dy, dz);
      this.sph.radius = Math.hypot(p.w, p.h) / 2;
      if (off < 0.08 || d > REACH || !this.fr.intersectsSphere(this.sph)) continue;
      const s = (p.area * off) / (d * d * d);
      if (s > score && inView(p, this.fr) && (!sight || this.shows(sight, p, panes, eye))) { score = s; best = p; }
    }
    if (!best) return;
    if (this.body) { if (!this.body.ready(PASS)) return; this.body = null; }
    const n = new THREE.Vector3(...best.n), u = new THREE.Vector3(...best.u), v = new THREE.Vector3(...best.v), c = new THREE.Vector3(...best.c);
    let u0 = -best.w / 2, u1 = best.w / 2, v0 = -best.h / 2, v1 = best.h / 2;
    for (const p of panes) {
      if (p === best || dotv(p.n, n) < 0.999) continue;
      const q = new THREE.Vector3(...p.c).sub(c);
      if (Math.abs(q.dot(n)) > 0.01 || q.length() > 4) continue;
      const a = q.dot(u), b = q.dot(v);
      u0 = Math.min(u0, a - p.w / 2); u1 = Math.max(u1, a + p.w / 2); v0 = Math.min(v0, b - p.h / 2); v1 = Math.max(v1, b + p.h / 2);
    }
    const off = new THREE.Vector3().subVectors(eye, c).dot(n), from = eye.clone().addScaledVector(n, -2 * off), rel = from.clone().sub(c), eu = rel.dot(u), ev = rel.dot(v);
    const C = this.cam, right = u.clone().negate();
    C.position.copy(from); C.quaternion.setFromRotationMatrix(this.m.makeBasis(right, v, n.clone().negate())); C.updateMatrixWorld(true);
    const near = off + 0.004, k = near / off, far = 320;
    C.coordinateSystem = r.coordinateSystem; (C as N)._reversedDepth = r.reversedDepthBuffer; C.near = near; C.far = far;
    C.projectionMatrix.makePerspective((eu - u1) * k, (eu - u0) * k, (v1 - ev) * k, (v0 - ev) * k, near, far, r.coordinateSystem, r.reversedDepthBuffer);
    C.projectionMatrixInverse.copy(C.projectionMatrix).invert();
    const W = u1 - u0, H = v1 - v0, S = this.tier.mirror / Math.max(W, H), size = (x: number) => Math.max(64, Math.ceil((x * S) / 64) * 64);
    if (this.target.width !== size(W) || this.target.height !== size(H)) this.target.setSize(size(W), size(H));
    const o = c.clone().addScaledVector(u, u1).addScaledVector(v, v0);
    (this.mirrorXf.value as THREE.Matrix4).set(right.x / W, right.y / W, right.z / W, -right.dot(o) / W, v.x / H, v.y / H, v.z / H, -v.dot(o) / H, n.x, n.y, n.z, -n.dot(o), 0, 0, 0, 1);
    hide(true);
    let whole = true;
    this.isolate(keep, from, () => {
      if (this.twin) { whole = this.paint(() => this.twin!.draw(this.target!, this.ctx.scene, C)); return; }
      r.setRenderTarget(this.target!); whole = this.paint(() => r.render(this.ctx.scene, C));
    });
    hide(false);
    if (!this.broken && whole) this.mirrorOn.value = 1;
  }

  private shows(sight: MirrorSight, p: Pane, panes: Pane[], eye: THREE.Vector3) {
    if (sight.sees(p, eye.x, eye.y, eye.z)) return true;
    for (const q of panes) {
      if (q === p || q.n[0] * p.n[0] + q.n[1] * p.n[1] + q.n[2] * p.n[2] < 0.999) continue;
      const x = q.c[0] - p.c[0], y = q.c[1] - p.c[1], z = q.c[2] - p.c[2];
      if (Math.abs(x * p.n[0] + y * p.n[1] + z * p.n[2]) > 0.01 || Math.hypot(x, y, z) >= 4) continue;
      this.sph.center.fromArray(q.c); this.sph.radius = Math.hypot(q.w, q.h) / 2;
      if (inView(q, this.fr) && sight.sees(q, eye.x, eye.y, eye.z)) return true;
    }
    return false;
  }
}
const dotv = (a: Vec, b: THREE.Vector3) => a[0] * b.x + a[1] * b.y + a[2] * b.z;
export const PASS = 'reflect';
