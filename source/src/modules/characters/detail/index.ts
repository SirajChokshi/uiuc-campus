
import type * as THREE from 'three/webgpu';
import { cue } from '../express/cues.ts';
import { Expression, type ExpressionState } from '../express/driver.ts';
import type { Live } from '../live.ts';
import { WORLD } from '../motionfx/controls.ts';
import { NB, Rig } from '../rig.ts';
import type { Member } from '../roster.ts';
import { tuning } from '../climb/pose/authored.ts';
import { prepareFolds } from '../climb/pose/folds/pattern.ts';
import { restLanes } from '../climb/pose/index.ts';
import { forgetOwn as forgetPose, poseOwn as poseLanes } from '../climb/pose/own.ts';
import { enableDetail, rigOf, type DetailRig } from './bind.ts';
import { heldGrip } from './grip.ts';
import { BLOCK, signal } from './joints.ts';
import { Poser } from './pose.ts';
import { JUMP } from './sway.ts';

export { enableDetail, rigOf };

export const DETAIL: Record<string, { bodies: number; reach: number }> = { high: { bodies: 3, reach: 7 }, ultra: { bodies: 6, reach: 8 } };
const EDGE = 1.5, EASE = 0.3, ROW_F = NB * 8;

let plan: { bodies: number; reach: number } | null = null;
export function startDetail(quality: string) { plan = DETAIL[quality] ?? null; enableDetail(!!plan); if (plan) prepareFolds(); }
export function makeDetail(data: Float32Array, stride: number, rows: number) { return plan ? new Detail(data, stride, rows, plan.bodies, plan.reach) : null; }

interface Offer { who: object | null; m: Member; live: Live; row: number; dist: number; rank: number; dt: number; hero: boolean; drive: boolean; ok: boolean;
  a: DetailRig | null; x: number; y: number; z: number; yaw: number; flip: number;
  k?: number; moved?: boolean }

class Slot {
  o: Offer | null = null; who: object | null = null; m: Member | null = null;
  mixed = false;
  fade = 0; want = false; driver: Expression | null = null;
  w = 0;
  rig: DetailRig | null = null;
  state: ExpressionState | null = null;
  readonly poser = new Poser();
  index: number;
  constructor(i: number) { this.index = i; }
}

export class Detail {
  readonly table: Float32Array;
  readonly rows: number;
  used = 0;
  readonly slots: Slot[];
  off = false;
  hold: ExpressionState | null = null;
  private data: Float32Array; private stride: number; private first: number;
  private bodies: number; private reach: number;
  private offers: Offer[] = [];
  private n = 0;
  private mixedRig: Rig | null = null;

  constructor(data: Float32Array, stride: number, first: number, bodies: number, reach: number) {
    this.data = data; this.stride = stride; this.first = first; this.bodies = bodies; this.reach = reach;
    const cap = bodies + 4;
    this.rows = first + cap * BLOCK;
    this.table = new Float32Array(this.rows * ROW_F);
    for (let i = 3; i < this.table.length; i += 8) this.table[i] = 1;
    this.slots = Array.from({ length: cap }, (_, i) => new Slot(i));
  }

  get live() { return this.table.subarray(0, this.first * ROW_F); }
  get active() { let n = 0; for (const s of this.slots) if (s.who && s.w > 0) n++; return n; }
  of(who: object) { for (const s of this.slots) if (s.who === who) return s; return null; }
  blockOf(m: object) { for (const s of this.slots) if (s.m === m && s.w > 0) return (this.first + s.index * BLOCK) * ROW_F; return -1; }

