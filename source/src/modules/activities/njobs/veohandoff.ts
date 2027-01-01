import { personLook } from '../persona.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Anim, Appearance, Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { PackHost, Session } from '../packs.ts';
import type { QuestSet } from '../play-world/index.ts';
import { friendAt, friendIn, part, rackFor, robinAt, tendRacks } from '../play-world/veo/errand.ts';
import { held, forget } from '../play-real/jobs/enrol.ts';
import { veoFree, veoPerson } from '../play-real/jobs/veo.ts';
import { HANG, makeCargo, makeRack, type Cargo } from './veocargo.ts';

const FRIEND = personLook({ seed: 6120, outfit: 'student', backpack: true, model: 'chr_student_sweater' }, { gender: 'male', role: 'friend' });
const ROBIN = personLook({ seed: 6121, outfit: 'student', backpack: false, model: 'chr_student_hoodie_f', shirt: '#12a89a' }, { role: 'friend', name: 'Robin' });
const GIVE = 0.9, CROSS = 0.4;

const xz = (p: { x: number; z: number }): XZ => [p.x, p.z];
const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
function off(p: XZ, yaw: number, right: number, ahead: number): XZ {
  const [fx, fz] = yawForward(yaw);
  return [p[0] + fx * ahead - fz * right, p[1] + fz * ahead + fx * right];
}

class Extra {
  ch: Character; at: XZ; yaw: number; goal?: XZ; pace = 1.6; t = 0;
  private s: PackHost; private anim: Anim;
  constructor(s: PackHost, look: Appearance, at: XZ, face: XZ, anim: Anim) {
    this.s = s; this.at = [...at]; this.yaw = yawTo(at, face); this.anim = anim;
    this.ch = s.ctx.services.characters.create({ ...personLook(look, { name: look === ROBIN ? 'Robin' : undefined }, s.ctx.services.characters) });
    this.ch.play(anim);
    this.place();
    s.ctx.scene.add(this.ch.object);
  }
  private place() { const g = this.s.ground(this.at); this.ch.object.position.set(g.x, g.y, g.z); this.ch.object.rotation.y = this.yaw; }
  play(a: Anim, pace?: number) { if (a !== this.anim) { this.anim = a; if (!held(this.ch)) this.ch.play(a, pace); } }
  replay() { this.place(); this.ch.play(this.anim); }
  act(a: Anim, seconds = 1.2) { if (!held(this.ch) && this.s.ctx.services.characters.clipInfo?.(a)) this.ch.oneShot?.(a, { seconds }); }
  go(to: XZ, pace: number) { this.goal = to; this.pace = pace; this.play(pace > 2.6 ? 'run' : 'walk', pace); }
  step(dt: number, face?: XZ) {
    if (held(this.ch)) return !!this.goal;
    this.t += dt;
    let aim = face && yawTo(this.at, face);
    if (this.goal) {
      const d = dist(this.at, this.goal), k = this.pace * dt;
      if (d <= k + 0.05) { this.goal = undefined; this.play('idle'); }
      else { aim = yawTo(this.at, this.goal); this.at = [this.at[0] + ((this.goal[0] - this.at[0]) / d) * k, this.at[1] + ((this.goal[1] - this.at[1]) / d) * k]; }
    }
    if (aim !== undefined) this.yaw += wrapAngle(aim - this.yaw) * Math.min(1, dt * 8);
    this.place();
    this.ch.update(dt);
    return !!this.goal;
  }
  hand(out: THREE.Vector3, hang: number, reach = 0) {
    if (!(this.ch as Character & { palm?(o: THREE.Vector3): boolean }).palm?.(out) || dist(xz(out), this.at) > 1.5) {
      const q = off(this.at, this.yaw, 0.26 - 0.15 * reach, 0.05 + 0.4 * reach);
      out.set(q[0], this.ch.object.position.y + 0.85 + 0.25 * reach, q[1]);
    }
    out.y -= hang;
    return out;
  }
  remove() { forget(this.ch); this.ch.object.removeFromParent(); this.ch.dispose(); }
}

type Phase = 'give' | 'ride' | 'stop' | 'take' | 'leave';

export class VeoHandoff {
  readonly item: THREE.Object3D;
  readonly rack: THREE.Object3D;
  phase: Phase = 'give';
  friend?: Extra;
  robin?: Extra;
  private s: Session; private v: Vehicle; private kind: Cargo; private end: XZ; private endYaw: number;
  private t = 0;
  private from = new THREE.Vector3(); private to = new THREE.Vector3(); private eye = new THREE.Vector3();
  private world: boolean;

