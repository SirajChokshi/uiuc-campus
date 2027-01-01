import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked } from '../../anims.ts';
import type { Character } from '../../api.ts';
import type { Animator, Layer } from '../../motion.ts';
import { addBend } from '../../motionfx/pose.ts';
import { CHEST, HEAD, SPINE, foot, hand, thigh, upper, type Rig } from '../../rig.ts';
import type { TumbleWay } from '../../tumble/names.ts';
import { Bystanders, LINGERS, WAYS, type Slot, type Take } from './table.ts';

const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

const pushes = new WeakMap<Animator, { x: number; z: number; quick: boolean }>();
const moods = new WeakMap<Animator, string>();

const animatorOf = (c: Character) => (c as Character & { member?: { anim: Animator } }).member?.anim;

export function pushed(c: Character, on: boolean, x: number, z: number, quick = false) {
  const a = animatorOf(c);
  if (!a) return;
  if (!on) { if (pushes.has(a)) pushes.delete(a); return; }
  if (x === 0 && z === 0) return;
  const p = pushes.get(a);
  if (p) { p.x = x; p.z = z; p.quick = quick; } else pushes.set(a, { x, z, quick });
}

export function reacting(c: Character, kind: string | undefined) {
  const a = animatorOf(c);
  if (!a) return;
  if (kind) { if (moods.get(a) !== kind) moods.set(a, kind); } else if (moods.has(a)) moods.delete(a);
}

function moody(name: string, mood: string | undefined): Slot | null {
  switch (mood) {
    case 'confront': case 'intervene': return name === 'point' ? 'point' : name === 'hands_on_hips' ? 'glower' : null;
    case 'watch': return name === 'hands_on_hips' ? 'glower' : null;
    case 'bump': return name === 'shake_head' ? 'complain' : null;
    case 'gape': case 'gawk': return name.startsWith('idle') || name === 'hands_on_hips' ? 'gape' : null;
    default: return null;
  }
}

export const moodOf = (a: Animator, name: string) => moody(name, moods.get(a));

export function wayOf(x: number, z: number, face: number): TumbleWay {
  const cs = Math.cos(face), sn = Math.sin(face);
  const right = x * cs - z * sn, ahead = -(x * sn + z * cs);
  return Math.abs(right) > Math.abs(ahead) ? (right > 0 ? 'right' : 'left') : ahead > 0 ? 'forward' : 'back';
}

const row = (t: Take, time: number) => {
  const b = t.baked, u = time / b.clip.dur;
  return b.start + (b.clip.loop ? u % 1 : clamp(u, 0, 1)) * b.frames;
};

interface Plant { on: boolean; wx: number; wz: number; ox: number; oz: number; lift: number }
const aim = new Vector3(), sole = new Quaternion();

const INTO: Partial<Record<Slot, number>> = { stagger: 0.14, duck: 0.16, shove: 0.1, gasp: 0.18 };
const striking = (n: string) => n === 'shove' || n === 'guard' || n.startsWith('punch');
const floored = (n: string) => n === 'hit' || n === 'down' || n === 'get_up' || n === 'cower' || n === 'flinch' || n === 'startle' || n.startsWith('tumble') || n.startsWith('wobble_');
const calm = (n: string) => n.startsWith('idle') || n === 'point' || n === 'angry' || n === 'apologize' || n === 'shake_head' || n === 'hands_on_hips' || n === 'shrug' || n === 'look_around' || n === 'calm_down' || n === 'film';

const carried = (t: number) => 0.5 * (1 - Math.exp(-6 * t)) * (0.4 + 0.6 * ease(0, 0.35, t));
const ALONG: Record<TumbleWay, readonly [number, number]> = { forward: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] };

const ROOM: Partial<Record<Slot, number>> = { point: 0.5, angry: 0.45, calm_down: 0.45, apologize: 0.4, complain: 0.4, shove: 0.28 };

