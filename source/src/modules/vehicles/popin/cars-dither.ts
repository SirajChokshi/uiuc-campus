
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { hasDrawn } from '../../../core/pipelines.ts';
import type { Ctx } from '../../../core/types.ts';

type N = any;
const { abs, floor, fract, screenCoordinate, step, vec3 } = TSL as N;

export const SECONDS = 0.4;
export const GRIME = 8;
const STEPS = 64, LEAVING = 128;
const MOSTLY = 0.7;
const STEP = 0.1;
const PATIENCE = 20;

export const pack = (grime: number, share: number, leaving = false) =>
  Math.min(1, Math.max(0, grime)) + 2 * (1 + Math.round(Math.min(1, Math.max(0, share)) * STEPS) + (leaving ? LEAVING : 0));

export function unpack(look: N): { look: N; keep: N } {
  const n = floor(look.z.mul(0.5)).toVar();
  const p = floor(screenCoordinate.xy).toVar();
  const cell = (q: N) => { const c = fract(q.mul(0.5)).mul(2); return fract(c.x.mul(0.5).add(c.y.mul(0.75))); };
  const grain = cell(p).add(cell(floor(p.mul(0.5))).mul(0.25)).add(cell(floor(p.mul(0.25))).mul(0.0625)).add(0.5 / STEPS);
  const out = step(LEAVING, n).toVar(), share = n.sub(out.mul(LEAVING)).sub(1).div(STEPS);
  const whole = step(n, 0.5), keep = abs(step(grain, share).sub(out)).max(whole);
  return { look: vec3(look.xy, look.z.sub(n.mul(2))), keep };
}

interface Piece { geo: THREE.BufferGeometry; skin: { alphaTest: number } | null }
interface Drawn { mesh: THREE.Object3D; add(m: THREE.Matrix4, d: Float32Array): void; amend(slot: number, value: number): void }
export interface Rider<P> { object: THREE.Object3D; spec: { l: number; h: number; two?: unknown }; model: { lods: readonly P[] }; popFade?: number }
interface Seen<P> { parts: P; at: number; run: Run<P> | null }
interface Run<P> { from: P; to: P; shown: number; waited: number; at: number }

const view = new THREE.Frustum(), vp = new THREE.Matrix4(), ball = new THREE.Sphere();
const fits = new WeakMap<readonly Piece[], boolean>();
const cut = (q: Piece) => (q.skin?.alphaTest ?? 0) > 0;

export function dissolves(parts: readonly Piece[]) {
  let yes = fits.get(parts);
  if (yes === undefined) {
    let all = 0, some = 0;
    for (const q of parts) { const n = (q.geo.index ?? q.geo.attributes.position)?.count ?? 0; all += n; if (cut(q)) some += n; }
    fits.set(parts, (yes = all > 0 && some >= all * MOSTLY));
  }
  return yes;
}

export class DitheredSwaps<P extends readonly Piece[]> {
  readonly stats = { started: 0, finished: 0 };
  private camera: THREE.Camera;
  private make: (p: P, l: number) => readonly Drawn[];
  private seen = new WeakMap<object, Seen<P>>();
  private live = new Map<Rider<P>, Seen<P>>();
  private now: Run<P> | null = null;
  private both: Drawn[] = [];
  private frame = 0;
  private aimed = false;

  static open<P extends readonly Piece[]>(ctx: Pick<Ctx, 'camera' | 'config'>, make: (p: P, l: number) => readonly Drawn[]) {
    return ctx.camera?.isCamera && ctx.config && !ctx.config.capture ? new DitheredSwaps(ctx.camera, make) : null;
  }

  private constructor(camera: THREE.Camera, make: (p: P, l: number) => readonly Drawn[]) { this.camera = camera; this.make = make; }

  get active() { return this.now !== null; }

  level(v: Rider<P>, due: number): number {
    this.now = null;
    if (!v.spec.two || due > 1) return due;
    const lods = v.model.lods;
    let s = this.seen.get(v);
    if (due === 1 && !s?.run) {
      if (s) { s.parts = lods[1]; s.at = this.frame; } else this.seen.set(v, { parts: lods[1], at: this.frame, run: null });
      return 1;
    }
    if (!s) return due;
    if (s.run) {
      if (s.run.to === lods[0] && s.run.from === lods[1]) { this.now = s.run; s.run.at = this.frame; return 0; }
      this.end(v, s);
      return due;
    }
    if (s.at !== this.frame - 1 || s.parts !== lods[1] || lods[0] === lods[1] || v.popFade || !dissolves(lods[0]) || !dissolves(lods[1]) || !this.sees(v)) return due;
    this.now = s.run = { from: lods[1], to: lods[0], shown: 0, waited: 0, at: this.frame };
    this.live.set(v, s);
    this.stats.started++;
    v.popFade = SECONDS;
    return 0;
  }

  private sees(v: Rider<P>) {
    if (!this.aimed) {
      const c = this.camera;
      view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
      this.aimed = true;
    }
    ball.center.copy(v.object.position); ball.center.y += v.spec.h / 2; ball.radius = v.spec.l * 0.55;
    return view.intersectsSphere(ball);
  }

  take(v: Rider<P>, whole: readonly Drawn[], m: THREE.Matrix4, d: Float32Array, dt: number): readonly Drawn[] {
    const run = this.now!, old = this.make(run.from, 1), both = this.both;
    both.length = 0;
    let ready = true;
    for (const b of whole) if (!hasDrawn(b.mesh)) { ready = false; break; }
    if (!ready && run.waited < PATIENCE) {
      run.waited++;
      this.put(run.from, old, m, d, 1, true, true);
      this.put(run.to, whole, m, d, 0, false, false);
      return both;
    }
    const k = (run.shown = Math.min(1, run.shown + Math.min(STEP, Math.max(0, dt)) / SECONDS));
    if (k >= 1) {
      this.stats.finished++;
      this.end(v, this.live.get(v)!);
      for (const b of whole) { b.add(m, d); both.push(b); }
      return both;
    }
    this.put(run.from, old, m, d, k, true, k < 0.5);
    this.put(run.to, whole, m, d, k, false, k >= 0.5);
    return both;
  }

  private put(parts: P, set: readonly Drawn[], m: THREE.Matrix4, d: Float32Array, k: number, leaving: boolean, plain: boolean) {
    const grime = d[GRIME], packed = pack(grime, k, leaving), whole = leaving && k === 1;
    for (let i = 0; i < set.length; i++) {
      if (cut(parts[i])) d[GRIME] = whole ? grime : packed;
      else if (!plain) continue;
      set[i].add(m, d); this.both.push(set[i]);
      d[GRIME] = grime;
    }
  }

  private end(v: Rider<P>, s: Seen<P>) {
    s.run = null; s.at = -1; this.now = null;
    this.live.delete(v);
    delete v.popFade;
  }

  flush() {
    if (this.live.size) for (const [v, s] of this.live) if (s.run!.at !== this.frame) this.end(v, s);
    this.frame++; this.aimed = false; this.now = null; this.both.length = 0;
  }
}