  constructor(s: Session, v: Vehicle, kind: Cargo, end: XZ, endYaw: number) {
    this.s = s; this.v = v; this.kind = kind; this.end = end; this.endYaw = endYaw;
    this.world = !!s.ctx.services.questWorld;
    this.item = makeCargo(kind); this.rack = this.world ? rackFor(s, v, makeRack) : makeRack();
    const axle = v.object.getObjectByName('wheel_r')?.position;
    this.rack.position.set(0, (axle?.y ?? 0.25) + 0.4, (axle?.z ?? 0.63) + 0.1);
    v.object.add(this.rack);
    const here = xz(v.position);
    this.friend = this.extra(FRIEND, this.beside(1.1, -0.7), here, 'idle');
    if (this.friend) { s.ctx.scene.add(this.item); this.friend.act('handoff', 1.6); this.hold(this.friend, 0); }
    else { this.stow(); this.phase = 'ride'; }
  }

  private extra(look: Appearance, at: XZ, face: XZ, anim: Anim) {
    if (!this.world) return this.make(look, at, face, anim);
    const robin = look === ROBIN, e = (robin ? robinAt : friendAt)(this.s, at, () => this.make(look, at, face, anim));
    if (e) { veoPerson(this.s, this, e, look, robin, () => e.replay()); if (robin) e.play(anim); }
    return e;
  }
  private make(look: Appearance, at: XZ, face: XZ, anim: Anim) {
    if (!this.s.ctx.services.characters) return undefined;
    try { const e = new Extra(this.s, look, at, face, anim); return veoPerson(this.s, this, e, look, look === ROBIN, () => e.replay()); } catch (e) { console.warn('[activities] veo extra', e); return undefined; }
  }
  private beside(right: number, ahead: number, near?: XZ) {
    const p = xz(this.v.position), a = off(p, this.v.yaw, right, ahead), b = off(p, this.v.yaw, -right, ahead);
    const [first, second] = near && dist(b, near) < dist(a, near) ? [b, a] : [a, b];
    return this.s.sites.blocked(first, 0.3) && !this.s.sites.blocked(second, 0.3) ? second : first;
  }
  private stow() { this.rack.add(this.item); this.item.position.set(0, 0, 0); this.item.rotation.set(0, 0, 0); }
  private hold(e: Extra, reach: number) { e.hand(this.item.position, HANG[this.kind], reach); this.item.rotation.set(0, e.yaw + Math.PI / 2, 0); }
  private enter(p: Phase) { this.phase = p; this.t = 0; }
  private waitSpot() {
    const spots = [3, -3, 4.5, -4.5].map((r) => off(this.end, this.endYaw, r, 6));
    return spots.find((q) => !this.s.sites.blocked(q, 0.6) && !this.s.sites.onRoadway(q)) ?? this.s.sites.open(spots[0], 12, 0.6);
  }
  private greet() { this.robin ??= this.extra(ROBIN, this.waitSpot(), this.end, 'wave'); }
  private hidden(e: Extra) {
    const d = dist(e.at, this.s.here);
    if (d > 90) return true;
    if (d < 12) return false;
    const q = this.eye.set(e.at[0], e.ch.object.position.y + 1, e.at[1]).project(this.s.ctx.camera);
    return q.z > 1 || Math.abs(q.x) > 1.2 || Math.abs(q.y) > 1.3;
  }

  finish(won: boolean) {
    if (!won) { this.over(); return; }
    if (this.phase === 'give') this.stow();
    this.greet();
    if (!this.robin) { this.over(); return; }
    this.enter('stop');
  }

  private brake(dt: number) {
    const b = this.v.body;
    if (!b?.isValid() || !b.isDynamic()) return;
    const l = b.linvel(), sp = Math.hypot(l.x, l.z), k = sp > 0 ? Math.max(0, sp - 9 * dt) / sp : 0;
    b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
  }

