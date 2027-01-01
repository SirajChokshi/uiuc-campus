
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Figure } from '../hero-crowd.ts';

const EVERY = 0.5;
const FAR = 60;

interface Waiting { f: Figure; actor: Actor; y: number }

export class Lingerers<T extends Waiting> {
  private ctx: Ctx;
  private home: (f: Figure) => void;
  private list: T[] = [];
  private offs = new WeakMap<T, Figure['off']>();
  private t = 0;
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  private ball = new THREE.Sphere(new THREE.Vector3(), 2);

  constructor(ctx: Ctx, home: (f: Figure) => void) { this.ctx = ctx; this.home = home; }

  move(level: number, left: T[], fresh: boolean, room: number): T[] {
    const all = [...this.waiting(), ...left], back: T[] = [];
    this.list = []; this.t = EVERY;
    for (const s of all) {
      if (fresh || s.actor.state !== 'idle') this.home(s.f);
      else if (s.f.p.level === level && back.length < room) back.push(s);
      else {
        const n = (s.actor.ped as Agent | undefined)?.npc;
        if (n) n.opts.anyFloor = true;
        this.offs.set(s, s.f.off); this.list.push(s);
      }
    }
    return back;
  }

  private waiting() { return (this.list = this.list.filter((s) => s.f.off && s.f.off === this.offs.get(s))); }
  sendHome() { for (const s of this.waiting().splice(0)) this.home(s.f); }

  update(dt: number) {
    if (!this.list.length || (this.t -= dt) > 0) return;
    this.t = EVERY;
    const c = this.ctx.camera;
    if (c) { c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth); }
    for (const s of [...this.waiting()]) {
      const st = s.actor.state, p = s.actor.position;
      if (st === 'removed' || (st === 'idle' && !this.sees([p.x, p.z], s.y) && !this.sees(s.f.p.at, s.f.p.y))) this.home(s.f);
    }
  }

  private sees([x, z]: XZ, y: number) {
    const c = this.ctx.camera?.position, me = this.ctx.services.player.position;
    if (!c || Math.hypot(x - me.x, z - me.z) > FAR + 1) return false;
    this.ball.center.set(x, y + 0.9, z);
    if (this.ball.center.distanceTo(c) < 4) return true;
    if (!this.frustum.intersectsSphere(this.ball)) return false;
    for (const up of [1.65, 1]) {
      const dx = x - c.x, dy = y + up - c.y, dz = z - c.z, l = Math.hypot(dx, dy, dz);
      if (!this.ctx.physics.raycast(c, { x: dx / l, y: dy / l, z: dz / l }, l - 0.6, GROUP.static)) return true;
    }
    return false;
  }
}
