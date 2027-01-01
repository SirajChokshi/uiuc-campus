
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../core/geo.ts';
import type { Crossing } from '../../../core/portals.ts';
import type { Ctx } from '../../../core/types.ts';
import { FINISH_ID, type Stage } from '../../portals/stage.ts';
import { lerp, span } from '../../portals/motion.ts';
import type { Overlay } from '../ewperf/inwalk-blend-shell.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { V3 } from '../ewperf/inwalk-way.ts';
import { along } from './walkin-fit-way.ts';
import { Motion, type Intent } from './walkin-leaf-part.ts';
import { crossingOf, landingOf, roomBehind, seesThrough, settle, transomOf, type Room, type Floor, type Keeper, type Seated } from './walkin-swing-door.ts';
import { beyond, openOf, swinging, type Gap, type Swinging } from './walkin-swing-hook.ts';
import { Mask, depthOf, whole } from './walkin-swing-mask.ts';
import { Leaves } from './walkin-swing-mesh.ts';

export interface Walking {
  now: Doorway | null;
  held: { state: string; live: Floor | null } | null;
  soft: { blend: { overlay: Overlay | null; readonly fade: { on: boolean } } } | null;
  lead?: number;
  busy?: unknown;
  intent?: { now: Doorway | null };
}

interface Lender {
  readonly active: boolean;
  stage?: Stage | null;
  due?: boolean; free?: number; broken?: boolean;
  nearing?(): boolean; update?(dt: number): void;
  seat?(t: { c: Crossing; d: Seated; glide: boolean; course: object; entry: object }): void;
}

export const REACH = 2.6, HURRY = 0.35;
export const STAND = 2.4;
const TURN = 1.52;
const APPEAR = 0.08, IDLE = 15;
const PUSH = 0.5;
const CLOSE = 0.8;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function gapFor(d: Doorway, door: Seated, inside: boolean): Gap {
  const [fx, fz] = yawForward(door.yaw), k = inside ? 1 : -1;
  return { door: d, inside, at: { x: door.at[0], y: door.y, z: door.at[1] }, nx: fx * k, nz: fz * k, width: door.width, height: door.height, kind: door.kind, finish: door.finish, color: door.color, leaves: door.leaves };
}

export function wanted(left: number, side: number, half: number, toward: number, meant: boolean, led: boolean, was: boolean) {
  if (led) return true;
  if (left < -0.3) return false;
  const off = Math.max(0, Math.abs(side) - half);
  if (meant && toward > 0.3 && off < 1.5 + Math.max(0, left) * 0.5) return left < REACH + clamp(toward - 1.5, 0, 5) * HURRY;
  if (toward < -0.6) return was && left < 0.7 && off < 0.3;
  return (was || meant) && left < STAND && off < (was ? 0.9 : 0.5);
}

interface Hung {
  d: Doorway; inside: boolean; door: Seated; m: Motion; intent: Intent;
  world: THREE.Matrix4; local: THREE.Matrix4;
  k: number; want: boolean; shown: number; skinned: boolean; tries: number; real: boolean; clear: boolean; room: Room | null;
  told: Swinging; view: boolean; rig: Leaves | null;
}

export class Swing implements Overlay {
  readonly stats = { opened: 0, frames: 0, masked: 0, revealed: 0, failed: 0 };
  private ctx: Ctx; private W: Walking; private O: Keeper;
  private stage: Stage | null = null;
  private mask: Mask | null = null; private unmasked = false;
  private ready = false; private broken = false;
  private now: Hung | null = null;
  private seats = new WeakMap<Doorway, [Seated | undefined, Seated | undefined]>();
  private inner: (() => void) | null = null; private run: (() => void) | null = null;
  private idle = 0;
  private held = false; private pushed = 0; private last = 0;
  private from = new THREE.Vector3();
  private seen = 0; private seenAt = new THREE.Matrix4();
  private gone: Hung | null = null;
  private jump: THREE.Vector3 | null = null;
  private size = new THREE.Vector2();
  private e = new THREE.Vector3(); private f = new THREE.Vector3(); private m = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private turn = new THREE.Quaternion();

