import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import { clamp, ease } from '../../packs/jobs/rules.ts';
import type { Shift } from '../../packs/jobs/shift.ts';
import type { Scenery, Thing } from '../../play-world/moving/scene.ts';
import type { Look } from './api.ts';
import { build, sizeOf } from './looks.ts';

interface Seat { g: THREE.Group; inner: THREE.Group; size: number; k: number; to: THREE.Vector3; toK: number; flying: boolean; gone?: boolean; phase: number }

const WIDE = 1.5, LONG = 1.9;

export class Bed {
    root = new THREE.Group();
    tilt = new THREE.Group();
  private sh: Shift<unknown>;
  private seats: Seat[] = [];
  squash = 0;
    scene?: Scenery;

  constructor(sh: Shift<unknown>) {
    this.sh = sh;
    const v = sh.ride, pickup = v.kind === 'pickup';
    sh.attach(this.root, 0, pickup ? v.size.y * 0.62 : v.size.y, pickup ? v.size.z * 0.31 : v.size.z * 0.08);
    this.root.add(this.tilt);
  }

  private arrange() {
    const n = this.seats.length, tall = (s: Seat) => (s.g.userData.m as THREE.Vector3).y;
    [...this.seats].sort((a, b) => tall(b) - tall(a)).forEach((s, i) => {
      const m = s.g.userData.m as THREE.Vector3;
      let x = 0, z = 0, w = WIDE, l = LONG, most = s.size >= 3 ? 1.6 : 1.15;
      if (s.size >= 3) { w = 2.7; l = 2.6; most = Math.min(most, 2.1 / Math.max(m.y, 0.1)); }
      else if (n === 2) { x = i ? 0.22 : -0.22; z = i ? 0.5 : -0.5; w = 1.25; l = 1.0; most = 0.95; }
      else if (n >= 3) { w = 0.85; l = 0.95; most = 0.85; x = i === 0 ? 0 : i === 1 ? -0.4 : 0.4; z = i === 0 ? -0.5 : 0.45; }
      s.to.set(x, 0, z);
      s.toK = clamp(Math.min(w / Math.max(m.x, 0.1), l / Math.max(m.z, 0.1)), Math.min(0.6, most), most);
    });
  }

  stow(look: Look, size: number, from: THREE.Vector3, yaw: number, delay = 0, model?: THREE.Group): THREE.Group {
    const sh = this.sh, g = new THREE.Group(), inner = (model?.userData.m ? model.children[0] as THREE.Group : model) ?? build(look, !sh.low, sh.s.ctx);
    inner.position.set(0, 0, 0); inner.rotation.set(0, 0, 0); inner.scale.setScalar(1);
    g.name = inner.name; g.userData.m = sizeOf(look); g.add(inner);
    sh.ride.object.updateMatrixWorld(true);
    const s: Seat = { g, inner, size, k: 1, to: new THREE.Vector3(), toK: 1, flying: true, phase: this.seats.length * 1.7 };
    this.seats.push(s); this.arrange();
    this.tilt.add(g);
    const a = this.tilt.worldToLocal(from.clone()), over = new THREE.Vector3(0, 1.6, 3), A = new THREE.Vector3(), B = new THREE.Vector3(), turn = wrapAngle(yaw - sh.ride.yaw);
    sh.stage.animate(0.7 + Math.min(0.4, a.length() / 30), (u) => {
      if (s.gone) return;
      const e = ease(u);
      g.position.lerpVectors(A.lerpVectors(a, over, e), B.lerpVectors(over, s.to, e), e);
      g.rotation.y = turn * (1 - e);
      s.k = 1 + (s.toK - 1) * e; g.scale.setScalar(s.k);
    }, () => { s.flying = false; sh.sound('drop'); sh.sound('bump_suspension', 0.8); this.squash = 1; sh.feel(0.35, 150); }, delay);
    return g;
  }

  unload(g: THREE.Object3D, p: XZ, delay = 0, keep: { id?: string; what?: string; leaves?: boolean } = {}) {
    const i = this.seats.findIndex((s) => s.g === g);
    if (i < 0) return;
    const sh = this.sh, s = this.seats[i];
    s.gone = true; this.seats.splice(i, 1); this.arrange();
    sh.ride.object.updateMatrixWorld(true);
    const over = this.root.localToWorld(new THREE.Vector3(0, 1.6, 3));
    sh.root.attach(g); g.rotation.set(0, g.rotation.y, 0); g.scale.setScalar(s.k); s.inner.rotation.set(0, 0, 0);
    const q = sh.s.ground(p), a = g.position.clone(), b = new THREE.Vector3(q.x, q.y, q.z), A = new THREE.Vector3(), B = new THREE.Vector3(), y0 = g.rotation.y;
    const kept: Thing | undefined = this.scene?.leave(g, p, keep);
    const fly = (u: number) => {
      const e = ease(u);
      g.position.lerpVectors(A.lerpVectors(a, over, e), B.lerpVectors(over, b, e), e);
      g.rotation.y = y0 + e; g.scale.setScalar(s.k + (1 - s.k) * e);
    }, land = () => { sh.S.audio?.play('drop', { at: g.position }); if (kept) this.scene!.settle(kept); };
    if (kept) this.scene!.animate(kept, 0.8, fly, land, delay);
    else { sh.stage.animate(0.8, fly, land, delay); sh.leaveProp(g); }
  }

  abandon() {
    for (const s of this.seats) { s.gone = true; s.g.position.copy(s.to); s.g.rotation.set(0, 0, 0); s.g.scale.setScalar(s.toK); }
    this.scene?.stow(this.sh.ride, this.root, this.seats.map((s) => s.g));
    this.seats = [];
  }

  empty() { for (const s of this.seats) s.g.removeFromParent(); this.seats = []; }

  paint(dt: number, x: number, z: number, t: number) {
    this.squash = Math.max(0, this.squash - dt * 4);
    const lx = clamp(x, -1.5, 1.5), lz = clamp(z, -1.5, 1.5);
    this.tilt.rotation.z = -lx * 0.16; this.tilt.rotation.x = -lz * 0.14; this.tilt.position.x = lx * 0.08;
    const f = 1 - Math.exp(-dt * 5), q = this.squash;
    for (const s of this.seats) {
      if (s.flying) continue;
      s.g.position.lerp(s.to, f); s.k += (s.toK - s.k) * f;
      s.g.scale.set(s.k * (1 + q * 0.04), s.k * (1 - q * 0.08), s.k * (1 + q * 0.04));
      s.inner.rotation.z = Math.sin(t * 9 + s.phase) * 0.02 * Math.min(1, Math.hypot(x, z));
    }
  }
}
