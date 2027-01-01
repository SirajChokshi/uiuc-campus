import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Character, Crowd } from '../api.ts';
import type { Animator } from '../motion.ts';
import { clamp, damp, ease } from '../motionfx/pose.ts';
import { sx } from '../rig.ts';
import { HOLD, RAIN, bindCover, coverOf, dropCover, newCover, prepareCover, shaft, spread, gripIn, type Cover, type Covered } from './rainpose.ts';
import { CANOPIES, Umbrellas, fitUmbrella, plainUmbrella, shade } from './umbrella.ts';

interface V3 { x: number; y: number; z: number }
export interface Passer {
  readonly id: number; readonly alive?: boolean; readonly position: V3; readonly yaw: number; readonly state: string; readonly speed: number;
  readonly jogger?: boolean; readonly npc?: unknown; readonly dist?: number; readonly reaction?: string;
  readonly look?: { outfit?: string };
  readonly group?: { members: readonly Passer[]; leader: Passer } | null;
  readonly edge?: { passage?: boolean } | null;
  readonly view: unknown;
}
interface Handle { crowd: number | null; full: Character | null }
interface Body { anim: Animator; slot: number; model: { role: string } | null; look: { parts: number }; awaited?: boolean }
interface Shared { joints: ArrayLike<number>; poses: Float32Array; livePoses: Float32Array; data: Float32Array; clips: { clips: Map<string, { start: number }> }; detail?: { table: Float32Array; blockOf(m: object): number } | null }
interface Lent { R: Shared; at: (i: number) => Body | undefined; posed: () => boolean }

const lent = new WeakMap<object, Lent>();
export function lendCrowd(o: object, R: Shared, at: Lent['at'], posed: Lent['posed']) { lent.set(o, { R, at, posed }); }

const KEEPS = new Set(['idle', 'walk', 'run', 'sprint', 'talk', 'wave', 'phone', 'phone_call', 'laugh', 'nod', 'shake_head', 'shrug', 'point', 'look_up', 'look_around', 'check_watch', 'hands_on_hips', 'stretch', 'apologize', 'gasp', 'calm_down', 'cheer', 'cheer_pump', 'drink', 'film']);
const SHIELDS = new Set(['idle', 'walk', 'run', 'sprint']);
const LOW = /^(get_up|sit|stand_up|car_|tumble|down)/;
const DROPS = new Set(['hit', 'down']);
const SETTLE = 1;

