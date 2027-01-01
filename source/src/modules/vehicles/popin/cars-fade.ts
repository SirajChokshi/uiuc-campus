
import * as THREE from 'three/webgpu';
import { hasDrawn } from '../../../core/pipelines.ts';

export const FADE = 0.4;
const STEP = 0.08;
const PATIENCE = 30;
export const MOST = 10;
const QUEUE = 45;
const KEEP = 0.1, LEAST = 3;
const KEPT_FULL = 6;
const FORGET = 90;

const LEAN = 12, GRIME = 8;
const dithers = new WeakSet<object>();
export const markDither = (m: object) => { dithers.add(m); };

interface Piece { glass?: boolean; skin?: unknown }
export interface Drawn { mesh: THREE.Object3D; add(m: THREE.Matrix4, d: Float32Array): void; amend(slot: number, value: number): void }
export interface Body<P> {
  object: THREE.Object3D; spec: { l: number; h: number }; model: { lods: readonly P[] };
  pitch: number; roll: number; heave: number; trailer?: unknown; popFade?: number;
}
export interface FadeHost<P> {
  set(v: Body<P>, parts: P, l: number): readonly Drawn[];
  pack(grime: number, share: number, leaving: boolean): number;
}

interface Seen<P> { model: object; l: number; parts: P; at: number; asked: number; askedAt: number; queued: number; run: Run<P> | null }
interface Run<P> { from: P; to: P; fromL: number; toL: number; shown: number; waited: number; at: number; taken: boolean; pair: { from: Drawn; to: Drawn } | null }

const view = new THREE.Frustum(), vp = new THREE.Matrix4(), ball = new THREE.Sphere();
const turn = new THREE.Matrix4(), other = new THREE.Matrix4(), lean = new THREE.Euler(0, 0, 0, 'YXZ');
const fits = new WeakMap<readonly Drawn[], boolean>(), panes = new WeakMap<readonly Piece[], boolean>();
const materialOf = (b: Drawn) => (b.mesh as THREE.Mesh).material as THREE.Material;

function can(parts: readonly Piece[], set: readonly Drawn[]) {
  let yes = fits.get(set);
  if (yes === undefined) {
    yes = set.length > 0 && set.length === parts.length && parts.some((q) => !q.glass);
    for (let i = 0; yes && i < set.length; i++) if (!parts[i].glass && !dithers.has(materialOf(set[i]))) yes = false;
    fits.set(set, yes);
  }
  return yes;
}
function glazed(parts: readonly Piece[]) {
  let yes = panes.get(parts);
  if (yes === undefined) panes.set(parts, (yes = parts.some((q) => q.glass)));
  return yes;
}
function ready(set: readonly Drawn[]) {
  for (let i = 0; i < set.length; i++) { const m = set[i].mesh; if (!hasDrawn(m) && materialOf(set[i]).visible !== false) return false; }
  return true;
}
const past = (reach: number) => reach + Math.max(LEAST, reach * KEEP);

export class CarFades<P extends readonly Piece[]> {
  readonly stats = { started: 0, finished: 0, turned: 0, cut: 0, skipped: 0, queued: 0 };
  private camera: THREE.Camera;
  private host: FadeHost<P>;
  private seen = new WeakMap<Body<P>, Seen<P>>();
  private live = new Map<Body<P>, Seen<P>>();
  private now: Run<P> | null = null;
  private both: Drawn[] = [];
  private frame = 0;
  private aimed = false;
  private kept = 0;

  constructor(camera: THREE.Camera, host: FadeHost<P>) { this.camera = camera; this.host = host; }

  get active() { return this.now !== null; }
  pair(v: Body<P>) { return this.live.size ? this.live.get(v)?.run?.pair ?? null : null; }
  idle() { this.now = null; }

  private of(v: Body<P>) {
    let s = this.seen.get(v);
    if (!s) this.seen.set(v, (s = { model: v.model, l: -1, parts: v.model.lods[0], at: -1e9, asked: -1, askedAt: -1e9, queued: 0, run: null }));
    else if (s.model !== v.model) { if (s.run) this.end(v, s); s.model = v.model; s.l = s.asked = -1; s.queued = 0; }
    return s;
  }

  hold(v: Body<P>, asked: number, dist: number, fine: number, mid: number) {
    const s = this.of(v), was = this.frame - s.askedAt <= FORGET ? s.asked : -1;
    if (was >= 0 && asked > was) {
      if (was === 0 && fine > 0 && dist < past(fine) && this.kept < KEPT_FULL) { this.kept++; asked = 0; }
      else if (asked === 2 && dist < past(mid)) asked = 1;
    }
    s.asked = asked; s.askedAt = this.frame;
    return asked;
  }

