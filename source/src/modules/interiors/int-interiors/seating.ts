
import { Vector3 } from 'three/webgpu';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { notePose } from '../../player/nincam/seated.ts';
import type { Figure } from '../hero-crowd.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { carry, type Carrier } from './seat-view.ts';

type Seat = HeroSpec['seats'][number];
type Person = HeroSpec['people'][number];
interface Pose { x: number; y: number; z: number; yaw: number }

export const TAKEN = 0.4;
const TOP = 2.4;

const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };
const flat = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
const span = (d: number, least: number) => Math.max(least, (1.5 * d) / TOP);
const turn = (a: number, b: number, k: number) => a + wrapAngle(b - a) * k;

export const occupies = (p: Person, q: Seat) => p.anim === 'sit' && Math.abs(p.y - q.floor) < 1 && Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]) <= TAKEN;

export class Seating {
  private ctx: Ctx;
  private sitters: Person[];
  private present: (p: Person) => Figure | undefined;
  private near = new Map<Seat, Person[]>();

  private phase: 'none' | 'down' | 'up' = 'none';
  private seat: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private from: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private now: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
  private stood: V3 = { x: 0, y: 0, z: 0 };
  private t = 0;
  private len = 1;
  private share = 1;
  private view = new Vector3();
  private framed = false;
  private held = { position: this.seat, rotation: { y: 0 } };
  private frame: Carrier = (dt, view) => this.draw(dt, view);

  constructor(ctx: Ctx, people: Person[], present: (p: Person) => Figure | undefined) {
    this.ctx = ctx; this.present = present;
    this.sitters = people.filter((p) => p.anim === 'sit');
  }

  taken(q: Seat) {
    let who = this.near.get(q);
    if (!who) this.near.set(q, (who = this.sitters.filter((p) => occupies(p, q))));
    for (const p of who) {
      const f = this.present(p);
      if (!f?.off || f.now) continue;
      const peds = this.ctx.services.pedestrians;
      if (!peds?.near || peds.near(p.at[0], p.at[1], TAKEN).some((a) => a.state === 'npc' && Math.abs(a.position.y - p.y) < 1)) return true;
    }
    return false;
  }

  private get first() { return !!(this.ctx.services.player as { firstPerson?: boolean }).firstPerson; }

  sit(at: V3, yaw: number) {
    const P = this.ctx.services.player, o = P.character?.object, me = P.position;
    if (this.phase === 'none') {
      const b = o?.position ?? me;
      Object.assign(this.now, { x: b.x, y: b.y, z: b.z, yaw: o?.rotation.y ?? P.yaw });
    }
    Object.assign(this.stood, { x: me.x, y: me.y, z: me.z });
    Object.assign(this.seat, { x: at.x, y: at.y, z: at.z, yaw });
    this.held.rotation.y = yaw;
    this.share = this.room(me, at);
    this.leg('down', span(flat(this.now, this.seat), 0.5));
    P.character?.play('sit');
    this.ctx.services.audio?.play('sit');
    this.aim();
    carry(P, this.frame);
  }

  rise(cut: boolean) {
    if (this.phase === 'none') return;
    const P = this.ctx.services.player;
    if (this.framed) { this.framed = false; P.focusCamera?.(null); }
    if (cut || P.dead) { this.end(); return; }
    if (this.phase === 'up') return;
    this.leg('up', span(flat(this.now, P.position), 0.7));
    this.ctx.services.audio?.play('cloth', { volume: 0.6 });
  }

  private end() {
    this.phase = 'none';
    carry(this.ctx.services.player, null, this.frame);
  }

  private leg(phase: typeof this.phase, len: number) {
    Object.assign(this.from, this.now);
    this.phase = phase; this.t = 0; this.len = len;
  }

  private room(me: V3, at: V3) {
    const d = flat(me, at);
    if (d < 0.05) return 1;
    const hit = this.ctx.physics?.raycast?.({ x: me.x, y: me.y + 1.6, z: me.z }, { x: (at.x - me.x) / d, y: 0, z: (at.z - me.z) / d }, d + 0.3, GROUP.static);
    return hit ? Math.max(0, Math.min(1, (hit.dist - 0.3) / d)) : 1;
  }

  private aim() {
    const P = this.ctx.services.player, s = this.seat, ph = this.ctx.physics;
    if (this.first || !ph?.raycast) return;
    const behind = (yaw: number) => ph.raycast({ x: s.x, y: this.stood.y + 1.6, z: s.z }, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) }, 3.2, GROUP.static)?.dist ?? 3.2;
    const cam = P.cameraYaw ?? P.yaw;
    if (behind(cam) >= 1.2) return;
    let view = cam, best = -Infinity;
    for (let i = 0; i < 12; i++) {
      const yaw = cam + (i / 12) * Math.PI * 2;
      const score = Math.min(behind(yaw), 2.4) * 2 - Math.abs(wrapAngle(yaw - s.yaw)) * 0.5 - Math.abs(wrapAngle(yaw - cam)) * 0.6;
      if (score > best) { best = score; view = yaw; }
    }
    if (view === cam) return;
    const [fx, fz] = yawForward(view);
    P.focusCamera?.({ x: s.x + fx * 6, y: this.stood.y + 0.9, z: s.z + fz * 6 }, { seconds: 1.2 });
    this.framed = true;
  }

  private mix(to: Pose, k: number) {
    const a = this.from, n = this.now;
    n.x = a.x + (to.x - a.x) * k; n.y = a.y + (to.y - a.y) * k; n.z = a.z + (to.z - a.z) * k;
    n.yaw = turn(a.yaw, to.yaw, k);
  }

  private draw(dt: number, view: Vector3): Vector3 {
    const P = this.ctx.services.player, o = P.character?.object, n = this.now;
    const up = this.phase === 'up';
    const lost = up ? (P.mode !== 'foot' && P.mode !== 'locked') || flat(P.position, this.stood) > 4 : P.mode !== 'locked' || flat(P.position, this.stood) > 0.6;
    if (P.dead || lost) { this.end(); return view; }
    const home = { x: o?.position.x ?? view.x, y: o?.position.y ?? view.y, z: o?.position.z ?? view.z, yaw: o?.rotation.y ?? P.yaw };
    const hurry = up && (P.mode === 'locked' || Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0) > 0.5) ? 1.6 : 1;
    this.t = Math.min(1, this.t + (dt * hurry) / this.len);
    if (up && this.t >= 1) { this.end(); return view; }
    this.mix(up ? home : this.seat, ease(this.t));
    if (o) { o.position.set(n.x, n.y, n.z); o.rotation.set(0, n.yaw, 0); }
    if (!up) notePose(this.held);
    else if (P.mode === 'locked') notePose({ position: home, rotation: { y: home.yaw } });
    if (this.first) return view;
    const s = this.share;
    return this.view.set(view.x + (n.x - home.x) * s, view.y + (n.y - home.y) * s, view.z + (n.z - home.z) * s);
  }
}