const hash = (n: number, salt: number) => { let h = Math.imul(n ^ salt, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function chooseCover(p: Passer, role = p.look?.outfit): Cover | null {
  if (p.jogger || role === 'police') return null;
  const u = hash(p.id, 17);
  const g = p.group, lead = g?.leader ?? p, i = g ? g.members.indexOf(p) : 0;
  const sporty = role === 'athlete';
  if (g && g.members.length > 1) {
    if (hash(lead.id, 17) < 0.75 && !sporty) return i % 2 === 0 ? 'umbrella' : null;
    return u < 0.4 ? 'hand' : u < 0.6 ? 'hands' : u < 0.8 ? 'hunch' : null;
  }
  if (!sporty && u < 0.58) return 'umbrella';
  const w = sporty ? u : (u - 0.58) / 0.42;
  return w < 0.34 ? 'hand' : w < 0.58 ? 'hands' : w < 0.82 ? 'hunch' : null;
}

interface One { c: Covered; p: Passer; body: Body | null;   full: (Character & { member?: Body }) | null; id: number; wait: number; color: THREE.Color; size: number; roofed: boolean; probe: number; fresh: boolean; stamp: number; hurry: number;   aside: number;   rest: number;   age: number }

const at = new THREE.Vector3(), up = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), from = { x: 0, y: 0, z: 0 }, UPWARD = { x: 0, y: 1, z: 0 }, across = { x: 0, y: 0, z: 0 };
const STRIDE = 48;

export class Downpour {
  private ctx: Ctx; private L: Lent;
  private people = new Map<Passer, One | null>();
  private drawn: One[] = [];
  umbrellas: Umbrellas | null = null;
  private stamp = 0;
  private probes = 0;
  private looks = 0;

  constructor(ctx: Ctx, L: Lent, ready = false) {
    this.ctx = ctx; this.L = L;
    const idle = L.R.clips.clips.get('idle');
    prepareCover(L.R.joints, (r) => { if (idle) r.read(L.R.poses, idle.start); });
    if (ready || !ctx.assets) this.make(null, null);
    else void this.load().catch((e) => { console.warn('characters: umbrellas', e); this.make(null, null); });
    const before = ctx.scene.onBeforeRender, self = this;
    ctx.scene.onBeforeRender = function (...args) { before.apply(this, args); if (args[2] === ctx.camera) self.draw(ctx.camera); };
  }

  private make(near: THREE.BufferGeometry | null, far: THREE.BufferGeometry | null) {
    if (this.umbrellas) return;
    const a = fitUmbrella(shade(near ?? plainUmbrella()));
    this.umbrellas = new Umbrellas(a, far ? fitUmbrella(shade(far)) : a, this.ctx.config?.quality === 'medium' ? 110 : 170);
    this.ctx.scene.add(this.umbrellas.object); this.umbrellas.object.updateMatrixWorld(true);
  }

  private async load() {
    const A = this.ctx.assets, id = 'prop_held_umbrella';
    const shape = async (lod: number) => {
      const g = A.get?.(id) ? await A.gltf(id, lod) : null;
      let out: THREE.BufferGeometry | null = null;
      g?.scene.updateMatrixWorld(true);
      g?.scene.traverse((o) => { const m = o as THREE.Mesh; if (!out && m.isMesh) out = m.geometry.clone().applyMatrix4(m.matrixWorld); });
      return out as THREE.BufferGeometry | null;
    };
    const [near, far] = await Promise.all([shape(0), shape(1)]);
    this.make(near ?? far, far);
  }

  private meet(p: Passer, b: Body): One | null {
    const kind = chooseCover(p, b.model?.role);
    if (!kind) return null;
    const c = newCover(kind, kind === 'umbrella' || hash(p.id, 5) < 0.6 ? 1 : 0);
    c.tiltZ = (hash(p.id, 9) - 0.3) * 0.1; c.tiltX = (hash(p.id, 11) - 0.5) * 0.08;
    return { c, p, body: null, full: null, id: -1, wait: 0.08 + hash(p.id, 3) * 0.4, color: CANOPIES[Math.floor(hash(p.id, 13) * CANOPIES.length)], size: 0.96 + hash(p.id, 19) * 0.08, roofed: false, probe: 0, fresh: true, stamp: 0, hurry: 0, aside: 0, rest: 0, age: 0 };
  }

  update(list: Iterable<Passer>, dt: number) {
    const env = this.ctx.services.env, sky = env?.weather, falling = env?.rain ?? (sky === 'rain' || sky === 'storm' ? 1 : 0);
    this.stamp++; this.probes = 6; this.looks = 40; this.drawn.length = 0;
    for (const p of list) {
      if (p.npc) continue;
      const h = p.view as Handle | null;
      const b = !h ? undefined : h.full ? (h.full as Character & { member?: Body }).member : h.crowd !== null ? this.L.at(h.crowd) : undefined;
      if (!b) continue;
      let o = this.people.get(p);
      if (o === undefined) this.people.set(p, (o = this.meet(p, b)));
      if (!o) continue;
      o.stamp = this.stamp; o.full = h!.full; o.id = h!.crowd ?? -1;
      const able = !!b.model && !b.look.parts && !b.anim.hero;
      this.step(o, b, able && falling > o.wait, dt);
      const to = o.c.k > 0 ? b : null;
      if (o.body !== to || (to && RAIN.count && coverOf(to.anim) !== o.c)) { if (o.body) dropCover(o.body.anim, o.c); o.body = to; if (to) bindCover(to.anim, o.c); }
      if (o.c.k > 0) this.drawn.push(o);
    }
    for (const [p, o] of this.people) {
      if (o && o.stamp !== this.stamp) { if (o.body) dropCover(o.body.anim, o.c); o.body = null; o.fresh = true; }
      if (p.alive === false) this.people.delete(p);
    }
    RAIN.count = this.drawn.length;
  }

  private step(o: One, b: Body, wet: boolean, dt: number) {
    const { c, p } = o, a = b.anim, shown = a.shown as string, brolly = c.kind === 'umbrella';
    const name = a.cur.clip.name, calm = a.moving || !LOW.test(name);
    let want = wet && calm && (brolly ? KEEPS.has(shown) : SHIELDS.has(shown) && !a.shotLength && !a.held && p.reaction !== 'shelter' && p.state !== 'chat' && p.state !== 'greet' && p.state !== 'phone');
    if (want && brolly) {
      const busy = a.held?.side ?? -1;
      if (busy === c.side) { if (c.k > 0 && !o.fresh && o.age > SETTLE) want = false; else c.side = 1 - busy; }
    }
    o.age = o.fresh ? (wet ? 0 : SETTLE) : o.age + dt;
    if (want && (o.probe -= dt) <= 0 && (p.dist ?? 0) < 60 && (this.probes > 0 || (o.fresh && this.looks-- > 0))) {
      this.probes--; o.probe = 0.8 + hash(p.id, 23) * 0.6;
      const ahead = p.speed > 0.5 ? 3 : 0;
      o.roofed = !!p.edge?.passage || (this.roof(p.position.x, p.position.y, p.position.z) && (!ahead || this.roof(p.position.x - Math.sin(p.yaw) * ahead, p.position.y, p.position.z - Math.cos(p.yaw) * ahead)));
      if (brolly && !o.roofed) o.aside = this.wall(p, -1) - this.wall(p, 1);
    }
    const free = want;
    if (wet && !free) o.rest = 1.5; else if (o.rest > 0) { o.rest -= dt; want = false; }
    if (o.roofed) want = false;
    const fresh = o.fresh;
    if (o.fresh) { o.fresh = false; o.rest = 0; c.k = want ? 1 : 0; }
    else if (want && o.age < SETTLE && c.k === 0) c.k = 1;
    else if (want) c.k = Math.min(1, c.k + dt / (brolly ? 1.1 : 0.6));
    else if (c.k > 0) c.k = DROPS.has(p.state) || DROPS.has(name) ? 0 : Math.max(0, c.k - dt / ((!free || o.rest > 0) && wet ? 0.35 : brolly ? 0.9 : 0.7));
    if (brolly && c.k > 0) this.lean(o, fresh ? 10 : dt);
  }

  private roof(x: number, y: number, z: number) { from.x = x; from.y = y + 2.3; from.z = z; return !!this.ctx.physics?.raycast(from, UPWARD, 8, 3); }

  private wall(p: Passer, side: number) {
    from.x = p.position.x; from.y = p.position.y + 2; from.z = p.position.z;
    across.x = Math.cos(p.yaw) * side; across.z = -Math.sin(p.yaw) * side;
    const hit = this.ctx.physics?.raycast(from, across, 0.8, 2);
    return hit ? ease(0.8, 0.3, hit.dist) : 0;
  }

  private lean(o: One, dt: number) {
    const { c, p } = o;
    o.hurry += (clamp((p.speed - 1.2) / 2.5) - o.hurry) * damp(3, dt);
    let x = (hash(p.id, 11) - 0.5) * 0.08;
    const g = p.group;
    if (g) {
      const f = g.members[g.members.indexOf(p) + 1];
      if (f) {
        const dx = f.position.x - p.position.x, dz = f.position.z - p.position.z, side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw), d = Math.hypot(dx, dz);
        x += clamp(side, -1, 1) * 0.22 * ease(1.6, 1.0, d) - HOLD.up.x * sx(c.side) * 0.5 * ease(1.6, 1.0, d);
      }
    }
    x = x * (1 - Math.abs(o.aside)) + o.aside * 0.4;
    c.tiltX += (x - c.tiltX) * damp(4, dt);
    c.tiltZ = (hash(p.id, 9) - 0.3) * 0.08 + o.hurry * 0.15;
  }

  rest() { if (!this.people.size) return; for (const o of this.people.values()) if (o?.body) dropCover(o.body.anim, o.c); this.people.clear(); }

  draw(cam: THREE.Camera) {
    const U = this.umbrellas;
    if (U) {
      U.begin(cam);
      const R = this.L.R;
      for (const o of this.drawn) {
        const { c, p } = o;
        if (c.kind !== 'umbrella' || c.seen !== RAIN.frame || !o.body || c.k < 0.12) continue;
        const body = o.full ? o.full.member : this.L.at(o.id);
        if (!body || body.awaited || coverOf(body.anim) !== c) continue;
        let x = p.position.x, y = p.position.y, z = p.position.z, yaw = p.yaw, s = body.anim.size;
        if (c.placed === RAIN.frame) { x = c.x; y = c.y; z = c.z; yaw = c.yaw; s = c.size; }
        else if (o.full) yaw += R.data[body.slot * STRIDE + 3];
        if (o.full || c.row >= 0) {
          const block = R.detail?.blockOf(body) ?? -1;
          if (block >= 0) gripIn(R.detail!.table, block, c.side, c.grip);
          else gripIn(R.livePoses, c.row >= 0 ? c.row : R.data[body.slot * STRIDE + 4] * 192, c.side, c.grip);
        }
        at.copy(c.grip).multiplyScalar(s).applyAxisAngle(Y, yaw);
        at.x += x; at.y += y; at.z += z;
        shaft(c, up).applyAxisAngle(Y, yaw);
        U.add(at, up, yaw, o.size * s, spread(c), ease(0.12, 0.3, c.k), o.color);
      }
      U.end();
    }
    RAIN.frame++;
  }
}

let now: Downpour | null = null;
export const downpour = () => now;
export function inRain(ctx: Ctx, list: Iterable<Passer>, crowd: Crowd | undefined, dt: number) {
  const sky = ctx.services?.env?.weather, wet = sky === 'rain' || sky === 'storm';
  if (!now) {
    if (!wet) return;
    const L = crowd?.object && lent.get(crowd.object);
    if (!L || !L.posed()) return;
    now = new Downpour(ctx, L);
  } else if (!wet && !RAIN.count && !((ctx.services.env?.rain ?? 0) > 0.05)) { now.rest(); return; }
  now.update(list, dt);
}