  update(dt: number): boolean {
    if (this.done) return false;
    veoFree(this);
    this.t += dt;
    const here = xz(this.v.position), f = this.friend;
    if (f && this.phase !== 'give' && this.world && (f.t > 6 || this.phase !== 'ride')) { part(f); this.friend = undefined; }
    else if (f && this.phase !== 'give') {
      f.step(dt, here);
      if (f.t > 5 && f.t - dt <= 5) f.play('idle');
      if (this.hidden(f) || f.t > 40) { f.remove(); this.friend = undefined; }
    }
    switch (this.phase) {
      case 'give': {
        f!.step(dt, here);
        if (this.t < GIVE) { this.hold(f!, this.t / GIVE); this.from.copy(this.item.position); break; }
        const k = THREE.MathUtils.smoothstep(this.t, GIVE, GIVE + CROSS);
        this.item.position.lerpVectors(this.from, this.rack.getWorldPosition(this.to), k);
        this.item.position.y += Math.sin(k * Math.PI) * 0.15;
        if (k >= 1) { this.stow(); f!.play('wave'); this.enter('ride'); }
        break;
      }
      case 'ride':
        if (!this.robin && dist(here, this.end) < (this.world ? 320 : 130)) this.greet();
        this.robin?.step(dt, here);
        break;
      case 'stop': {
        const r = this.robin!;
        this.brake(dt);
        if (Math.abs(this.v.speed) < 1.5 || this.t > 1.5) {
          const goal = this.beside(0.85, -0.75, r.at), d = dist(r.at, goal);
          if (!r.goal && d > 0.6) r.go(goal, d > 4 ? 4.4 : 1.8); else if (r.goal) r.goal = goal;
          if (!r.step(dt, here) || this.t > 6) {
            r.goal = undefined; r.play('idle'); r.act('receive', 1.6);
            this.rack.getWorldPosition(this.from);
            this.s.ctx.scene.add(this.item); this.item.position.copy(this.from);
            this.enter('take');
          }
        } else r.step(dt, here);
        break;
      }
      case 'take': {
        const r = this.robin!;
        this.brake(dt);
        r.step(dt, here);
        const k = THREE.MathUtils.smoothstep(this.t, 0.4, 0.4 + CROSS);
        this.item.position.lerpVectors(this.from, r.hand(this.to, HANG[this.kind], 1), k);
        this.item.rotation.set(0, r.yaw + Math.PI / 2, 0);
        if (this.t > 1.5) {
          r.act('nod');
          this.enter('leave');
        }
        break;
      }
      case 'leave': {
        const r = this.robin!;
        if (this.t > 1.2 && this.t - dt <= 1.2) r.go(this.s.sites.nearby(r.at, 20, 35, yawTo(here, r.at)), 1.5);
        r.step(dt, r.goal ? undefined : here);
        this.hold(r, 0);
        if (this.world ? this.t > 1.2 : (this.t > 3 && this.hidden(r)) || this.t > 30) { this.over(); return false; }
        break;
      }
      default: { const never: never = this.phase; return never; }
    }
    return true;
  }

  private done = false;
  over() {
    if (!this.world) { this.clear(); return; }
    if (this.done) return;
    this.done = true;
    const carries = this.phase === 'leave' && !!this.robin;
    if (!carries) this.item.removeFromParent();
    if (this.friend) part(this.friend);
    if (this.robin) part(this.robin, carries ? this.item : undefined, HANG[this.kind]);
    this.friend = this.robin = undefined;
  }
  clear() {
    this.done = true;
    this.item.removeFromParent(); this.rack.removeFromParent();
    this.friend?.remove(); this.robin?.remove();
    this.friend = this.robin = undefined;
  }
}

let now: VeoHandoff | undefined;
export function stageErrand(s: Session, v: Vehicle, kind: Cargo, end: XZ, endYaw: number) {
  now?.over();
  now = new VeoHandoff(s, v, kind, end, endYaw);
  s.data.errand = now;
  const mine = now;
  s.cleanup(() => { if (mine.phase === 'give' || mine.phase === 'ride') mine.over(); });
  return mine;
}
export function updateErrand(dt: number) { tendRacks(dt); if (now && !now.update(dt)) now = undefined; }
export function awaitErrand(h: PackHost, set: QuestSet, v: Vehicle) {
  if (!h.ctx.services.characters) return;
  const p = xz(v.position), a = off(p, v.yaw, 1.1, -0.7), b = off(p, v.yaw, -1.1, -0.7), at = h.sites.blocked(a, 0.3) && !h.sites.blocked(b, 0.3) ? b : a;
  try { friendIn(h, set, at, () => new Extra(h, FRIEND, at, p, 'idle')); } catch (e) { console.warn('[activities] veo extra', e); }
}