  offer(who: THREE.Object3D, m: Member, live: Live, dist: number, hero: boolean, dt: number, shown: THREE.Object3D | undefined) {
    if (this.off) return;
    const held = this.of(who);
    if (!held && !hero && dist >= this.reach) return;
    const drive = m.anim.cur.clip.name.startsWith('drive');
    if (drive && !hero && !held) return;
    const a = rigOf((shown?.children[0] as THREE.Mesh | undefined)?.geometry);
    if (!a) return;
    const o = (this.offers[this.n] ??= {} as Offer), e = who.matrixWorld.elements, at = m.slot * this.stride;
    this.n++;
    o.who = who; o.m = m; o.live = live; o.row = this.data[at + 4]; o.dist = dist; o.dt = dt; o.hero = hero; o.drive = drive; o.a = a;
    o.ok = hero || (!drive && dist < this.reach);
    o.rank = hero ? -1e3 + dist : dist - (held?.want ? 1 : 0);
    o.x = e[12]; o.y = e[13]; o.z = e[14]; o.yaw = Math.atan2(e[8], e[10]) + live.yaw;
    o.flip = e[0] * (e[5] * e[10] - e[6] * e[9]) - e[4] * (e[1] * e[10] - e[2] * e[9]) + e[8] * (e[1] * e[6] - e[2] * e[5]) < 0 ? -1 : 1;
  }

  crowd(who: { m: Member; x: number; y: number; z: number; yaw: number }, pieces: readonly { geometry: THREE.BufferGeometry }[], world: THREE.Matrix4, eye: THREE.Vector3, dt: number, joints: ArrayLike<number>) {
    if (this.off) return;
    const { m, x, y, z, yaw } = who, e = world.elements, wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const dist = Math.hypot(wx - eye.x, wy - eye.y, wz - eye.z);
    if (!(dist < this.reach)) return;
    const held = this.of(who), drive = m.anim.cur.clip.name.startsWith('drive');
    if (drive && !held) return;
    const a = rigOf(pieces[0]?.geometry);
    if (!a) return;
    const o = (this.offers[this.n] ??= {} as Offer), s = Math.sin(yaw), c = Math.cos(yaw);
    this.n++;
    this.mixedRig ??= new Rig(joints);
    o.who = who; o.m = m; o.live = null!; o.row = this.data[m.slot * this.stride + 4]; o.dist = dist; o.dt = dt; o.hero = false; o.drive = drive; o.a = a;
    o.ok = !drive; o.rank = dist - (held?.want ? 1 : 0);
    o.x = wx; o.y = wy; o.z = wz; o.yaw = Math.atan2(e[0] * s + e[8] * c, e[2] * s + e[10] * c); o.k = Math.hypot(e[4], e[5], e[6]);
    o.flip = e[0] * (e[5] * e[10] - e[6] * e[9]) - e[4] * (e[1] * e[10] - e[2] * e[9]) + e[8] * (e[1] * e[6] - e[2] * e[5]) < 0 ? -1 : 1;
  }

  private handOver(s: Slot) {
    const was = s.m!;
    if (!was.id) return false;
    for (let i = 0; i < this.n; i++) {
      const o = this.offers[i];
      if (o.m.id !== was.id || o.m.model !== was.model || !o.ok || o.hero || !o.live === s.mixed || this.of(o.who!)) continue;
      if (Math.hypot(o.x - s.poser.stance.x, o.z - s.poser.stance.z) > JUMP) continue;
      if (s.want) o.rank -= 1;
      if (o.dt > 0.5) o.dt = 0;
      o.moved = true; s.who = o.who; s.m = o.m; s.o = o;
      return true;
    }
    return false;
  }