  constructor(ctx: Ctx, W: Walking, O: Keeper) {
    this.ctx = ctx; this.W = W; this.O = O;
    if (W.soft) W.soft.blend.overlay = this;
    swinging.gap = (d, inside) => {
      const f = W.held?.live;
      if (!f || this.broken || !f.plan.exits.includes(d.exit)) return null;
      try { return gapFor(d, this.seat(d, f, inside), inside); } catch { return null; }
    };
    ctx.events?.on('player:teleport', () => { if (!W.busy) this.drop(); });
    ctx.events?.on('player:died', () => this.drop());
    ctx.events?.on('portal:start', () => this.drop());
  }

  private get lender() { return this.ctx.services.portals as unknown as Lender | undefined; }

  warm() {
    if (this.stage || this.broken) return;
    const L = this.lender;
    if (!L || L.active || this.ctx.state?.paused) return;
    if (!('stage' in L) || typeof L.nearing !== 'function' || typeof L.update !== 'function') { this.broken = true; return; }
    try {
      if (!L.stage || L.due) {
        const own = Object.hasOwn(L, 'nearing'), nearing = L.nearing;
        L.nearing = () => true;
        try { L.update(0); } finally { if (own) L.nearing = nearing; else delete L.nearing; }
      }
      const S = L.stage;
      if (!S?.u?.live) { this.broken = true; return; }
      this.stage = S;
      const depth = depthOf(this.ctx);
      if (depth) this.mask = new Mask(this.ctx.renderer, depth);
      void Promise.all([S.prepare(), this.mask?.prepare().catch(() => { this.mask = null; this.unmasked = true; })]).then(() => { this.ready = true; }, (e) => this.fail(e));
    } catch (e) { this.fail(e); }
  }

  private fail(e: unknown) { console.warn('[inwalk] leaves', e); this.broken = true; this.stats.failed++; this.drop(); }

  private seat(d: Doorway, f: Floor, inside: boolean): Seated {
    let s = this.seats.get(d);
    if (!s) this.seats.set(d, (s = [undefined, undefined]));
    const i = inside ? 1 : 0;
    if (s[i]) return s[i]!;
    const c = crossingOf(this.ctx, this.O, d, f, inside), t = { c, d: c.door as Seated, glide: false, course: {}, entry: {} };
    if (!inside) try { this.lender?.seat?.(t); } catch (e) { console.warn('[inwalk] leaves', e); }
    return (s[i] = settle(t.glide ? { ...c.door, exact: false } : t.d, d, inside, inside ? landingOf(f, d.exit) : undefined));
  }