  level(v: Body<P>, due: number): number {
    this.now = null;
    const s = this.of(v), lods = v.model.lods, parts = lods[due];
    const run = s.run;
    if (run) {
      if (lods[run.fromL] === run.from && lods[run.toL] === run.to && !v.popFade) {
        if (parts === run.from) {
          const f = run.from, fl = run.fromL;
          run.from = run.to; run.fromL = run.toL; run.to = f; run.toL = fl;
          run.shown = 1 - run.shown; run.waited = PATIENCE;
          this.stats.turned++;
        }
        if (parts === run.to) { run.at = this.frame; run.taken = false; this.now = run; return this.note(s, due, parts); }
      }
      this.stats.cut++;
      this.end(v, s);
      return this.note(s, due, parts);
    }
    const from = s.l, old = s.parts;
    if (from < 0 || old === parts || s.at !== this.frame - 1 || lods[from] !== old || v.trailer || v.popFade || !this.sees(v)) { s.queued = 0; return this.note(s, due, parts); }
    if (!can(old, this.host.set(v, old, from)) || !can(parts, this.host.set(v, parts, due))) { this.stats.skipped++; return this.note(s, due, parts); }
    if (this.live.size >= MOST) {
      if (s.queued++ < QUEUE) { if (s.queued === 1) this.stats.queued++; return this.note(s, from, old); }
      s.queued = 0; this.stats.skipped++;
      return this.note(s, due, parts);
    }
    s.queued = 0;
    this.now = s.run = { from: old, to: parts, fromL: from, toL: due, shown: 0, waited: 0, at: this.frame, taken: false, pair: null };
    this.live.set(v, s);
    this.stats.started++;
    return this.note(s, due, parts);
  }

  private note(s: Seen<P>, l: number, parts: P) { s.l = l; s.parts = parts; s.at = this.frame; return l; }

  private sees(v: Body<P>) {
    if (!this.aimed) {
      const c = this.camera;
      view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
      this.aimed = true;
    }
    ball.center.copy(v.object.position); ball.center.y += v.spec.h / 2; ball.radius = v.spec.l * 0.55;
    return view.intersectsSphere(ball);
  }

  take(v: Body<P>, whole: readonly Drawn[], m: THREE.Matrix4, d: Float32Array, dt: number): readonly Drawn[] {
    const run = this.now!, s = this.seen.get(v)!, both = this.both, old = this.host.set(v, run.from, run.fromL);
    both.length = 0; run.taken = true; run.pair = null;
    if (whole.length !== run.to.length || old.length !== run.from.length) {
      this.stats.cut++; this.end(v, s);
      for (const b of whole) { b.add(m, d); both.push(b); }
      return both;
    }
    if (run.waited < PATIENCE && !ready(whole)) {
      run.waited++;
      this.put(v, run, true, old, m, d, 0);
      this.put(v, run, false, whole, m, d, 0);
      return both;
    }
    run.waited = PATIENCE;
    const k = (run.shown = Math.min(1, run.shown + Math.min(STEP, Math.max(0, dt)) / FADE));
    if (k >= 1) {
      this.stats.finished++; this.end(v, s);
      for (const b of whole) { b.add(m, d); both.push(b); }
      return both;
    }
    this.put(v, run, true, old, m, d, k);
    const n = both.length;
    this.put(v, run, false, whole, m, d, k);
    if (n && both.length > n) run.pair = { from: both[0], to: both[n] };
    return both;
  }

  private put(v: Body<P>, run: Run<P>, leaving: boolean, set: readonly Drawn[], m: THREE.Matrix4, d: Float32Array, k: number) {
    const parts = leaving ? run.from : run.to, rest = leaving ? run.to : run.from;

    const glass = !glazed(rest) || (leaving ? k < 0.5 : k >= 0.5);
    const grime = d[GRIME], p0 = d[LEAN], p1 = d[LEAN + 1], p2 = d[LEAN + 2];
    let at = m;
    if (leaving && (run.fromL < 2) !== (run.toL < 2)) {
      const base = v.object.matrix;
      if (run.fromL < 2) { at = base; d[LEAN] = v.pitch; d[LEAN + 1] = v.roll; d[LEAN + 2] = v.heave; }
      else {
        turn.makeRotationFromEuler(lean.set(v.pitch, 0, v.roll));
        at = other.multiplyMatrices(base, turn);
        d[LEAN] = d[LEAN + 1] = d[LEAN + 2] = 0;
      }
    }
    const packed = leaving && k === 0 ? grime : this.host.pack(grime, k, leaving);
    for (let i = 0; i < set.length; i++) {
      if (parts[i].glass) { if (!glass || (!leaving && k === 0)) continue; d[GRIME] = grime; }
      else d[GRIME] = packed;
      set[i].add(at, d); this.both.push(set[i]);
    }
    d[GRIME] = grime; d[LEAN] = p0; d[LEAN + 1] = p1; d[LEAN + 2] = p2;
  }

  private end(v: Body<P>, s: Seen<P>) {
    if (this.now === s.run) this.now = null;
    s.run = null;
    this.live.delete(v);
  }

  release(parts: P) {
    if (this.live.size) for (const [v, s] of this.live) if (s.run!.from === parts || s.run!.to === parts) { this.end(v, s); s.l = -1; }
  }

  flush() {
    if (this.live.size) for (const [v, s] of this.live) if (s.run!.at !== this.frame || !s.run!.taken) { this.stats.cut++; this.end(v, s); }
    this.frame++; this.aimed = false; this.now = null; this.both.length = 0; this.kept = 0;
  }
}
