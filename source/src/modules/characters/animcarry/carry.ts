import { Quaternion, Vector3 } from 'three/webgpu';
import { SEATS, type Clip, type Held } from '../anims.ts';
import { isIndoor } from '../climb/indoor/names.ts';
import type { Animator } from '../motion.ts';
import { clamp, ease } from '../motionfx/pose.ts';
import { CHEST, HIPS, Rig, clav, hand, sx } from '../rig.ts';
import { performing } from '../climb/parade/holds.ts';

export const REACH = 0.3, DIP = 0.08, RETURN = 0.4;
const SETTLE = 0.3;

type Arm = Quaternion[];
const armOf = (r: Rig, s: number): Arm => [0, 1, 2, 3, 4].map((i) => r.local[clav(s) + i].clone());

interface Known { pocket: Arm[]; carry: Map<string, Arm> }
let known: Known | null = null;

export function learnCarry(library: readonly Clip[], rig: Rig) {
  const r = new Rig(rig.rest.flatMap((p) => p.toArray()));
  const pocket = [0, 1].map((s) => {
    r.reset().fk();
    const k = sx(s), hip = r.rest[HIPS];
    r.arm(s, new Vector3(k * 0.15, hip.y + 0.03, hip.z - 0.08), new Vector3(k * 0.6, 0, 1), new Vector3(-k, 0, 0.3), new Vector3(-k * 0.15, -1, -0.15));
    r.grip(s, 0.35);
    return armOf(r, s);
  });
  const carry = new Map<string, Arm>();
  for (const c of library) {
    const h = c.held;
    if (!h || pockets(h) || c.name.startsWith('home_') || carry.has(`${h.item}|${h.side}`)) continue;
    let low = Infinity, at = 0;
    for (let i = 0; i < 24; i++) {
      r.reset(); c.pose(r, i / 24); r.fk();
      const y = r.at[hand(h.side)].y - r.at[CHEST].y;
      if (y < low) { low = y; at = i / 24; }
    }
    r.reset(); c.pose(r, at); r.fk();
    carry.set(`${h.item}|${h.side}`, armOf(r, h.side));
  }
  known = { pocket, carry };
}

const pockets = (h: Held) => h.item.includes('phone');
const same = (a: Held | null, b: Held | null) => !!a && !!b && a.item === b.item && a.side === b.side;

const BUSY = /^(down|get_up|roll|drive|ride|vault|mantle|climb|swim|tread|wade|punch|kick|guard|shove|cower|kneel|handoff|receive|throw|catch|pick_up|interact|tumble_|leap_|jump|fall)/;
function busy(a: Animator) {
  const c = a.cur.clip, n = c.name;
  return !!c.door || BUSY.test(n) || isIndoor(n) || (n in SEATS && n !== 'sit') || n.startsWith('sit_ground') || (a.moving && a.speed > 3);
}

type Phase = 'still' | 'out' | 'away';

export class Carry {
  item: Held | null = null;
  shown: Held | null = null;
  private idle = 1;
  get live() { return this.idle < 0.5; }
  age(dt: number, a: Animator) { if (a === this.owner) this.idle += dt; }
  private phase: Phase = 'still';
  private t = 0;
  private from: Arm = [0, 1, 2, 3, 4].map(() => new Quaternion());
  private last: Arm = [0, 1, 2, 3, 4].map(() => new Quaternion());
  private seen = false;
  private tracked = -1;
  private hold = 0;
  private lent = false;
  private x = 0; private z = 0;

  owner: Animator | null = null;
  copy() {
    const c = new Carry();
    c.item = this.item; c.shown = this.item; c.hold = this.hold;
    return c;
  }

  private settle(want: Held | null) {
    if (want) this.item = want;
    else if (this.item && pockets(this.item)) this.item = null;
    this.shown = this.item; this.phase = 'still'; this.t = 0;
    this.hold = this.item && !want ? 1 : 0;
  }

