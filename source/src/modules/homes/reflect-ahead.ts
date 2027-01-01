import * as THREE from 'three/webgpu';
import { passOf, type PreparePass } from '../../core/prepare-pass.ts';
import { covered } from '../../core/warmup.ts';
import type { Ctx } from '../../core/types.ts';

const PATIENCE = 12;

type Keep = (THREE.Object3D | null | undefined)[];
export type Isolate = (keep: Keep, at: THREE.Vector3, draw: () => void) => void;

export class Ahead {
  private ctx: Ctx;
  private pass: PreparePass;
  private scratch: THREE.RenderTarget;
  private isolate: Isolate;
  private eye = new THREE.PerspectiveCamera();
  private polling = false;
  private since = -1; private tried = -1;
  private culled: THREE.Object3D[] = [];
  private at = new THREE.Vector3();
  gaveUp = false;

  static of(ctx: Ctx, scratch: THREE.RenderTarget | undefined, isolate: Isolate) {
    const pass = scratch && !ctx.config.capture ? passOf(ctx.renderer) : undefined;
    return pass ? new Ahead(ctx, pass, scratch!, isolate) : null;
  }

  private constructor(ctx: Ctx, pass: PreparePass, scratch: THREE.RenderTarget, isolate: Isolate) {
    this.ctx = ctx; this.pass = pass; this.scratch = scratch; this.isolate = isolate;
    this.eye.coordinateSystem = ctx.renderer.coordinateSystem;
  }

  private lift = (o: THREE.Object3D) => { if (o.frustumCulled) { o.frustumCulled = false; this.culled.push(o); } };

  ok(keep: Keep) {
    const { ctx, pass, eye } = this, r = ctx.renderer;
    if (this.since < 0) this.since = ctx.time;
    if (this.tried === pass.frame) return false;
    this.tried = pass.frame;
    this.at.setFromMatrixPosition(ctx.camera.matrixWorld);
    const done = this.polling ? pass.state() === true : pass.step(eye, () => {
      try {
        for (const o of keep) o?.traverseVisible(this.lift);
        this.isolate(keep, this.at, () => { r.setRenderTarget(this.scratch); r.render(ctx.scene, eye); });
      } finally {
        for (const o of this.culled) o.frustumCulled = true;
        this.culled.length = 0;
      }
    }, covered());
    this.polling = !done && pass.state() === false;
    if (!done && !(this.gaveUp = ctx.time - this.since > PATIENCE)) return false;
    this.reset();
    return true;
  }

  reset() { this.polling = false; this.since = this.tried = -1; this.pass.forget(); }
}
