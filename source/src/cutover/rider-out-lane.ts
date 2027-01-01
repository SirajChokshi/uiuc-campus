
import type * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../core/pipelines.ts';
import { hushMesh, unhush } from '../core/popin/cost-ready.ts';
import { behindArms, stoodFor } from '../modules/characters/move-popin/arms.ts';
import type { Any, Lane } from './api.ts';

export const PATIENCE = 60;

const draws = (o: THREE.Object3D): o is THREE.Mesh => !!(o as THREE.Mesh).isMesh && o.visible && ((o as THREE.Mesh).material as THREE.Material).visible !== false;

export class WholeAhead {
  private find: () => Pacing | undefined;
  private pace: Pacing | undefined;
  private out: THREE.Object3D | null = null;
  private mine: THREE.Mesh[] = [];
  private of: THREE.Object3D | null = null;
  private since = 0;

  private stood: (g: THREE.Object3D) => boolean;

  constructor(find: () => Pacing | undefined, stood: (g: THREE.Object3D) => boolean = () => true) { this.find = find; this.stood = stood; }

  send(g: THREE.Object3D | null) {
    this.back();
    if (!g || g.visible || !g.parent?.visible) return;
    if (!this.pace && (this.pace = this.find())) this.pace.follow(() => this.back());
    const p = this.pace;
    if (!p?.pacing) return;
    let owed = false;
    for (const o of g.children) if (draws(o) && !p.drew(o)) { owed = true; break; }
    if (!owed) return;
    if (this.of !== g) { this.of = g; this.since = p.frames; }
    if (p.frames - this.since > PATIENCE) return;
    for (const o of g.children) {
      if (!draws(o)) continue;
      const was = o.onBeforeRender;
      hushMesh(o);
      if (o.onBeforeRender !== was) this.mine.push(o);
      o.castShadow = false;
    }
    g.visible = true; g.updateMatrixWorld(true);
    this.out = g;
  }

  back() {
    if (!this.out) return;
    if (this.stood(this.out)) this.out.visible = false;
    this.out = null;
    for (const m of this.mine) unhush(m);
    this.mine.length = 0;
  }
}

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture) return;
    const off = ctx.events.on('game:ready', () => {
      off();
      const pace = pacingOf(ctx.renderer);
      if (!pace) return;
      const ahead = new WholeAhead(() => pace, stoodFor), scene: Any = ctx.scene, was = scene.onBeforeRender;
      scene.onBeforeRender = function (this: Any, r: Any, s: Any, c: Any, ...rest: Any[]) {
        was.call(this, r, s, c, ...rest);
        if (c === ctx.camera && !r?._precompilationState) ahead.send(behindArms());
      };
    });
  },
};
