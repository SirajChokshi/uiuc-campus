import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SoundHandle } from '../../audio/api.ts';
import type { FxEmitter } from '../../fx/api.ts';

const N = 14;

export class Hose {
  private ctx: Ctx;
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicNodeMaterial>;
  private pos = new Float32Array(N * 18);
  private wet: FxEmitter | undefined; private steam: FxEmitter | undefined;
  private rush: SoundHandle | undefined; private hiss: SoundHandle | undefined;
  private at = { x: 0, y: 0, z: 0 };
  private t = 0; private head = 0; private tail = 0;
  on = true;

  constructor(ctx: Ctx, to: V3) {
    this.ctx = ctx;
    Object.assign(this.at, { x: to.x, y: to.y, z: to.z });
    const g = new THREE.BufferGeometry(), idx: number[] = [], col: number[] = [];
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), a = 0.85 - u * 0.5;
      for (let k = 0; k < 6; k++) col.push(0.85, 0.93, 1, k % 3 === 1 ? a : 0);
      if (i) for (const k of [0, 1, 3, 4]) { const p = (i - 1) * 6 + k, q = i * 6 + k; idx.push(p, p + 1, q, q, p + 1, q + 1); }
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.name = 'responder-hose'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
    this.mesh.material.color.setScalar(1 - 0.6 * (ctx.services.env?.night ?? 0));
    ctx.scene.add(this.mesh);
    const { fx, audio } = ctx.services, src = () => (this.on && this.head > 0.8 ? this.at : null);
    this.wet = fx?.emit('splash', src, { rate: 30, scale: 1.2, radius: 0.5 });
    this.steam = fx?.emit('steam', src, { rate: 10, scale: 1.4, radius: 0.6 });
    this.rush = audio?.loop('fountain', { at: this.at, volume: 0.9 });
    this.hiss = audio?.loop('steam', { at: this.at, volume: 0.5 });
  }

  update(dt: number, from: V3, to: V3) {
    this.t += dt;
    this.head = Math.min(1, this.head + dt * 3);
    if (!this.on) {
      this.rush?.stop(); this.hiss?.stop(); this.rush = this.hiss = undefined;
      if ((this.tail += dt * 3) >= 1) return false;
    }
    const dx0 = to.x - from.x, dz0 = to.z - from.z, l0 = Math.hypot(dx0, dz0) || 1, sway = Math.sin(this.t * 2.2) * 0.45;
    this.at.x = to.x - (dz0 / l0) * sway; this.at.y = to.y; this.at.z = to.z + (dx0 / l0) * sway;
    const dx = this.at.x - from.x, dz = this.at.z - from.z, len = Math.hypot(dx, dz) || 1, sx = -dz / len, sz = dx / len, arc = 0.15 + len * 0.07;
    const p = this.pos;
    for (let i = 0; i < N; i++) {
      const u = this.tail + (i / (N - 1)) * (this.head - this.tail);
      const x = from.x + dx * u, z = from.z + dz * u, y = from.y + (this.at.y - from.y) * u + arc * 4 * u * (1 - u);
      const w = (0.03 + 0.07 * Math.min(1, u * 5) + u * u * 0.5) * (1 + 0.2 * Math.sin(u * 20 - this.t * 28)), o = i * 18;
      p[o] = x - sx * w; p[o + 1] = y; p[o + 2] = z - sz * w; p[o + 3] = x; p[o + 4] = y; p[o + 5] = z; p[o + 6] = x + sx * w; p[o + 7] = y; p[o + 8] = z + sz * w;
      p[o + 9] = x; p[o + 10] = y - w; p[o + 11] = z; p[o + 12] = x; p[o + 13] = y; p[o + 14] = z; p[o + 15] = x; p[o + 16] = y + w; p[o + 17] = z;
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    return true;
  }

  dispose() {
    this.wet?.stop(); this.steam?.stop(); this.rush?.stop(); this.hiss?.stop();
    this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose();
  }
}
