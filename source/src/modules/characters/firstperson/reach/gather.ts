
import * as THREE from 'three/webgpu';
import { clamp, ease, mix, orient } from '../hold/hand.ts';
import type { Frame, Kit } from '../types.ts';
import { Arm, arch, curve, glide, scatter } from './arm.ts';
import { bend, canStoop, unbend } from './stoop.ts';

const V = () => new THREE.Vector3();
const p0 = V(), p1 = V(), p2 = V(), p3 = V(), a = V(), F = V(), N = V(), right = V(), up = V(), fwd = V(), pole = V();
const inv = new THREE.Matrix4(), q = new THREE.Quaternion(), q1 = new THREE.Quaternion();

export class Gather {
  private arm = new Arm();
  private sx = 0; private sy = 0; private count = 0; private vary = 0; private bends = false;

  begin(f: Frame, side: number, at: THREE.Vector3 | null) {
    this.arm.begin(side); this.vary = scatter(++this.count, 5);
    const cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360), x = this.arm.x;
    this.sx = 0.3; this.sy = -0.95;
    if (at) {
      a.copy(at).applyMatrix4(inv.copy(cam.matrixWorld).invert());
      if (a.z < -0.2) { this.sx = clamp((x * a.x) / -a.z / tan, 0.05, 0.7); this.sy = clamp(a.y / -a.z / tan - 0.25, -1.05, -0.75); }
    }
    this.bends = f.view === 'foot' && canStoop((f.player as { cam?: object }).cam);
  }
  end() { if (this.bends) unbend(this); this.bends = false; }

  pose(f: Frame, k: Kit, u: number, fade: number) {
    const A = this.arm.read(f, k), cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360), x = A.x, g = A.g;
    right.setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(x); up.setFromMatrixColumn(cam.matrixWorld, 1); fwd.setFromMatrixColumn(cam.matrixWorld, 2).negate();
    const go = clamp(u / 0.42), shut = ease(0.38, 0.54, u), back = clamp((u - 0.52) / 0.48);
    const out = glide(go) * (1 - glide(back)) * fade;
    if (this.bends) bend(this, 0.18 * out, 0.08 * out, 0.04 * out);

    const d = 0.5;
    p3.set(x * this.sx * tan * d, this.sy * tan * d, -d).applyMatrix4(cam.matrixWorld);
    p0.set(x * 0.3, -0.3 * tan - 0.18, -0.3).applyMatrix4(cam.matrixWorld);
    if (back <= 0) {
      p1.lerpVectors(p0, p3, 0.5).addScaledVector(right, 0.06 + 0.02 * this.vary).addScaledVector(up, 0.12);
      p2.copy(p3).addScaledVector(up, 0.1).addScaledVector(right, 0.04);
      curve(p0, p1, p2, p3, glide(go), A.W);
    } else {
      p1.copy(p3).addScaledVector(up, 0.12).addScaledVector(fwd, -0.08);
      p2.copy(p0).addScaledVector(up, 0.1);
      curve(p3, p1, p2, p0, glide(back), A.W);
    }
    A.home.set(x * 0.17, -0.3 * tan - 0.15, -0.12).applyMatrix4(cam.matrixWorld);
    pole.set(0, 0, 0).addScaledVector(right, 0.5).addScaledVector(up, -1).addScaledVector(fwd, -0.25).normalize();
    A.follow(A.W, 0.72, 0.12, f.dt);
    A.pole.copy(pole); A.chain(0.84, 0.62);
    const turn = glide(back * 1.4);
    N.set(0, 0, 0).addScaledVector(right, -mix(0.45, 0.9, turn)).addScaledVector(up, mix(-0.8, -0.3, turn)).addScaledVector(fwd, 0.3);
    A.along(N, mix(-0.15, 0.15, shut), 0.08, q);
    F.copy(A.fore).addScaledVector(up, 0.2 * arch(go));
    orient(F, N, q1); A.q.slerpQuaternions(q, q1, 0.3);

    const open = ease(0.05, 0.3, u);
    if (shut <= 0) A.shape('relaxed', 'open', 0.75 * open);
    else A.shape('open', 'loose', mix(0.25, 0.95, shut) * (1 - 0.5 * ease(0.5, 1, back)));
    g.curl.fill(0);
    for (let i = 0; i < 4; i++) g.curl[i] = 0.12 * (1 - shut) * open * (0.5 + i * 0.25);
    A.write(f, k, ease(0, 0.12, u) * (1 - ease(0.88, 1, u)) * fade);
    return out;
  }
}
