import * as THREE from 'three';
import { INSTANCE, type Batch } from '../batch.ts';
import type { Dents } from '../dents.ts';
import type { Model, Part } from '../model.ts';
import type { Car } from '../vehicle.ts';
import { cutBumper, packBand, type Bumper } from './bumper.ts';

export interface Lender {
  pick(m: Model, l: number): number;
  batches(parts: Part[], l: number): Batch[];
  drop(parts: Part[]): void;
  shadow(m: THREE.Matrix4, w: number, l: number): void;
}

export interface Shed { cut: Bumper; batches: Batch[]; frame: THREE.Matrix4; data: Float32Array }

const FLIP = new THREE.Matrix4().makeRotationY(Math.PI), m4 = new THREE.Matrix4();

export class Sheds {
  private cuts = new Map<Part[], Map<number, Shed | null>>();
  private lent: Lender | null;

  constructor(lent: Lender | null) { this.lent = lent; }

  get on() { return !!this.lent; }

  tear(v: Car, d: Dents, end: number): Shed | null {
    const m = v.model;
    if (!this.lent || !m?.lods?.[1] || /plow/.test(m.key)) return null;
    const l = this.lent.pick(m, 1), from = m.lods[l];
    let by = this.cuts.get(from);
    if (!by) this.cuts.set(from, (by = new Map()));
    let s = by.get(end);
    if (s === undefined) {
      const cut = cutBumper(m, from, end);
      s = null;
      if (cut) {
        this.lent.batches(from, l);
        const frame = new THREE.Matrix4().makeTranslation(-cut.mid[0], -cut.mid[1], -cut.mid[2]);
        if (end < 0) frame.premultiply(FLIP);
        s = { cut, batches: this.lent.batches(cut.parts, l), frame, data: new Float32Array(INSTANCE) };
      }
      by.set(end, s);
    }
    if (!s) return null;
    d.bare = packBand(s.cut.band);
    const D = new Float32Array(INSTANCE), spec = m.spec;
    D[0] = v.color.r; D[1] = v.color.g; D[2] = v.color.b; D[3] = v.health <= 0 ? 1 : Math.min(0.85, (1 - v.health / 100) * 0.85);
    D[5] = spec.l / 2; D[8] = v.dirt ?? 0; D[15] = spec.w / 2;
    const at = end > 0 ? 16 : 18;
    D[at] = Math.min(0.4, Math.max(0.25, d.zones[at - 16])); D[at + 1] = Math.min(0.4, Math.max(0.25, d.zones[at - 15]));
    return { ...s, data: D };
  }

  draw(s: Shed, m: THREE.Matrix4, at: THREE.Vector3, floor: number, yaw: number, k: number) {
    m4.multiplyMatrices(m, s.frame);
    for (const b of s.batches) b.add(m4, s.data);
    if (at.y - floor < 0.4) this.lent?.shadow(m4.makeRotationY(yaw).setPosition(at.x, floor, at.z), s.cut.size[0] * k, Math.max(0.3, s.cut.size[1]) * k);
  }

  release(parts: Part[]) {
    const by = this.cuts.get(parts);
    if (!by) return false;
    this.cuts.delete(parts);
    for (const s of by.values()) if (s) { this.lent?.drop(s.cut.parts); for (const q of s.cut.parts) q.geo.dispose(); }
    return true;
  }
}

interface Loose { at: THREE.Vector3; vel: THREE.Vector3; turn: THREE.Quaternion; flat: THREE.Quaternion; spin: THREE.Vector3; floor: number; age: number; still: boolean; car: Car }
const UP = new THREE.Vector3(0, 1, 0), dq = new THREE.Quaternion();

export function shove(q: Loose, cars: readonly Car[], r: number) {
  if (q.age < 1.2 || q.at.y - q.floor > 0.5) return;
  for (const v of cars) {
    const sp = v.speed;
    if (Math.abs(sp) < 1 || v.spec.two) continue;
    const dx = q.at.x - v.position.x, dz = q.at.z - v.position.z, hl = v.spec.l / 2 + r * 0.4, hw = v.spec.w / 2 + r * 0.4;
    if (Math.abs(dx) > hl + 1 || Math.abs(dz) > hl + 1 || Math.abs(v.position.y - q.at.y) > 1.5) continue;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), along = dx * fx + dz * fz, across = dz * fx - dx * fz;
    if (Math.abs(along) > hl || Math.abs(across) > hw) continue;
    const way = Math.sign(sp), side = across < 0 ? -1 : 1, hit = Math.min(14, Math.abs(sp));
    if (along * way < 0) continue;
    const vx = (fx * way * 0.9 - fz * side * 0.7) * hit, vz = (fz * way * 0.9 + fx * side * 0.7) * hit;
    if ((q.vel.x - vx) * fx * way + (q.vel.z - vz) * fz * way > 0) continue;
    q.vel.set(vx, Math.min(2.5, 0.6 + hit * 0.15), vz);
    q.at.y = Math.max(q.at.y, q.floor) + 0.02;
    dq.setFromAxisAngle(UP, side * way * (0.5 + hit * 0.08));
    q.flat.premultiply(dq);
    q.spin.set(0, side * way * 4, 0);
    q.still = false;
    return;
  }
}