export class Bystand {
  private table: Bystanders;
  private take: Take | null = null;
  private left: Take | null = null;
  private leftAt = 0;
  private of: Baked | null = null;
  private cut = -1;
  private time = 0;
  private was = '';
  private mood: string | undefined;
  private lag = 0;
  private pending = false;
  private kept = false;
  private late = false;
  private jolt = 9;
  private easing = 0;
  private off = 0;
  private reachTo = 1; private roomK = 0;
  private layer: Layer | null = null;
  private over: Take | null = null;
  private held = 0;
  private holding = false;
  private after = 0;
  private hold = 0.4;
  private quick = false;
  private spin = 0;
  private lean = 0;
  private gap = 0;
  private plants: Plant[] = [0, 1].map(() => ({ on: false, wx: 0, wz: 0, ox: 0, oz: 0, lift: 0 }));
  private planting = false;
  private ox = 0; private oz = 0; private trailX = 0; private trailZ = 0; private trailing = false;
  private pushedFrom = false; private from0 = 0; private missX = 0; private missZ = 0;

  constructor(table: Bystanders) { this.table = table; }

  get showing() { return this.take?.name; }
  get on() { return !!this.take; }
  get leaving() { return !!this.left; }
  get holds() { return this.holding; }
  get leaves() { return this.off > 0; }
  get eases() { return this.easing > 0; }
  get keeps() { return this.kept; }
  get steps() { return this.after > 0 || (!!this.take && this.take.slot !== 'stagger' && this.take.slot !== 'shove'); }
  get rounds() { return this.after > 0; }
  get looks() {
    const t = this.take;
    if (t?.slot === 'duck') return 0;
    if (t?.slot === 'stagger') return ease(0.4, 1.4, this.time) * 0.5;
    if (this.after > 0) return 0.5;
    return 1;
  }
  get lead() { return this.lean; }

  round(yaw: number, dt: number) {
    const gap = -yaw, most = this.quick ? 4.6 : 2.6, pull = dt * (this.quick ? 18 : 8);
    const want = clamp(gap * (this.quick ? 6 : 3.2), -most, most);
    this.spin += clamp(want - this.spin, -pull, pull);
    let next = yaw + this.spin * dt;
    if (Math.sign(next) !== Math.sign(yaw) || Math.abs(next) < 0.01) { next = 0; this.spin = 0; }
    this.gap = Math.abs(next);
    this.lean += (clamp(-next * 0.25, -0.3, 0.3) - this.lean) * (1 - Math.exp(-dt * 4));
    if (this.gap === 0 && this.after < 2.4) this.after = 0;
    if (this.gap === 0 && this.off > 0 && this.off < 1) this.off = 0;
    return next;
  }

  sample(a: Animator, N: Rig, drawn: number, x: number, z: number, jump: boolean, dt: number) {
    const cur = a.cur, name = cur.clip.name;
    this.kept = false;
    if (jump) { this.holding = false; this.after = 0; this.left = this.take = null; this.of = null; this.was = ''; this.pending = this.trailing = this.pushedFrom = false; this.trailX = this.trailZ = this.lean = 0; this.jolt = 9; this.easing = this.off = 0; this.roomK = 0; this.unplant(); }
    if (a.moving) this.after = 0;
    else if (this.after > 0) this.after = Math.max(0, this.after - dt);
    if (this.after <= 0) this.lean = 0;
    const mood = moods.get(a);
    let stale = false;
    if (mood !== this.mood) {
      const was = this.shownMood(name, this.mood), now = this.shownMood(name, mood);
      stale = was !== now && cur === this.of && a.cut === this.cut && !this.pending;
      this.mood = mood;
    }
    if (stale) { a.cut++; a.cutDur = 0.4; }
    if (cur !== this.of || a.cut !== this.cut) {
      const again = stale || cur !== this.of || (!cur.clip.loop && a.time < 0.05);
      if (again && !jump && this.take?.slot === 'gape' && this.shownMood(name, this.mood) === 'gape') this.kept = true;
      else if (again && !jump && this.lingers(a, name)) { this.pending = this.kept = true; }
      else if (again) this.enter(a, name, drawn, x, z, jump);
      this.of = cur; this.cut = a.cut;
      if (!this.pending) this.was = name;
    } else if (this.pending && !this.lingers(a, name)) {
      a.cut++; a.cutDur = 0.4;
      this.enter(a, name, drawn, x, z, false);
      this.cut = a.cut; this.was = name;
    }
    if (this.take?.slot === 'gasp' && !this.pending && this.mood === 'gape' && this.time > this.take.baked.clip.dur * 0.62 && this.table.by.has('gape')) {
      a.cut++; a.cutDur = 0.5; this.cut = a.cut;
      this.left = this.take; this.leftAt = this.at(this.take);
      this.take = this.table.pick('gape', a, x, z)!; this.lag = 0; this.time = a.whim * this.take.baked.clip.dur;
    }
    if (this.left) this.leftAt += dt;
    if (this.easing > 0) this.easing = Math.max(0, this.easing - dt);
    if (this.off > 0) this.off = Math.max(0, this.off - dt);
    if (!this.take) return false;
    this.time += dt;
    N.read(this.table.data, row(this.take, this.at(this.take)));
    return true;
  }

