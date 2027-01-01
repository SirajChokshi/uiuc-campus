import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../../../core/geo.ts';
import { footpaths } from '../../../footpath.ts';
import { dist, type Path } from '../../../graph.ts';
import type { Line } from '../../../packs/story/cast.ts';
import { attempt } from '../../../packs/story/hooks.ts';
import { makeProp, type PropKind } from '../../../packs/story/props.ts';
import { clamp, toPath } from '../../../packs/story/rules.ts';
import type { Stage } from '../../../packs/story/stage.ts';
import { kit } from '../../../plan.ts';
import { footingOf } from '../footing.ts';
import { wander } from './wander.ts';
import { PARTY, TIRES, type Call } from '../contract.ts';

export class Gust {
  x: number; y: number; z: number; yaw: number;
  speed = 0;
  idle = true;
  gone = false;
  readonly hold = new THREE.Vector3();
  loot: THREE.Object3D | null = null;
  lift = 1.3;
  private up = 0.3;
  private t = 0;
  private leaves = 0;
  private readonly st: Stage;

  constructor(st: Stage, at: XZ, yaw: number) {
    this.st = st;
    [this.x, this.z] = at; this.y = st.set.crowd.height(at); this.yaw = yaw;
    this.pose(0);
  }
  get at(): XZ { return [this.x, this.z]; }
  puff(count = 10) { if (this.st.d(this.at) < 70) this.st.ctx.services.fx?.burst('leaves', this.st.s.ground(this.at, 0.6), { count }); }
  private face(to: XZ, dt: number) { this.yaw += clamp(wrapAngle(kit.yawTo(this.at, to) - this.yaw), -8 * dt, 8 * dt); }
  move(x: number, z: number, v: number, dt: number) {
    const k = Math.min(1, dt * 10);
    this.speed = v;
    if (v > 0.5 && Math.hypot(x - this.x, z - this.z) > 0.02) this.face([x, z], dt);
    this.x += (x - this.x) * k; this.z += (z - this.z) * k; this.y = this.st.set.crowd.height(this.at, this.y);
    this.pose(dt);
  }
  run(to: XZ, v: number, dt: number) {
    const d = dist(this.at, to);
    if (d < 0.15) { this.speed = 0; this.pose(dt); return true; }
    const k = Math.min(1, (v * dt) / d);
    this.face(to, dt);
    this.x += (to[0] - this.x) * k; this.z += (to[1] - this.z) * k; this.y = this.st.set.crowd.height(this.at, this.y);
    this.speed = v;
    this.pose(dt);
    return false;
  }
  pose(dt: number) {
    this.t += dt;
    const blowing = !this.idle && !this.gone, want = !blowing ? 0.25 : this.speed > 0.5 ? this.lift : 0.7;
    this.up += (want - this.up) * Math.min(1, dt * 4);
    this.hold.set(this.x, this.y + this.up + (blowing ? Math.sin(this.t * 5) * 0.15 : 0), this.z);
    if (blowing && (this.leaves -= dt) <= 0) { this.leaves = this.speed > 0.5 ? 0.35 : 0.8; this.puff(this.speed > 0.5 ? 5 : 3); }
    if (this.loot) {
      const k = clamp(this.speed / 6, 0, 1);
      this.loot.position.copy(this.hold);
      this.loot.rotation.set(blowing ? Math.sin(this.t * 7) * 0.5 * (0.4 + k) : -Math.PI / 2, this.t * (blowing ? 3 + k * 4 : 0), Math.sin(this.t * 9) * 0.4 * k, 'YXZ');
    }
  }
  calm() {
    if (this.gone) return;
    this.gone = true; this.idle = false;
    if (!this.loot?.userData.kept) this.loot?.removeFromParent();
    this.loot = null;
  }
}

export class Props {
  readonly st: Stage;
  readonly root = new THREE.Group();
  readonly gusts: Gust[] = [];
  each: ((dt: number) => void) | null = null;
  over = false;

