import { Quaternion, Vector3 } from 'three';
import { GROUP, groups, RAPIER, type Physics, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Pose, PropProfile } from '../api.ts';

const THICK = 0.38, LONG = 0.6, VOLUME = 0.12;
export const RISE = 0.4;
const SLENDER = new Set(['lamp', 'sign', 'fence', 'pole']);
const SINK = 0.3;
const CLEAR = 0.2;

const BLOCKS = groups(GROUP.resting, GROUP.player);
const PEOPLE = groups(GROUP.all, GROUP.player);

interface Block { col: RAPIER.Collider | null; desc: RAPIER.ColliderDesc; at: V3; rot: Quaternion; room: RAPIER.Cuboid; id: string }

export function hefty({ x, y, z }: Readonly<V3>) {
  return Math.min(x, y, z) >= THICK && Math.max(x, y, z) >= LONG && x * y * z >= VOLUME;
}

export interface Lying {
  id: string; profile: PropProfile; panel: boolean;
  size: V3; pose: Pose; com: V3; top: number;
  down: boolean; asleep: boolean; shattered: boolean;
}

export const bulky = (t: Pick<Lying, 'profile' | 'panel' | 'size'>) => !t.panel && !SLENDER.has(t.profile.family) && hefty(t.size);

const Q = new Quaternion(), axes = [new Vector3(), new Vector3(), new Vector3()];

export function footprint(q: Quaternion, size: Readonly<V3>) {
  axes[0].set(size.x / 2, 0, 0).applyQuaternion(q);
  axes[1].set(0, size.y / 2, 0).applyQuaternion(q);
  axes[2].set(0, 0, size.z / 2).applyQuaternion(q);
  let lead = axes[0];
  for (const a of axes) if (Math.hypot(a.x, a.z) > Math.hypot(lead.x, lead.z)) lead = a;
  const n = Math.hypot(lead.x, lead.z) || 1, ux = lead.x / n, uz = lead.z / n;
  let along = 0, across = 0, up = 0;
  for (const a of axes) {
    along += Math.abs(a.x * ux + a.z * uz);
    across += Math.abs(a.z * ux - a.x * uz);
    up += Math.abs(a.y);
  }
  return { along, across, up, yaw: Math.atan2(-uz, ux) };
}

export class Resting {
  private ph: Physics;
  private blocks = new Map<object, Block>();
  private waiting = new Set<Block>();

  constructor(ph: Physics) { this.ph = ph; }

  lay(key: object, id: string, mid: Readonly<V3>, q: Quaternion, size: Readonly<V3>) {
    this.drop(key);
    if (!hefty(size)) return;
    const f = footprint(q, size);
    if (f.up * 2 < RISE) return;
    const hy = f.up + SINK / 2, at = { x: mid.x, y: mid.y - SINK / 2, z: mid.z }, rot = new Quaternion(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));
    const desc = RAPIER.ColliderDesc.cuboid(f.along, hy, f.across).setTranslation(at.x, at.y, at.z).setRotation(rot).setCollisionGroups(BLOCKS);
    const b: Block = { col: null, desc, at, rot, room: new RAPIER.Cuboid(f.along + CLEAR, hy, f.across + CLEAR), id };
    this.blocks.set(key, b); this.waiting.add(b);
    this.settle();
  }

  rest(t: Lying) {
    if (!t.down || !t.asleep || t.shattered || !bulky(t)) { this.drop(t); return; }
    this.lay(t, t.id, t.com, Q.set(t.pose.qx, t.pose.qy, t.pose.qz, t.pose.qw), t.size);
  }

  drop(key: object) {
    const b = this.blocks.get(key);
    if (!b) return;
    if (b.col) this.ph.remove(b.col);
    this.blocks.delete(key); this.waiting.delete(b);
  }

  settle() {
    if (!this.waiting.size) return;
    for (const b of this.waiting) {
      if (this.ph.world.intersectionWithShape(b.at, b.rot, b.room, undefined, PEOPLE)) continue;
      b.col = this.ph.tag(this.ph.world.createCollider(b.desc), { kind: 'debris', id: b.id });
      this.waiting.delete(b);
    }
  }
}

export class Follow<P extends { c: V3; q: Quaternion; still: boolean }> {
  private resting: Resting | null;
  private laid = new Set<P>();
  private half: (p: P) => Readonly<V3> | null;
  private size: V3 = { x: 0, y: 0, z: 0 };

  constructor(ph: Partial<Physics>, half: (p: P) => Readonly<V3> | null) {
    this.resting = ph.world && ph.tag && ph.remove ? new Resting(ph as Physics) : null;
    this.half = half;
  }

  track(p: P, still = p.still) {
    if (!this.resting) return;
    const laid = this.laid.has(p);
    if (laid === still) return;
    if (!still) { this.drop(p); return; }
    this.laid.add(p);
    const h = this.half(p);
    if (!h) return;
    this.size.x = h.x * 2; this.size.y = h.y * 2; this.size.z = h.z * 2;
    this.resting.lay(p, 'loose', p.c, p.q, this.size);
  }

  drop(p: P) { if (this.laid.delete(p)) this.resting!.drop(p); }
  settle() { this.resting?.settle(); }
}

const along: V3 = { x: 0, y: 0, z: 0 };
export function railed(v: Vehicle): Readonly<V3> | null {
  if (!v.kinematic || !(Math.abs(v.speed) >= 0.15) || v.kind === 'bike' || v.kind === 'scooter') return null;
  along.x = -Math.sin(v.yaw) * v.speed; along.z = -Math.cos(v.yaw) * v.speed;
  return along;
}