  private at(t: Take) {
    if (!this.lag) return this.time;
    const d = t.baked.clip.dur;
    return t.slot === 'duck' ? Math.max(0, this.time - this.lag) : clamp((this.time - this.lag) / (d - this.lag), 0, 1) * d;
  }

  private lingers(a: Animator, name: string) {
    const t = this.take;
    if (!t || a.moving || striking(name) || floored(name) || name === 'stagger' || name === 'duck') return false;
    if (LINGERS[t.slot]) {
      if (!calm(name)) return false;
      const end = t.baked.clip.dur + this.lag;
      if (t.slot === 'duck') return this.time < end - 0.15;
      if (this.quick) return false;
      return this.time < end * 0.8 || (this.gap > 1.2 && this.after > 0 && this.time < end + 0.3);
    }
    return this.late && !t.baked.clip.loop && calm(name) && this.time < t.baked.clip.dur - 0.2;
  }

  private enter(a: Animator, name: string, drawn: number, x: number, z: number, jump: boolean) {
    const wasLate = this.pending;
    this.pending = false;
    this.left = jump ? null : this.take; this.leftAt = this.take ? this.at(this.take) : 0;
    this.take = this.choose(a, name, this.was, drawn, x, z, jump);
    this.late = wasLate && !!this.take;
    if (this.holding && this.take?.slot !== 'stagger') this.release();
    if (this.take?.slot === 'duck' && !jump) { this.held = drawn; this.holding = true; this.hold = this.take.baked.clip.dur * 0.75; this.quick = false; }
    if (this.take?.slot === 'angry' && this.mood === 'watch' && !this.left && !jump) this.jolt = 0;
    if (striking(name)) { if (this.after > 0) this.quick = true; }
    else if (floored(name)) this.after = 0;
    this.lag = this.take?.slot === 'duck' ? this.table.order(this.take) * 0.05 : this.take?.slot === 'gasp' ? ((a.whim * 97) % 1) * 0.16 : 0;
    const c = this.take?.baked.clip;
    this.time = c?.loop ? a.whim * (this.take!.slot === 'angry' || this.take!.slot === 'calm_down' ? 0.3 : c.dur) : 0;
    if (this.take?.slot === 'stagger' && !jump) { this.ox = x; this.oz = z; this.from0 = drawn; this.trailing = this.pushedFrom = this.take.carried; }
    if (jump) return;
    const into = this.take ? INTO[this.take.slot] ?? 0.35 : 0;
    const out = this.left && !striking(name) && !floored(name) ? (a.moving ? 0.45 : this.left.slot === 'stagger' ? 0.35 : 0.45) : 0;
    const carry = !this.left && this.easing > 0 && !striking(name) && !floored(name) ? this.easing : 0;
    a.cutDur = Math.max(a.cutDur, into, out, carry);
    this.easing = this.take ? 0 : out || carry;
    if (out) { this.off = 1.2; if (this.after <= 0) { this.quick = true; this.spin = 0; } } else if (this.take || striking(name) || floored(name)) this.off = 0;
  }

