import * as THREE from 'three';
import type { Dents } from '../dents.ts';
import type { Glows } from '../glow.ts';
import { haloShare, poolShare } from '../lightfade.ts';
import { BIT } from '../material.ts';
import type { P3 } from '../mesh.ts';
import type { Model } from '../model.ts';

const p = new THREE.Vector3(), eye = new THREE.Vector3(), inv = new THREE.Matrix4();

function pair(g: Glows, at: P3, dir: number, m: THREE.Matrix4, cam: THREE.Camera, dents: Dents | null, size: number, grow: number, light: number, gr: number, bl: number) {
  eye.copy(cam.position).applyMatrix4(inv.copy(m).invert());
  for (let sd = -1; sd <= 1; sd += 2) {
    const x = sd * at[0], dx = eye.x - x, dy = eye.y - at[1], dz = eye.z - at[2], d = Math.hypot(dx, dy, dz);
    const k = d > 1e-3 ? (dz * dir) / d : 0;
    if (k <= 0.1 || (dents && !dents.works(dir < 0, sd))) continue;
    const away = Math.min(1, Math.max(0, (d - 8) / 30)), a = k * Math.sqrt(k) * light * (0.8 + 0.2 * away) * haloShare(k), pull = 0.15 / d;
    g.flare(p.set(x + dx * pull, at[1] + dy * pull, at[2] + dz * pull).applyMatrix4(m), cam.quaternion, size + grow * away + d * 0.01, a, a * gr, a * bl);
  }
}

export function serviceLamps(g: Glows, M: Model, mask: number, body: THREE.Matrix4, aft: THREE.Matrix4, ground: THREE.Matrix4, cam: THREE.Camera, night: number, dents: Dents | null) {
  const big = M.spec.l > 7 ? 1.15 : 1;
  if (mask & BIT.head) pair(g, M.head, -1, body, cam, dents, 0.45 * big, 0.3, 0.1 + 0.55 * night, 0.97, 0.92);
  const brake = !!(mask & BIT.brake);
  if (!brake && !(mask & BIT.tail)) return;
  pair(g, M.tail, 1, aft, cam, dents, (brake ? 0.45 : 0.4) * big, 0.2, (brake ? 0.7 : 0.3) * Math.max(night, 0.35), 0.03, 0.02);
  const spill = brake && eye.z > M.tail[2] ? poolShare(night, Math.hypot(eye.x, eye.z - M.tail[2])) : 0;
  if (spill > 0 && dents?.share(false) !== 0) g.pool(ground, 0, M.tail[2] + 1, 4, 0.25 * night * spill, 0.01 * spill, 0.01 * spill);
}
