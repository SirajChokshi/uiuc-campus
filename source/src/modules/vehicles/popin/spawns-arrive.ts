import * as THREE from 'three/webgpu';
import { hasDrawn } from '../../../core/pipelines.ts';
import type { Ctx } from '../../../core/types.ts';
import { dissolveIn, SECONDS } from '../../characters/popin/misc.ts';
import { Batch, type InstanceTable } from '../batch.ts';
import { DissolveDraws, type Drawn } from './spawns-draw.ts';
import { carry, GRIME } from './spawns-shader.ts';

const STALE = 6;
const PATIENCE = 1.5;
const STEP = 0.05;
const HANDOVER = 10;

type Host = Pick<Ctx, 'camera' | 'time' | 'config' | 'scene' | 'renderer'>;
interface Body { object: THREE.Object3D; size: { z: number }; rider?: object | null; popFade?: number }

const asked = new Map<object, number>();

export function dissolveVehicle(ctx: Partial<Host> | null | undefined, v: Body | null | undefined) {
  if (!v || !ctx?.camera?.isCamera || !ctx.config || ctx.config.capture || typeof ctx.time !== 'number') return false;
  asked.set(v, ctx.time);
  v.popFade = SECONDS;
  return true;
}

const view = new THREE.Frustum(), vp = new THREE.Matrix4(), ball = new THREE.Sphere();
function inView(c: THREE.Camera, v: Body) {
  view.setFromProjectionMatrix(vp.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth);
  ball.center.copy(v.object.position); ball.center.y += 1; ball.radius = v.size.z / 2;
  return view.intersectsSphere(ball);
}

class Run implements Drawn {
  readonly parts: unknown; readonly lod: number; readonly own: Batch[]; readonly copies: THREE.Object3D[];
  waiting = true; failed = false;
  shown = 0; waited = 0; handed = 0; taken = false;
  rider: object | null = null;
  constructor(parts: unknown, lod: number, own: Batch[]) { this.parts = parts; this.lod = lod; this.own = own; this.copies = own.map((b) => b.mesh); }
}

export class ArrivingVehicles {
  readonly stats = { started: 0, finished: 0, gaveUp: 0 };
  private ctx: Host;
  private root: THREE.Object3D;
  private draws: DissolveDraws | null | undefined;
  private runs = new Map<Body, Run>();
  private now: Run | null = null;

  constructor(ctx: Host, root: THREE.Object3D) { this.ctx = ctx; this.root = root; }

  get active() { return asked.size > 0 || this.runs.size > 0; }
  get faint() { return this.now !== null && this.now.shown < 0.5; }
  get waiting() { return this.now !== null && this.now.waiting; }

  level(v: Body, l: number) {
    this.now = null;
    return this.runs.size ? this.runs.get(v)?.lod ?? l : l;
  }

  take(v: Body, parts: unknown, lod: number, whole: readonly Batch[], m: THREE.Matrix4, d: Float32Array, dt: number) {
    this.now = null;
    if (!this.active) return false;
    let run = this.runs.get(v);
    if (run && run.parts !== parts) { this.end(v, run); return false; }
    if (!run) {
      const at = asked.get(v);
      if (at === undefined) return false;
      asked.delete(v);
      run = this.begin(v, parts, lod, whole, at);
      if (!run) { delete v.popFade; return false; }
    }
    if (run.waiting) { if ((run.waited += dt) > PATIENCE) run.failed = true; }
    else run.shown = Math.min(1, run.shown + Math.min(STEP, Math.max(0, dt)) / SECONDS);
    if (run.failed) { this.stats.gaveUp++; this.end(v, run); return false; }
    if (run.shown >= 1) {
      if (run.handed >= HANDOVER || whole.every((b) => hasDrawn(b.mesh))) { this.stats.finished++; this.end(v, run); return false; }
      run.handed++;
      for (const b of whole) b.add(m, d);
    }
    const grime = d[GRIME];
    d[GRIME] = carry(grime, run.shown);
    for (const b of run.own) b.add(m, d);
    d[GRIME] = grime;
    run.taken = true;
    this.now = run;
    return true;
  }

  into(whole: readonly Batch[]): readonly Batch[] { return this.now?.own ?? whole; }

  seat(v: Body) {
    const run = this.now;
    if (!run || !v.rider || run.rider === v.rider) return;
    run.rider = v.rider;
    if (run.shown < 0.25) dissolveIn(this.ctx, v.rider);
  }

  private begin(v: Body, parts: unknown, lod: number, whole: readonly Batch[], at: number) {
    const { ctx } = this;
    if (ctx.time - at > STALE || !whole.length || !inView(ctx.camera, v)) return undefined;
    if (this.draws === undefined) this.draws = DissolveDraws.attach(ctx.renderer, ctx.scene, ctx.camera);
    const draws = this.draws;
    if (!draws) return undefined;
    const run = new Run(parts, lod, whole.map((b) => new Batch(b.mesh.geometry, b.mesh.material as THREE.Material, this.root)));
    for (const b of run.own) { b.mesh.userData.noOcclude = true; draws.mark(b.mesh, run); }
    this.runs.set(v, run);
    this.stats.started++;
    draws.use(true);
    return run;
  }

  private end(v: Body, run: Run) {
    this.runs.delete(v);
    if (this.now === run) this.now = null;
    delete v.popFade;
    for (const b of run.own) b.dispose();
    this.draws!.use(this.runs.size > 0);
  }

  count() {
    if (!this.active) return 0;
    let n = 0;
    for (const [v, run] of this.runs) { if (run.taken) n += run.own.length; else this.end(v, run); }
    for (const [v, at] of asked) if (this.ctx.time - at > STALE) { asked.delete(v); delete (v as Body).popFade; }
    return n;
  }

  flush(into: InstanceTable) {
    if (this.runs.size) for (const run of this.runs.values()) { run.taken = false; for (const b of run.own) b.flush(into); }
  }

  release(parts: unknown) { for (const [v, run] of this.runs) if (run.parts === parts) this.end(v, run); }
}
