import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../audio/api.ts';
import type {} from '../../fx/api.ts';
import type {} from '../../player/api.ts';
import type { Layout, Plant, PlantKind } from '../layout.ts';
import type { Batch } from '../shading.ts';
import { Crusher, type Crush } from './crush.ts';

interface Host {
  layout: Pick<Layout, 'plantsNear'>;
  plants: Map<PlantKind, { lods: Batch[][]; casters: Batch[] }[]>;
  regrow(p: Plant): void;
  refill(): void;
}

export class CrushView {
  readonly crusher: Crusher;
  private ctx: Ctx; private host: Host;
  private frustum = new THREE.Frustum(); private clip = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 2.5);
  private framed = false; private due = false; private heard = -9;

  constructor(ctx: Ctx, host: Host) {
    this.ctx = ctx; this.host = host;
    this.crusher = new Crusher(ctx.physics, host.layout, {
      striker: () => { const p = ctx.services.player; return p?.mode === 'drive' ? p.vehicle : null; },
      hit: (e) => this.hit(e),
      redraw: (p) => { host.regrow(p); this.due = true; },
      seen: (x, y, z) => this.seen(x, y, z),
    });
  }

  private hit({ p, dx, dz, speed, v }: Crush) {
    const { fx, audio, player } = this.ctx.services, k = Math.min(1, speed / 18);
    const at = { x: p.x, y: p.y + p.sy * 0.6, z: p.z }, carry = { x: dx * speed * 0.45, y: 2.5, z: dz * speed * 0.45 };
    fx?.burst('leaves', at, { count: Math.round(20 + 25 * k), radius: Math.max(0.7, p.sz / 2), scale: 1.6, color: '#557f30', dir: { x: dx, y: 0.6, z: dz }, velocity: carry });
    fx?.burst('dust', { x: p.x, y: p.y + 0.3, z: p.z }, { count: 3, scale: 0.8, velocity: { x: carry.x * 0.5, y: 0, z: carry.z * 0.5 } });
    if (this.ctx.time - this.heard < 0.18) return;
    this.heard = this.ctx.time;
    audio?.play('hit_hedge', { at, volume: 0.6 + 0.5 * k, pitch: 0.9 + p.seed * 0.2 });
    if (v === player?.vehicle) player.shake(0.06 + 0.1 * k);
  }

  private seen(x: number, y: number, z: number) {
    if (!this.framed) {
      const cam = this.ctx.camera;
      cam.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
      this.framed = true;
    }
    this.ball.center.set(x, y, z);
    return this.frustum.intersectsSphere(this.ball);
  }

  drawn() {
    if (!this.crusher.size) return;
    const all = new Set<Batch>();
    for (const kind of ['hedge', 'shrub'] as const) for (const m of this.host.plants.get(kind) ?? []) for (const b of [...m.lods.flat(), ...m.casters]) all.add(b);
    this.crusher.pressDrawn(all);
  }

  update(dt: number) {
    const p = this.ctx.services.player?.position ?? this.ctx.camera.position;
    this.framed = false;
    this.crusher.update(dt, p.x, p.z);
    if (this.due) { this.due = false; this.host.refill(); }
  }
}