  end() {
    const S = this.slots, O = this.offers;
    for (let i = 1; i < this.n; i++) { const o = O[i]; let j = i - 1; while (j >= 0 && O[j].rank > o.rank) { O[j + 1] = O[j]; j--; } O[j + 1] = o; }
    for (const s of S) s.o = null;
    for (let i = 0; i < this.n; i++) { const s = this.of(O[i].who!); if (s && s.m === O[i].m) s.o = O[i]; }
    let moved = false;
    for (const s of S) { if (s.who && !s.o) { if (this.handOver(s)) moved = true; else this.free(s); } s.want = false; }
    if (moved) for (let i = 1; i < this.n; i++) { const o = O[i]; let j = i - 1; while (j >= 0 && O[j].rank > o.rank) { O[j + 1] = O[j]; j--; } O[j + 1] = o; }
    let heroes = 0, others = 0;
    for (let i = 0; i < this.n; i++) {
      const o = O[i];
      if (!o.ok || (o.hero ? heroes >= 2 : others >= this.bodies)) continue;
      let s = this.of(o.who!);
      if (!s) {
        for (const f of S) if (!f.who) { s = f; break; }
        if (!s) continue;
        s.who = o.who; s.m = o.m; s.o = o; s.driver = new Expression(o.m.anim.whim);
        s.fade = o.hero ? 1 : 0;
      }
      if (o.hero) heroes++; else others++;
      s.want = true;
    }
    this.used = this.first;
    for (const s of S) if (s.o) { this.draw(s, s.o); if (s.w > 0) this.used = this.first + (s.index + 1) * BLOCK; }
    for (let i = 0; i < this.n; i++) { const o = O[i]; o.who = o.a = null; o.m = o.live = null!; o.moved = false; }
    this.n = 0;
  }
  private free(s: Slot) { s.who = s.m = s.o = s.driver = s.rig = s.state = null; s.w = s.fade = 0; s.want = false; s.poser.reset(); s.poser.carry(null, 0, true); forgetPose(s.poser); }

  private draw(s: Slot, o: Offer) {
    const dt = Math.min(Math.max(o.dt, 0), 0.25), goal = s.fade + (s.want ? dt : -dt) / EASE;
    s.fade = Math.min(1, Math.max(0, goal));
    if (s.fade <= 0 && !s.want) { this.free(s); return; }
    const edge = o.hero ? 1 : Math.min(1, Math.max(0, (this.reach - o.dist) / EDGE)), k = s.fade * edge;
    s.w = k * k * (3 - 2 * k);
    s.mixed = !o.live;
    const row = o.m.slot * this.stride, scale = o.k ?? 1;
    const a = o.m.anim, rig = o.live ? o.live.rig : this.mixedRig!.read(this.table, o.row), yaw = o.yaw, size = o.live ? a.size : this.data[row + 7] * scale, y = o.y + (o.live ? a.pivot * (1 - size) : this.data[row + 1] * scale), P = s.poser;
    const S = P.stance, jumped = !s.rig || o.dt > 0.5 || Math.hypot(o.x - S.x, o.z - S.z) > JUMP;
    if (jumped && s.rig) s.driver!.reset();
    if (s.mixed) { WORLD.refresh(); cue(a, dt, jumped || !!o.moved, false, null, null, false, o.x, y, o.z, yaw, size); }
    s.driver!.enliven(tuning(o.a!)?.asked ? 0 : o.a!.living ?? 0);
    const st = s.driver!.update(a, rig, dt);
    s.state = this.hold ?? st;
    const A = o.a!, at = this.first + s.index * BLOCK;
    if (o.dt > 0.5 || (s.rig && s.rig !== A && s.rig.chains.length !== A.chains.length)) P.reset();
    s.rig = A;
    const held = this.hold ? null : a.held;
    P.carry(held ? heldGrip(held) : null, dt, jumped);
    S.x = o.x; S.y = y; S.z = o.z; S.yaw = yaw; S.size = size; S.flip = o.flip;
    P.pose(A, this.table, o.row * ROW_F, s.state, s.w, this.table, at * ROW_F, dt, o.drive);
    if (!o.drive) poseLanes(A, P, rig, a, s.state, this.table, o.row * ROW_F, at * ROW_F, s.w, dt, jumped, o.hero); else restLanes(this.table, at * ROW_F);
    if (s.w > 0) this.data[o.m.slot * this.stride + 6] = signal(s.index, A.tag);
  }
}