  private begin(p: Phase, r: Rig, s: number) {
    this.phase = p; this.t = 0;
    for (let i = 0; i < 5; i++) this.from[i].copy(this.tracked === s ? this.last[i] : r.local[clav(s) + i]);
  }

  pose(a: Animator, r: Rig, dt: number, x: number, z: number) {
    const L = a.layer, seated = a.anim === 'sit' && L && L.w > 0.5 ? L.clip.clip.held ?? null : null;
    const want = seated ?? a.cur.clip.held ?? null;
    const jumped = !this.seen || !this.live || dt > 0.5 || Math.hypot(x - this.x, z - this.z) > 2.5;
    this.x = x; this.z = z; this.idle = 0;
    if (!known) { this.shown = want; return; }
    if (seated || this.lent) {
      this.lent = !!seated;
      this.item = this.shown = want; this.phase = 'still'; this.hold = 0; this.seen = true; this.tracked = -1;
      return;
    }
    if (!want && busy(a)) {
      this.item = this.shown = null; this.phase = 'still'; this.hold = 0; this.seen = true; this.tracked = -1;
      return;
    }
    if (jumped) this.settle(want);
    dt = clamp(dt, 0, 0.1);
    if (!jumped) this.advance(want, r, dt);
    const it = this.item;
    if (!it) { this.seen = true; this.tracked = -1; return; }
    const s = it.side, base = clav(s);
    if (this.phase !== 'still') {
      const P = known.pocket[s];
      if (this.t < REACH) {
        const k = ease(0, REACH, this.t);
        for (let i = 0; i < 5; i++) r.local[base + i].slerpQuaternions(this.from[i], P[i], k);
      } else {
        const k = ease(REACH + DIP, REACH + DIP + RETURN, this.t);
        for (let i = 0; i < 5; i++) r.local[base + i].slerp(P[i], 1 - k);
      }
      for (let i = 0; i < 5; i++) r.fk1(base + i);
    } else {
      const C = known.carry.get(`${it.item}|${s}`);
      const goal = C && !same(want, it) ? 1 : 0;
      this.hold = goal > this.hold ? Math.min(1, this.hold + dt / SETTLE) : Math.max(0, this.hold - dt / SETTLE);
      if (C && this.hold > 0) {
        const k = ease(0, 1, this.hold);
        for (let i = 0; i < 5; i++) r.local[base + i].slerp(C[i], k);
        for (let i = 0; i < 5; i++) r.fk1(base + i);
      }
    }
    for (let i = 0; i < 5; i++) this.last[i].copy(r.local[base + i]);
    this.seen = true; this.tracked = s;
  }

  private advance(want: Held | null, r: Rig, dt: number) {
    const it = this.item;
    switch (this.phase) {
      case 'still':
        if (want && !it) { this.item = want; this.hold = 0; this.begin('out', r, want.side); }
        else if (it && want && same(want, it)) this.item = this.shown = want;
        else if (it && want) this.begin('away', r, it.side);
        else if (it && pockets(it)) this.begin('away', r, it.side);
        break;
      case 'out':
      case 'away': {
        this.t += dt;
        const out = this.phase === 'out';
        this.shown = (this.t >= REACH) === out ? it : null;
        if (this.t >= REACH + DIP + RETURN) {
          this.phase = 'still';
          if (!out) { this.item = this.shown = null; this.hold = 0; }
        }
        break;
      }
      default: { const never: never = this.phase; return never; }
    }
  }
}

export function carryIn(a: Animator, r: Rig, dt: number, x: number, z: number) {
  if (a.hero) return;
  if (a.cur.clip.name.startsWith('home_') || performing(a)) { a.carry = null; return; }
  if (a.carry && a.carry.owner !== a) a.carry = a.carry.copy();
  const c = (a.carry ??= new Carry());
  c.owner = a;
  c.pose(a, r, dt, x, z);
}