  private shownMood(name: string, mood: string | undefined) {
    const m = moody(name, mood);
    return m && this.table.by.has(m) ? m : null;
  }

  private choose(a: Animator, name: string, prev: string, drawn: number, x: number, z: number, jump: boolean) {
    if (name.startsWith('wobble_')) {
      const w = WAYS.find((w) => name === `wobble_${w}`);
      return w ? this.table.stagger(w, a, x, z) : null;
    }
    const m = moody(name, moods.get(a));
    if (m) return this.table.pick(m, a, x, z);
    if (!this.table.by.has(name) || name === 'point') return null;
    if (name !== 'stagger') return this.table.pick(name, a, x, z);
    if (prev === 'guard' || prev.startsWith('punch')) return null;
    const p = pushes.get(a), b = a.ctl?.blow;
    const px = p ? p.x : b ? x - b.x : 0, pz = p ? p.z : b ? z - b.z : 0;
    if (jump || Math.hypot(px, pz) < 1e-3) return this.table.stagger('back', a, x, z);
    const way = wayOf(px, pz, drawn);
    this.quick = !!p?.quick;
    this.hold = this.quick ? 0.08 : way === 'forward' ? 0.5 : 0.4;
    this.held = drawn; this.holding = true; this.after = 0; this.gap = 0;
    return this.table.stagger(way, a, x, z);
  }

  settle(snap: Rig, spare: Rig, fade: number) {
    const t = this.left;
    if (!t) return;
    snap.blend(spare.read(this.table.data, row(t, this.leftAt)), Math.min(1, fade * 3));
  }

  private release() { this.holding = false; this.after = 2.6; this.spin = 0; this.lean = 0; }

  face(facing: number) {
    const yaw = wrap(this.held - facing);
    this.gap = Math.abs(yaw);
    if (this.time > this.hold) this.release();
    return yaw;
  }

  private unplant() {
    this.planting = false; this.missX = this.missZ = 0;
    for (const p of this.plants) { p.on = false; p.ox = p.oz = p.lift = 0; }
  }

  trail(a: Animator, R: Rig, x: number, z: number, face: number, dt: number) {
    if (this.jolt < 0.8) {
      this.jolt += dt;
      const k = ease(0, 0.12, this.jolt) * (1 - ease(0.15, 0.7, this.jolt));
      addBend(R, SPINE, -0.08 * k); addBend(R, CHEST, -0.08 * k); addBend(R, HEAD, 0.1 * k);
    }
    if (this.trailing && this.take?.slot === 'stagger' && !a.moving) {
      const k = 0.6 * (1 - ease(0, 0.35, this.time));
      this.trailX = -(x - this.ox) * k; this.trailZ = -(z - this.oz) * k;
      const d = Math.hypot(this.trailX, this.trailZ), most = 0.2 * a.size;
      if (d > most) { this.trailX *= most / d; this.trailZ *= most / d; }
      if (k <= 0) this.trailing = false;
    } else {
      this.trailing = false;
      if (this.trailX === 0 && this.trailZ === 0) return;
      const k = Math.exp(-dt * 10);
      this.trailX *= k; this.trailZ *= k;
      if (Math.abs(this.trailX) + Math.abs(this.trailZ) < 1e-3) { this.trailX = this.trailZ = 0; return; }
    }
    if (this.holding) face = this.held;
    const cs = Math.cos(face), sn = Math.sin(face), S = a.size;
    R.root.x += (this.trailX * cs - this.trailZ * sn) / S;
    R.root.z += (this.trailX * sn + this.trailZ * cs) / S;
  }

