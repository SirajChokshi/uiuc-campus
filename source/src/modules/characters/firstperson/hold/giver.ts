import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { ROW } from '../../material.ts';
import { addBend, arm } from '../../motionfx/pose.ts';
import type { PoseFrame, PoseHook } from '../../motionfx/registry.ts';
import { CHEST, HEAD, NECK, SPINE, hand, sx, upper, type Rig } from '../../rig.ts';
import { clamp, damp, ease } from './hand.ts';

const V = () => new THREE.Vector3();

interface Body {
  object: THREE.Object3D; hero?: boolean; posed?: boolean;
  live?: { rig: Rig; hooks?: PoseHook[] } | null;
  m?: { slot: number };
  R?: { data: Float32Array };
}

function bodyAt(ctx: Ctx, at: { x: number; z: number }): Body | null {
  const all = ctx.services.characters?.drawn?.().bodies as unknown as Body[] | undefined;
  if (!all) return null;
  let best: Body | null = null, near = 0.5;
  for (let i = 0; i < all.length && i < 24; i++) {
    const b = all[i];
    if (b.hero || !b.live || !b.posed) continue;
    const e = b.object.matrixWorld.elements, d = Math.hypot(e[12] - at.x, e[14] - at.z);
    if (d < near) { near = d; best = b; }
  }
  return best;
}

const at = V(), elbow = V(), palm = V(), point = V(), mid = V(), m4 = new THREE.Matrix4(), inv = new THREE.Matrix4(), goal = V();

export class Partner {
  private body: Body | null = null;
  private live: Body['live'] = null;
  half = V();
  w = 0; out = 0;
  to = V(); follow = 0;
  held = V(); yaw = 0;
  stale = 9;
  private local = V(); private reachOut = 0;

  private hook: PoseHook = (r, f) => this.pose(r, f);

  get on() { return !!this.body; }
  get ready() { return !!this.body && this.stale < 0.25; }

  join(ctx: Ctx, p: { x: number; z: number }, half: THREE.Vector3) {
    const b = bodyAt(ctx, p);
    if (b && b === this.body && b.live === this.live) { this.half.copy(half); return true; }
    this.leave();
    if (!b?.live?.hooks) return false;
    this.body = b; this.live = b.live; this.half.copy(half);
    this.w = this.out = this.follow = this.reachOut = 0; this.stale = 9;
    b.live.hooks.push(this.hook);
    return true;
  }
  leave() {
    const H = this.live?.hooks;
    if (H) { const i = H.indexOf(this.hook); if (i >= 0) H.splice(i, 1); }
    this.body = this.live = null; this.w = this.follow = 0; this.stale = 9;
  }

  private frame(out: THREE.Matrix4) {
    const b = this.body!, d = b.R?.data, o = (b.m?.slot ?? 0) * ROW * 4;
    out.copy(b.object.matrixWorld);
    if (d) { const s = d[o + 7] || 1; out.multiply(m4.makeTranslation(d[o], d[o + 1], d[o + 2])).multiply(m4.makeRotationY(d[o + 3])).multiply(m4.makeScale(s, s, s)); }
    return out;
  }
  private world = new THREE.Matrix4();

  update(dt: number) {
    if (!this.body) return;
    if (this.body.live !== this.live || !this.body.posed) { this.leave(); return; }
    this.stale += dt;
    this.frame(this.world);
    this.held.copy(this.local).applyMatrix4(this.world);
    const e = this.world.elements;
    this.yaw = Math.atan2(e[8], e[10]);
  }

  private pose(r: Rig, f: PoseFrame) {
    this.stale = 0;
    const s = f.scale || 1, k = ease(0, 1, this.w);
    this.reachOut += (this.out - this.reachOut) * damp(10, Math.min(f.dt, 0.1));
    const o = this.reachOut;
    const lean = (0.04 + 0.2 * o) * k;
    if (lean > 0.002) {
      addBend(r, SPINE, lean * 0.5); addBend(r, CHEST, lean * 0.5);
      addBend(r, NECK, -lean * 0.3 + 0.05 * k); addBend(r, HEAD, -lean * 0.4 + 0.08 * k);
      r.fk(SPINE);
    }
    const hx = this.half.x / s, hy = this.half.y / s, hz = this.half.z / s;
    const chest = r.at[CHEST], sh = r.at[upper(1)];
    mid.set(chest.x * 0.5, sh.y - 0.26 + 0.1 * o + hy * 0.3, chest.z - 0.2 - hz - 0.2 * o);
    if (this.follow > 0 && this.body) {
      inv.copy(this.frame(this.world)).invert();
      goal.copy(this.to).applyMatrix4(inv);
      at.set(chest.x, sh.y - 0.12, chest.z);
      goal.sub(at);
      const far = goal.length(), most = 0.56;
      if (far > most) goal.multiplyScalar(most / far);
      goal.add(at);
      mid.lerp(goal, clamp(this.follow));
    }
    this.local.copy(mid);
    if (k < 0.002) return;
    for (let i = 0; i < 2; i++) {
      const x = sx(i);
      at.set(mid.x + x * (hx + 0.035), mid.y - hy * 0.6, mid.z + hz * 0.55 + 0.03);
      arm(r, i, k, at, elbow.set(x * 0.6, -1, 0.3), palm.set(-x, 0.6, 0), point.set(-x * 0.35, 0.1, -1), 0.25);
    }
    if (k > 0.99 && this.follow < 0.01) {
      at.addVectors(r.at[hand(0)], r.at[hand(1)]).multiplyScalar(0.5);
      this.local.set(at.x, at.y + hy * 0.6, at.z - hz * 0.55 - 0.03);
    }
  }
}
