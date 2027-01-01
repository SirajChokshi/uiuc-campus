import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { memberOf } from './cast.ts';

type P3 = { x: number; y: number; z: number };
export interface Flight { m: THREE.Object3D; from: THREE.Vector3; to: () => P3; t: number }

const hidden = (a: Actor) => !!(a as Actor & { hidden?: boolean }).hidden;

const BAG = { right: 0.3, ahead: 0.05, up: 0.49, turn: Math.PI / 2 }, BOX = { right: 0.08, ahead: 0.34, up: 0.98, turn: 0 };
const grip = (m: THREE.Object3D) => (m.name === 'activities.bag' ? BAG : BOX);

const v = new THREE.Vector3(), w = new THREE.Vector3();
function held(a: Actor, m: THREE.Object3D, out: THREE.Vector3) {
  const g = grip(m), s = Math.sin(a.yaw), c = Math.cos(a.yaw), p = a.position;
  return out.set(p.x + c * g.right - s * g.ahead, p.y + g.up, p.z - s * g.right - c * g.ahead);
}

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

interface Load { a: Actor; m: THREE.Object3D; from?: THREE.Vector3; t: number }
interface Pass { f: Flight; a: Actor; give: boolean; start: THREE.Vector3; last: THREE.Vector3 }

export class Goods {
  private ctx: Ctx;
  private loads: Load[] = [];
  private pass?: Pass;
  private met?: { a: Actor; give: boolean };

  constructor(ctx: Ctx) { this.ctx = ctx; }

  get count() { return this.loads.length; }
  holds(a: Actor) { return this.loads.some((l) => l.a === a); }

  private add(a: Actor, m: THREE.Object3D) {
    const l: Load = { a, m, t: 0 };
    m.scale.setScalar(1);
    this.ctx.scene.add(m);
    this.loads.push(l);
    this.place(l, 0);
    return l;
  }
  private drop(l: Load) { l.m.removeFromParent(); const i = this.loads.indexOf(l); if (i >= 0) this.loads.splice(i, 1); }

  hold(a: Actor, make: () => THREE.Object3D) { if (!this.holds(a)) this.add(a, make()); }
  free(a: Actor) { for (const l of [...this.loads]) if (l.a === a) this.drop(l); }

  meet(a: Actor, give: boolean, close: boolean) {
    this.met = close ? { a, give } : undefined;
    if (!close && !give) this.free(a);
  }

  private place(l: Load, dt: number) {
    l.t += dt;
    held(l.a, l.m, v);
    if (l.from) { const k = ease(l.t / 0.3); l.m.position.lerpVectors(l.from, v, k); if (k >= 1) l.from = undefined; } else l.m.position.copy(v);
    l.m.rotation.set(0, l.a.yaw + grip(l.m).turn, 0);
    l.m.visible = !hidden(l.a);
  }

  private stow(pack: THREE.Object3D | undefined, out: THREE.Vector3) {
    if (pack?.parent) return pack.getWorldPosition(out).setY(out.y - 0.1);
    const p = this.ctx.services.player.position;
    return out.set(p.x, p.y + 0.95, p.z);
  }

  update(dt: number, f: Flight | undefined, pack: THREE.Object3D | undefined) {
    if (this.pass && this.pass.f !== f) this.land();
    if (f && !this.pass && this.met) {
      const { a, give } = this.met;
      this.met = undefined;
      const load = this.loads.find((l) => l.a === a), start = new THREE.Vector3();
      if (give) this.stow(pack, start); else if (load) start.copy(load.m.position); else held(a, f.m, start);
      if (load) this.drop(load);
      this.pass = { f, a, give, start, last: start.clone() };
    }
    const q = this.pass;
    if (q) {
      const k = ease(q.f.t / 0.6), m = q.f.m;
      if (q.give) held(q.a, m, w); else this.stow(pack, w);
      m.position.lerpVectors(q.start, w, k);
      m.position.y += Math.sin(k * Math.PI) * 0.12;
      m.rotation.set(0, q.a.yaw + grip(m).turn, 0);
      m.scale.setScalar(q.give ? 1 : 1 - 0.6 * ease((q.f.t - 0.45) / 0.25));
      q.last.copy(m.position);
    }
    for (let i = this.loads.length - 1; i >= 0; i--) {
      const l = this.loads[i], who = memberOf(l.a);
      if (l.a.state === 'removed' || l.a.vehicle || who?.inside || who?.out) { this.drop(l); continue; }
      this.place(l, dt);
    }
  }

  private land() {
    const q = this.pass!;
    this.pass = undefined;
    if (!q.give || q.a.state === 'removed') return;
    const l = this.add(q.a, q.f.m);
    l.from = q.last.clone(); l.t = 0;
    this.place(l, 0);
  }
}