  private room(a: Animator, R: Rig, x: number, z: number, dt: number) {
    const t = this.take, gap = t ? ROOM[t.slot] : undefined, at = gap ? a.ctl?.target() : null;
    const d = at ? Math.hypot(at.x - x, at.z - z) / a.size : 9, on = !!gap && d < 1.6;
    if (on) this.reachTo = Math.max(0.25, d - gap!);
    if (!on && this.roomK <= 0) return;
    this.roomK = clamp(this.roomK + (on ? dt * 4 : -dt * 4), 0, 1);
    for (let s = 0; s < 2; s++) {
      const h = R.at[hand(s)], over = -h.z - this.reachTo;
      if (over <= 0) continue;
      const back = ((over * over) / (over + 0.06)) * ease(0, 1, this.roomK);
      aim.set(h.x, h.y - back * 0.3, h.z + back);
      R.reach(upper(s), aim, -0.03);
      R.fk1(hand(s) + 1);
    }
  }

  plant(a: Animator, R: Rig, x: number, z: number, face: number, dt: number) {
    this.room(a, R, x, z, dt);
    const t = this.take;
    const on = t?.slot === 'stagger' && this.time < t.baked.clip.dur * 0.95 && !a.moving;
    if (!on && !this.planting) return;
    if (a.moving) { this.unplant(); return; }
    this.planting = true;
    const cs = Math.cos(face), sn = Math.sin(face), S = a.size;
    if (on && t.way && t.carried && this.pushedFrom) {
      const [ax, az] = ALONG[t.way], want = carried(this.time) * S, c0 = Math.cos(this.from0), s0 = Math.sin(this.from0);
      const ux = ax * c0 + az * s0, uz = az * c0 - ax * s0;
      const along = (x - this.ox + this.trailX) * ux + (z - this.oz + this.trailZ) * uz;
      const miss = clamp(want - along, -0.3 * S, 0.3 * S) * (1 - ease(0.55, 0.95, this.time));
      this.missX = ux * miss; this.missZ = uz * miss;
    } else { const k = Math.exp(-dt * 12); this.missX *= k; this.missZ *= k; }
    const fx = (this.missX * cs - this.missZ * sn) / S, fz = (this.missX * sn + this.missZ * cs) / S;
    let any = on;
    for (let s = 0; s < 2; s++) {
      const p = this.plants[s], f = R.at[foot(s)], rest = R.rest[foot(s)].y;
      const bx = f.x + fx, bz = f.z + fz;
      const wx = x + (bx * cs + bz * sn) * S, wz = z + (bz * cs - bx * sn) * S;
      const down = on && f.y < rest + 0.03;
      if (down && !p.on) { p.on = true; p.wx = wx + p.ox; p.wz = wz + p.oz; }
      if (p.on) {
        p.ox = p.wx - wx; p.oz = p.wz - wz;
        const off = Math.hypot(p.ox, p.oz), most = 0.2 * S;
        if (off > most) { p.ox *= most / off; p.oz *= most / off; p.wx = wx + p.ox; p.wz = wz + p.oz; }
        if (!down) p.on = false;
      } else {
        const k = Math.exp(-dt * 12);
        p.ox *= k; p.oz *= k;
      }
      const off = Math.hypot(p.ox, p.oz);
      p.lift += ((p.on ? 0 : Math.min(0.05, off * 0.4)) - p.lift) * (1 - Math.exp(-dt * 25));
      if (off > 1e-3 || p.lift > 1e-3 || Math.abs(fx) + Math.abs(fz) > 1e-3) any = true; else continue;
      const lx = (p.ox * cs - p.oz * sn) / S, lz = (p.ox * sn + p.oz * cs) / S;
      aim.set(bx + lx, f.y + p.lift, bz + lz);
      sole.copy(R.world[foot(s)]);
      R.reach(thigh(s), aim, 0.03);
      R.turnTo(foot(s), sole);
    }
    if (!any) this.unplant();
  }

  layered(a: Animator, L: Layer, N: Rig) {
    if (L !== this.layer) {
      this.layer = L;
      const n = L.clip.clip.name, m = moody(n, moods.get(a));
      this.over = n === 'stagger' || (n === 'point' && !m) ? null : this.table.pick(m ?? n, a);
    }
    if (!this.over) return false;
    const c = this.over.baked.clip, t = L.at * L.rate;
    N.read(this.table.data, row(this.over, c.loop ? t : (t / L.clip.clip.dur) * c.dur));
    return true;
  }
}