  constructor(c: Call) {
    const st = (this.st = c.st);
    this.root.name = 'arlo-trouble';
    st.set.add('acorn').removeFromParent();
    st.set.root.add(this.root);
    st.set.movers.add((dt) => {
      if (this.over) return false;
      if (st.d(c.spot) < 120) for (const q of this.gusts) if (q.idle && !q.gone) q.pose(dt);
      this.each?.(dt);
    });
    c.cleanup(() => this.end());
    st.s.cleanup(() => this.wipe());
  }
  gust(at: XZ, face: XZ = this.st.here) { const q = new Gust(this.st, at, kit.yawTo(at, face)); this.gusts.push(q); return q; }
  prop(kind: PropKind, size = 1) { const o = makeProp(kind); o.scale.setScalar(size); o.children[0].castShadow = false; this.root.add(o); return o; }
  chest = () => { const p = this.st.P.position; return new THREE.Vector3(p.x, p.y + 1.2, p.z); };
  fly(o: THREE.Object3D, to: () => THREE.Vector3, secs: number, lift: number, size: number, then?: () => void, spin = 0) {
    const a = o.position.clone(), s0 = o.scale.x;
    let t = 0;
    this.st.set.movers.add((dt) => {
      const k = clamp((t += dt) / secs, 0, 1);
      o.position.lerpVectors(a, to(), k); o.position.y += Math.sin(k * Math.PI) * lift;
      o.scale.setScalar(Math.max(0.01, s0 + (size - s0) * k));
      o.rotation.y += spin * dt;
      if (k < 1) return;
      then?.();
      return false;
    });
  }
  pocket(o: THREE.Object3D, to = this.chest) { o.visible = true; this.fly(o, to, 0.3, 0.5, 0.05, () => o.removeFromParent()); }
  private end() {
    this.over = true;
    for (const q of this.gusts) q.calm();
    let t = 0;
    this.st.set.movers.add((dt) => {
      if ((t += dt) < 1) return;
      t = 0;
      for (const o of [...this.root.children]) { const at: XZ = [o.position.x, o.position.z]; if (!this.st.sees(at, 120)) o.removeFromParent(); }
      if (this.root.children.length) return;
      this.root.removeFromParent();
      return false;
    });
  }
  private wipe() { this.over = true; for (const q of this.gusts) q.calm(); this.root.removeFromParent(); this.root.clear(); }
}

const feet = (st: Stage) => (st.ctx ? attempt(() => footpaths(st.ctx, st.s.sites)) : undefined);
function free(st: Stage, a: XZ, b: XZ, r = 0.5) {
  const F = feet(st);
  if (!F?.live || dist(a, b) < 0.1) return true;
  return attempt(() => F.sweep(a, b, F.ground(a[0], a[1]), F.ground(b[0], b[1]), r) === Infinity && !F.touches(b[0], b[1], F.ground(b[0], b[1]), r)) ?? true;
}
export const clear = (st: Stage, a: XZ, b: XZ, r = 0.8) => { const S = st.s.sites; return !S.blocked(b, r) && !S.onRoadway(b) && S.clearLine(a, b) && !S.fenced(a, b) && footingOf(st).clear(a, b, 0.5) && free(st, a, b); };
export const ahead = (p: XZ, yaw: number, d: number): XZ => { const [fx, fz] = yawForward(yaw); return [p[0] + fx * d, p[1] + fz * d]; };
export const beside = (path: Path, s: number, o: number): XZ => { const q = path.sample(s); return [q.at[0] - q.dz * o, q.at[1] + q.dx * o]; };

export function outing(c: Call, from: XZ, len: number, leash = len): Path {
  const F = footingOf(c.st);
  const way = attempt(() => wander(c.A.sites, from, len, leash, c.stop.center, c.rng, (a, b) => F.open(a, b) && !F.bad(b, 1.5)));
  if (way && way.length > len * 0.5) return way;
  return toPath([from, c.ground(from, len, kit.yawTo(c.stop.center, c.spot))], 2);
}

export function walk(st: Stage, a: XZ, b: XZ, via?: XZ): Path {
  const F = feet(st), leg = (p: XZ, q: XZ) => attempt(() => F?.route(p, q, 80, 80)) ?? st.walkRoute(p, q).points.map((k) => k.at);
  return toPath(footingOf(st).past(via ? [...leg(a, via), ...leg(via, b)] : leg(a, b)), 2);
}

export function mend(st: Stage, path: Path, then: (p: Path) => void) {
  const F = feet(st), pts = path.points.map((q) => q.at);
  if (!F?.live) return;
  attempt(() => F.later(pts[0], pts[pts.length - 1], 0, 120.5, (fixed) => { if (fixed.length > 1 && !footingOf(st).holes.along(fixed)) then(toPath(fixed, 2)); }, { line: pts }));
}

export const recall = (c: Call, tires: Line, party: Line, none: Line): Line => (c.past.fund === TIRES ? tires : c.past.fund === PARTY ? party : none);
export const pace = (st: Stage) => Math.hypot(st.P.velocity.x, st.P.velocity.z);
