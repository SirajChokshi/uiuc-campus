
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import type { Grounding } from '../crowds/contact.ts';
import type { Entry } from '../crowds/mass.ts';
import type { Member } from '../roster.ts';

type N = any;
const T: N = TSL;

export const SECONDS = 0.8;
const STALE = 4;
const STEP = 0.05;
const MOST = 8;
const LEAST = 0.01;

type Host = Pick<Ctx, 'camera' | 'time' | 'config'>;
type Marked = Member & { popFade?: number };

const dissolves = (ctx: Partial<Host> | null | undefined): ctx is Host =>
  !!ctx?.camera?.isCamera && !!ctx.config && !ctx.config.capture && typeof ctx.time === 'number';

function mask(): N {
  const p = T.floor(T.screenCoordinate.xy);
  const cell = (q: N) => { const c = T.fract(q.mul(0.5)).mul(2); return T.fract(c.x.mul(0.5).add(c.y.mul(0.75))); };
  const grain = cell(p).add(cell(T.floor(p.mul(0.5))).mul(0.25)).add(cell(T.floor(p.mul(0.25))).mul(0.0625)).add(0.5 / 64);
  return grain.lessThan(T.varying(T.attribute('aCrowd', 'vec4').w));
}

export class Apart {
  readonly mesh: THREE.Mesh;
  private g = new THREE.InstancedBufferGeometry();
  private attr = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private n = 0; private most = 0;

  constructor(like: THREE.Mesh, parent: THREE.Object3D) {
    const src = like.geometry;
    for (const k in src.attributes) this.g.setAttribute(k, k === 'aCrowd' ? this.attr : src.attributes[k]);
    this.g.boundingBox = src.boundingBox; this.g.boundingSphere = src.boundingSphere; this.g.instanceCount = 0;
    const mat = (like.material as THREE.NodeMaterial).clone();
    const own = (like.material as THREE.NodeMaterial).maskNode;
    mat.maskNode = own ? mask().and(own) : mask();
    this.mesh = new THREE.Mesh(this.g, mat);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = like.receiveShadow; this.mesh.visible = false;
    parent.add(this.mesh); this.mesh.updateMatrixWorld(true);
  }
  get full() { return this.n >= MOST; }
  push(first: number, corners: number, row: number, layer: number, k: number) {
    this.attr.setXYZW(this.n++, first, row, layer, k);
    if (corners > this.most) this.most = corners;
  }
  end() {
    if (this.n) { this.attr.clearUpdateRanges(); this.attr.addUpdateRange(0, this.n * 4); this.attr.needsUpdate = true; this.g.setDrawRange(0, this.most); }
    this.g.instanceCount = this.n; this.mesh.visible = this.n > 0;
    this.n = this.most = 0;
  }
}

const view = new THREE.Frustum(), vp = new THREE.Matrix4(), ball = new THREE.Sphere(new THREE.Vector3(), 1), eye = new THREE.Vector3();
function inView(c: THREE.Camera, at: { x: number; y: number; z: number }) {
  view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
  ball.center.set(at.x, at.y + 0.9, at.z);
  if (!view.intersectsSphere(ball)) return false;
  const d = ball.center.distanceTo(eye.setFromMatrixPosition(c.matrixWorld));
  return d <= 1 || c.projectionMatrix.elements[5] / d >= LEAST;
}

class Arrival {
  readonly who: object; readonly ctx: Host;
  m: Marked | null = null;
  shown = 0;
  begun = false; met = false; drawn = false;
  private last: number;
  private lod = -1;
  held = 0;

  constructor(who: object, ctx: Host) { this.who = who; this.ctx = ctx; this.last = ctx.time; }

  get over() { return live.get(this.who) !== this; }
  stop() { arrivals.drop(this); }

  get faint() { return this.shown < 0.5; }
  get stale() { return !this.begun && this.ctx.time - this.last > STALE; }

  level(l: number) { return this.lod < 0 ? (this.lod = l) : l; }

  show(A: Apart | null, e: Entry, level: number, row: number, corners = e.corners[level]) {
    const now = this.ctx.time;
    if (this.held) {
      if (!A || A.full) { arrivals.drop(this); return false; }
      this.begun = this.drawn = true;
      if (this.shown > 0) A.push(e.first[level], corners, row, e.layer, this.shown);
      return true;
    }
    if (this.begun) this.shown += Math.min(STEP, Math.max(0, now - this.last)) / SECONDS;
    if (!A || A.full || this.shown >= 1) { arrivals.drop(this); return false; }
    if (!this.begun) { this.begun = true; arrivals.stats.started++; }
    this.last = now; this.drawn = true;
    A.push(e.first[level], corners, row, e.layer, this.shown);
    return true;
  }
}

const live = new Map<object, Arrival>();
const byMember = new Map<Member, Arrival>();
const owed = new WeakSet<object>();

export function dissolveIn(ctx: Partial<Host>, who: object | null | undefined) {
  if (!who || !dissolves(ctx)) return false;
  const old = live.get(who);
  if (old) arrivals.drop(old);
  live.set(who, new Arrival(who, ctx));
  return true;
}

export type Veil = Pick<Arrival, 'shown' | 'begun' | 'over' | 'stop'>;

export const canDissolve = (ctx: Partial<Host> | null | undefined) => dissolves(ctx);

export function veil(ctx: Partial<Host>, who: object | null | undefined, shown: number, seconds: number, id?: number): Veil | null {
  const body = id === undefined ? who : (who as { walkers?: readonly (object | undefined)[] } | null | undefined)?.walkers?.[id];
  if (!body || !dissolveIn(ctx, body)) return null;
  const a = live.get(body)!;
  a.held = Math.max(seconds, 0.01); a.shown = shown;
  return a;
}

export function dissolveLater(ctx: Partial<Host>, who: object | null | undefined) {
  if (!who || !dissolves(ctx)) return false;
  owed.add(who);
  return true;
}

export const arrivals = {
  stats: { started: 0 },
  get size() { return live.size; },

  pass(ctx: Partial<Host>, who: object, body: object, id?: number) {
    if (!owed.delete(who)) return;
    dissolveIn(ctx, id === undefined ? body : (body as { walkers?: readonly (object | undefined)[] }).walkers?.[id]);
  },

  meet(who: object, m: Member, at: { x: number; y: number; z: number }): Arrival | null {
    const a = live.get(who);
    if (!a) return null;
    if (a.held) { if (a.m && a.m !== m && byMember.get(a.m) === a) { byMember.delete(a.m); delete a.m.popFade; } }
    else if (a.begun ? a.m !== m : a.stale || !inView(a.ctx.camera, at)) { this.drop(a); return null; }
    a.m = m; a.met = true;
    a.m.popFade = a.held || SECONDS;
    byMember.set(m, a);
    return a;
  },

  of(m: Member): Arrival | null { return byMember.size ? byMember.get(m) ?? null : null; },

  dim(m: Member, g: Grounding) {
    if (byMember.size) { const a = byMember.get(m); if (a) g.k *= a.shown; }
    return g;
  },

  drop(a: Arrival) {
    if (live.get(a.who) !== a) return;
    live.delete(a.who);
    if (a.m && byMember.get(a.m) === a) { byMember.delete(a.m); delete a.m.popFade; }
  },

  end() {
    for (const a of live.values()) {
      if (!a.held && !a.drawn && (a.met || a.begun || a.stale)) this.drop(a);
      a.met = a.drawn = false;
    }
  },
};
