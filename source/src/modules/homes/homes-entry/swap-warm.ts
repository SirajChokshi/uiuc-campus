import type * as THREE from 'three/webgpu';
import { aheadOf, type Preparation } from '../../../core/prepare-ahead.ts';
import type { Ctx } from '../../../core/types.ts';
import { FirstBinds } from './first-bind.ts';
import { swapProbe } from './swap-probe.ts';

type Any = any;

export const SETTLE_S = 0.6;

const jobs = new WeakMap<THREE.Object3D, Preparation>();

export function warmAhead(ctx: Pick<Ctx, 'renderer' | 'camera'>, o: THREE.Object3D | null | undefined, seconds = 4) {
  if (!o || !swapProbe.on || jobs.has(o)) return;
  const ahead = aheadOf(ctx.renderer);
  if (ahead) jobs.set(o, ahead.prepare({ roots: [o], passes: ['view', 'shadow'], eye: ctx.camera.position, seconds }));
}
export function dropWarm(o: THREE.Object3D) { jobs.get(o)?.stop(); jobs.delete(o); }

export class FirstBind {
  private be: Any;
  private bound = new WeakSet<object>();
  private fresh = false;
  private busy = false;
  private turn = 0;

  constructor(be: Any) { this.be = be; }

  bind(ro: Any) {
    const p = ro.pipeline;
    if (!p || this.bound.has(p)) return;
    const be = this.be, d = be.get(ro.context), gpu = be.get(p)?.pipeline;
    if (!gpu || !d?.currentPass || !d.currentSets) return;
    this.bound.add(p);
    if (FirstBinds.paid(be, p)) return;
    this.fresh = true;
    d.currentPass.setPipeline(gpu);
    d.currentSets.pipeline = gpu;
  }

  settled() {
    if (this.busy) return false;
    if (!this.fresh) return true;
    this.fresh = false;
    const q = this.be.device?.queue;
    if (typeof q?.onSubmittedWorkDone !== 'function') return true;
    const n = ++this.turn, done = () => { if (n === this.turn) this.busy = false; };
    this.busy = true;
    setTimeout(() => { try { q.onSubmittedWorkDone().then(done, done); } catch { done(); } }, 0);
    return false;
  }

  reset() { this.turn++; this.busy = this.fresh = false; }
}