  private hang(d: Doorway, f: Floor, inside: boolean): Hung {
    const door = this.seat(d, f, inside), [fx, fz] = yawForward(door.yaw), hw = door.width / 2;
    const world = new THREE.Matrix4().makeBasis(new THREE.Vector3(-fz, 0, fx), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-fx, 0, -fz)).setPosition(door.at[0], door.y, door.at[1]);
    const leaves = door.leaves === 2 ? [{ s0: -hw, s1: 0, side: -1 }, { s0: 0, s1: hw, side: 1 }] : [{ s0: -hw, s1: hw, side: door.hinge }];
    const m = new Motion({ f: { x: door.at[0], y: door.y, z: door.at[1], nx: -fx, nz: -fz }, s0: -hw, s1: hw, a: 0, y1: door.height, kind: door.kind === 'sliding' ? 'slide' : 'swing', swing: 'in', leaves, roomIn: true, roomOut: false });
    return { told: { ...gapFor(d, door, inside), open: 0, opening: false, meshes: [] }, view: false, rig: null, d, inside, door, m, intent: { held: false, passed: false }, world, local: world.clone().invert(), k: 0, want: false, shown: 0, skinned: false, tries: 1, clear: seesThrough(this.O, d, f, door, inside), room: inside ? null : roomBehind(f.plan, d.exit), real: !!door.exact || door.seated === 'framed' || door.seated === 'measured' };
  }

  tick(dt: number) {
    const W = this.W, h = W.held, P = this.ctx.services.player;
    if (this.broken) return;
    if (h && !this.stage) this.warm();
    if (W.busy) return;
    if (this.lender?.active || P.mode !== 'foot' || P.dead || P.cameraShotActive || P.cameraFocused) { if (this.now || this.gone) this.drop(); return; }
    const inside = h?.state === 'inside', d = W.now;
    let n = this.now;
    if (n && (!h?.live || n.inside !== inside || (d && d !== n.d))) {
      if (h?.live && n.inside !== inside && this.held && d === n.d) this.pass(n);
      else this.drop();
      n = null;
    }
    if (this.gone && !W.soft?.blend.fade.on) this.drop();
    if (!n) {
      if (!d || !h?.live || !this.ready || (W.soft?.blend.fade.on)) { this.rest(dt); return; }
      try { n = this.now = this.hang(d, h.live, inside); } catch (e) { this.fail(e); return; }
    }
    const p: V3 = P.position, v = P.velocity, e = n.world.elements;
    const b = this.f.set(p.x, p.y, p.z).applyMatrix4(n.local), toward = -(v.x * e[8] + v.z * e[10]);
    const mine = d === n.d, w = n.d.way;
    const led = mine && W.lead === (inside ? 1 : -1), meant = mine && (W.intent ? W.intent.now === d : w.armed);
    const leg = w.guide?.leg(inside);
    const carried = mine && w.held && (leg ? -(v.x * leg.nx + v.z * leg.nz) : toward) > 0.3;
    n.want = mine && wanted(b.z, b.x, n.door.width / 2, toward, meant, led || carried, n.want);
    n.intent.held = led || carried;
    const was = n.k;
    const spare = (leg ? along(leg, p.x, p.z) - leg.seam : b.z - 0.6) / Math.max(1.5, leg ? Math.hypot(v.x, v.z) : toward), pace = n.want ? lerp(1, 0.55, span(0.5, 1.1, spare)) : 1;
    n.k = n.m.step(dt * pace, n.want ? 1 : 0, p.x, p.y, p.z, led, 0, n.intent);
    if (!inside && !n.clear && n.k <= 0 && h?.live) n.clear = seesThrough(this.O, n.d, h.live, n.door, false);
    if (n.k > 0 && was <= 0) { this.stats.opened++; n.shown = 0; this.held = false; this.seen = 0; this.pushed = 0; }
    n.told.open = n.k; n.told.opening = n.want; swinging.now = n.told;
    let shown: ReturnType<NonNullable<typeof beyond.shows>> = false;
    try { shown = beyond.shows?.(n.told); } catch (err) { console.warn('[inwalk] leaves', err); beyond.shows = null; }
    n.view = shown === 'view';
    if (shown === 'meshes') {
      if (this.inner) { this.unhook(); this.stage?.u.live.value.set(0, 0, 0, 0); this.stage?.u.room.value.set(0, 0, 0, 0); this.stage?.u.transom.value.set(0, 0); }
      this.held = false;
      if (n.k > 0) { if (!n.rig) { n.rig = new Leaves(n.door, n.world, this.ctx.scene); n.told.meshes = n.rig.meshes; } n.rig.pose(n.k, TURN); }
      else { this.unrig(n); if (!mine) this.drop(); }
      return;
    }
    this.unrig(n);
    if (n.k > 0) { n.shown = Math.min(1, n.shown + dt / APPEAR); this.idle = 0; this.hook(); }
    else if (mine && !n.skinned && b.z > 0.5 && (n.tries -= dt) > 0) this.hook();
    else { if (this.inner) { this.unhook(); this.stage?.u.live.value.set(0, 0, 0, 0); this.stage?.u.room.value.set(0, 0, 0, 0); this.stage?.u.transom.value.set(0, 0); } this.held = false; if (!mine) this.now = swinging.now = null; this.rest(dt); }
  }

  private rest(dt: number) { if (this.stage && (this.idle += dt) > IDLE && this.idle - dt <= IDLE) this.free(); }
  private free() { if (this.now) this.now.skinned = false; if (!this.lender?.active) this.stage?.release(); this.mask?.free(); this.held = false; this.seen = 0; }

  private unrig(n: Hung) { if (n.rig) { n.rig.drop(); n.rig = null; n.told.meshes = []; } }

  drop() {
    if (this.now) this.unrig(this.now);
    swinging.now = null;
    this.unhook(); this.now = this.gone = null; this.held = false; this.seen = 0;
    if (this.stage) { this.stage.u.live.value.set(0, 0, 0, 0); this.stage.u.room.value.set(0, 0, 0, 0); this.stage.u.transom.value.set(0, 0); this.stage.setMask(null); }
  }
  stop() { this.drop(); this.free(); }

  private hook() {
    if (this.inner) return;
    const inner = (this.inner = this.ctx.render);
    const run = (this.ctx.render = this.run = () => { if (this.run !== run || this.within) inner(); else this.frame(inner); });
  }
  private unhook() {
    if (this.inner && this.ctx.render === this.run) this.ctx.render = this.inner;
    this.inner = this.run = null;
  }

  private within = false;
  under(f: () => void) { const was = this.within; this.within = true; try { f(); } finally { this.within = was; } }

  frame(draw: () => void) {
    const n = this.now, S = this.stage;
    if (!n || !S || this.broken || (n.k <= 0 && n.skinned) || this.W.busy || this.lender?.active || (this.W.held?.state === 'inside') !== n.inside) { draw(); return; }
    let drew = false, bad = false;
    const once = () => { drew = true; try { draw(); } catch (e) { bad = true; throw e; } };
    try { this.paint(n, S, once); } catch (e) {
      if (bad) throw e;
      this.fail(e);
      if (!drew) draw();
    }
  }

  private paint(n: Hung, S: Stage, draw: () => void) {
    const ctx = this.ctx, cam = ctx.camera, U = S.u, d = n.door, { x: w, y: h } = ctx.renderer.getDrawingBufferSize(this.size);
    cam.updateMatrixWorld();
    const e = this.e.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(n.local);
    if (e.z < 0.02 && this.held && n.d.way.held && n.k > 0 && !n.view) {
      e.z = Math.max(e.z, -0.6); e.x = clamp(e.x, -d.width / 2 + 0.25, d.width / 2 - 0.25);
      U.live.value.set(1, 0, 0, this.glazing(n, S, e.z));
      this.from.copy(e); this.pushed = 0; this.last = ctx.time;
      this.pose(n, S, e, h); S.draw(); this.stats.frames++;
      return;
    }
    if (e.z < 0.02) { this.held = false; draw(); return; }
    this.m.multiplyMatrices(cam.projectionMatrix, this.m2.multiplyMatrices(cam.matrixWorldInverse, n.world));
    if (n.k <= 0) {
      const c = this.f.set(0, d.height / 2, 0).applyMatrix4(this.m2);
      if (c.z > -0.5) { draw(); return; }
      c.applyMatrix4(cam.projectionMatrix);
      if (Math.abs(c.x) > 0.6 || Math.abs(c.y) > 0.6) { draw(); return; }
    }
    const P = ctx.services.player, seen = !!P.character?.object?.visible;
    S.fit(S.near, w, h);
    S.into(S.near, n.k > 0 ? () => whole(P.character?.object, draw) : draw);
    let masked = false;
    const depth = seen && !this.unmasked ? depthOf(ctx) : null;
    if (depth && !this.mask) this.mask = new Mask(ctx.renderer, depth);
    if (depth) {
      this.mask!.draw(depth, cam, n.local, this.f.set(P.position.x, P.position.y, P.position.z).applyMatrix4(n.local));
      S.setMask(this.mask!.target.texture); masked = true; this.stats.masked++;
    } else S.setMask(null);
    U.live.value.set(1, 1, masked ? 1 : 0, n.view ? 2 : n.clear ? 1 : 0);
    if (n.clear && n.k > 0 && !n.view && U.seen) {
      if (e.z >= CLOSE ? e.z < CLOSE + 1.5 || !this.seen : !this.seen) this.keep(S, e.z, w, h);
      if (e.z < CLOSE) U.live.value.w = this.glazing(n, S, e.z);
    }
    if (this.lender && this.lender.free !== undefined) this.lender.free = 0;
    if (!n.skinned) {
      n.skinned = true;
      this.dress(n, S);
      (U.skin.value as THREE.Matrix4).copy(this.m);
      this.gauge(S, d);
      S.copy(S.near, S.first, Math.max(4, w >> 1), Math.max(4, h >> 1));
      S.meter();
    }
    (U.plate.value as THREE.Matrix4).copy(this.m);
    this.pushed = 0; this.last = ctx.time; this.held = n.k > 0 && !n.view;
    const hw = Math.max(0.05, d.width / 2 - 0.3), pull = n.d.way.held && !n.view ? span(0.9, 0.2, e.z) : 0;
    const x = lerp(e.x, clamp(e.x, -hw, hw), pull);
    if (Math.abs(x - e.x) > 1e-3) { e.x = x; U.live.value.y = 0; }
    this.from.copy(e);
    this.pose(n, S, e, h);
    this.turn.copy(this.q);
    S.draw();
    this.stats.frames++;
  }

  private keep(S: Stage, z: number, w: number, h: number) {
    const m = this.m.elements;
    const H = this.seenAt.set(m[0], m[4], 0, m[12], m[1], m[5], 0, m[13], 0, 0, 1, 0, m[3], m[7], 0, m[15]);
    if (Math.abs(H.determinant()) < 1e-9) return;
    H.invert();
    S.copy(S.near, S.far, w, h);
    (S.u.seen.value as THREE.Matrix4).copy(this.m);
    this.seen = z;
  }

  private glazing(n: Hung, S: Stage, z: number) {
    if (!n.clear) return 0;
    if (!this.seen) return 1;
    const k = 1 - 0.15 * clamp((this.seen - z) / (this.seen + 0.3), 0, 1);
    (S.u.seenAt.value as THREE.Matrix4).multiplyMatrices(this.seenAt, this.m2.makeScale(k, k, 1));
    return 3;
  }

  private gauge(S: Stage, d: Seated) {
    const at = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(this.m);
    const c0 = at(0, d.height * 0.55), c1 = at(d.width / 2, d.height * 0.55), c2 = at(0, d.height);
    S.u.meter.value.set(c0.x * 0.5 + 0.5, 0.5 - c0.y * 0.5, Math.abs(c1.x - c0.x) * 0.5, Math.abs(c2.y - c0.y) * 0.5);
  }

  private dress(n: Hung, S: Stage) {
    const U = S.u, d = n.door, col = new THREE.Color(d.color), day = 1 - (this.ctx.services.env?.night ?? 0);
    U.ghost.value.set(d.clear ? 4 : 0, 0.6, 1.7, 0); S.setGhost(null);
    U.size.value.set(d.width, d.height);
    U.leaf.value.set(d.kind === 'open' ? 0 : d.leaves, d.hinge, FINISH_ID[d.finish], n.inside && (d.finish === 'glass' || d.finish === 'metal') ? 1 : 0);
    U.tint.value.set(col.r, col.g, col.b);
    U.wallTone.value.set(0.55, 0.5, 0.44);
    const R = n.room;
    if (R) {
      const hw = d.width / 2 + 0.1, tone = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k);
      const w = tone(R.wall, 0.75), f = tone(R.floor, 0.8), b = tone(R.dado, R.dado === R.wall ? 0.6 : 0.8);
      U.room.value.set(Math.max(hw, R.left), Math.max(hw, R.right), R.deep, Math.max(d.height + 0.2, R.high));
      U.wallTone.value.set(w.r, w.g, w.b); U.floorTone.value.set(f.r, f.g, f.b); U.dado.value.set(b.r, b.g, b.b, R.onward ? 1 : 0);
    } else U.room.value.set(0, 0, 0, 0);
    const tr = n.inside && !n.clear ? transomOf(n.d, d) : null;
    U.transom.value.set(tr?.[0] ?? 0, tr?.[1] ?? 0);
    U.beyond.value.set(n.inside ? 1 : 0, day, 1, 0);
    U.seat.value.set(d.exact || d.seated === 'measured' ? 0.02 : n.real ? 0.04 : 0.1, !d.exact && d.seated ? 0.7 : 0, 0);
  }

  private pose(n: Hung, S: Stage, e: THREE.Vector3, h: number, kept = false) {
    const U = S.u, d = n.door, cam = this.ctx.camera, o = d.kind === 'open' ? 1 : n.k, P = cam.projectionMatrix.elements;
    U.eye.value.set(e.x, Math.max(0.05, e.y), e.z);
    if (kept) this.q.copy(this.turn);
    else this.q.setFromRotationMatrix(this.m2.multiplyMatrices(n.local, cam.matrixWorld));
    (U.rays.value as THREE.Matrix4).makeRotationFromQuaternion(this.q).scale(this.f.set(1 / P[0], 1 / P[5], 1));
    U.px.value = 2 / P[5] / h;
    if (d.kind === 'sliding') U.swing.value.set(1, 0, o * (d.width / 2) * 0.95, 1);
    else U.swing.value.set(Math.cos(o * TURN), Math.sin(o * TURN), 0, 0);
    const appear = Math.min(n.shown, span(0, 0.12, o));
    const keep = n.view ? 0 : n.real ? lerp(1, d.finish === 'glass' && n.inside ? 0.1 : d.seated === 'measured' ? 0.9 : d.exact ? 0.8 : 0.7, span(0, 0.6, o)) : 0;
    U.blend.value.set(appear, keep, 0, 0);
    U.misc.value.set(0, d.seated === 'measured' || n.view ? 0 : (n.real ? 0.15 : d.seated ? 0.55 : 1) * appear, this.ctx.time, 0);
  }

  carry() {
    const n = this.now, S = this.stage;
    if (!n || !S || !this.held || this.broken) return false;
    try {
      const dt = clamp(this.ctx.time - this.last, 0, 0.05); this.last = this.ctx.time;
      this.pushed = Math.min(PUSH, this.pushed + dt * 2.5);
      const e = this.e.copy(this.from), hw = Math.max(0, n.door.width / 2 - 0.3);
      e.z -= this.pushed; e.x = lerp(e.x, clamp(e.x, -hw, hw), this.pushed / PUSH);
      S.u.live.value.set(1, 0, 0, this.glazing(n, S, e.z));
      this.pose(n, S, e, this.size.y, true);
      S.draw();
      return true;
    } catch (err) { this.fail(err); return false; }
  }

  private pass(n: Hung) { swinging.now = null; this.unhook(); this.gone = n; this.jump = null; this.now = null; this.held = false; }

  opens() {
    if (!this.stage || this.broken || this.lender?.active) return false;
    const n = this.now;
    if (n && this.held && (this.W.held?.state === 'inside') !== n.inside) this.pass(n);
    return !!this.gone;
  }

  take(draw: () => void) {
    const S = this.stage!;
    let drew = false, bad = false;
    try {
      this.seen = 0;
      S.fit(S.far, this.size.x, this.size.y);
      S.into(S.far, () => { drew = true; try { draw(); } catch (e) { bad = true; throw e; } });
    } catch (e) { if (bad) throw e; this.fail(e); if (!drew) draw(); }
  }

  reveal(share: number) {
    const n = this.gone, S = this.stage;
    if (!n || !S) return;
    try {
      const cam = this.ctx.camera, U = S.u, p = 1 - share;
      cam.updateMatrixWorld();
      const e = this.e.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(n.local);
      const hw = Math.max(0, n.door.width / 2 - 0.25);
      if (!this.jump) { this.jump = e.clone().sub(this.from); this.jump.z += this.pushed; }
      e.sub(this.jump);
      e.x = clamp(e.x, -hw, hw); e.y = clamp(e.y, 0.8, n.door.height - 0.2); e.z = Math.min(e.z, this.from.z - this.pushed) - p * 0.4;
      U.live.value.set(1, 0, 0, 0);
      this.pose(n, S, e, this.size.y, true);
      U.blend.value.set(1, U.blend.value.y, n.clear ? 1 : span(0, 0.35, p), span(0.35, 1, p));
      S.draw();
      this.stats.revealed++;
      if (share <= 0) this.drop();
    } catch (err) { this.fail(err); }
  }

  open(d?: Parameters<typeof openOf>[0]) { return d === undefined ? swinging.now?.open ?? 0 : openOf(d); }

  status() {
    const n = this.now;
    return { ...this.stats, ready: this.ready, open: n ? +n.k.toFixed(2) : 0, inside: n?.inside, door: n && { kind: n.door.kind, finish: n.door.finish, leaves: n.door.leaves, w: +n.door.width.toFixed(2), h: +n.door.height.toFixed(2), exact: !!n.door.exact, seated: n.door.seated, clear: n.clear } };
  }
}
