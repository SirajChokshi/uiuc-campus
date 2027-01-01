import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { SEATS } from '../anims.ts';
import { gripFrame } from '../held.ts';
import { CHEST, HEAD, HIPS, JAW, NB, NECK, Rig, SPINE, clav, foot, fore, hand, shin, sx, thigh, toe, upper } from '../rig.ts';
import { matrices, pose, type Skin } from './hull.ts';
import type { CabinSpace, DepthGrid, SteeringWheel } from './types.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

export function depth(g: DepthGrid, u: number, v: number) {
  if (g.smooth) {
    const inv = 1 / g.step, nu = g.nu, nv = g.nv, d = g.d;
    let x = (u - g.u0) * inv, y = (v - g.v0) * inv;
    x = x < 0 ? 0 : x > nu - 1.001 ? nu - 1.001 : x; y = y < 0 ? 0 : y > nv - 1.001 ? nv - 1.001 : y;
    const i = x | 0, j = y | 0, o = j * nu + i, a = d[o], b = d[o + 1], c = d[o + nu], e = d[o + nu + 1];
    x -= i; y -= j;
    const lo = Math.min(a, b, c, e), hi = Math.max(a, b, c, e);
    if (hi - lo < 0.15) return (a + (b - a) * x) * (1 - y) + (c + (e - c) * x) * y;
    return d[o + (x > 0.5 ? 1 : 0) + (y > 0.5 ? nu : 0)];
  }
  let i = Math.round((u - g.u0) / g.step), j = Math.round((v - g.v0) / g.step);
  i = i < 0 ? 0 : i >= g.nu ? g.nu - 1 : i; j = j < 0 ? 0 : j >= g.nv ? g.nv - 1 : j;
  return g.d[j * g.nu + i];
}

export interface Spill { up: number; down: number; left: number; right: number; front: number; back: number }
export const spill = (): Spill => ({ up: 0, down: 0, left: 0, right: 0, front: 0, back: 0 });
export const worst = (s: Spill) => Math.max(s.up, s.down, s.left, s.right, s.front, s.back);

export function overflow(c: CabinSpace, P: Float32Array, o: Spill = spill()): Spill {
  o.up = o.down = o.left = o.right = o.front = o.back = 0;
  for (let i = 0; i < P.length; i += 3) {
    const x = P[i], y = P[i + 1], z = P[i + 2];
    let d = y - depth(c.top, x, z); if (d > o.up) o.up = d;
    d = depth(c.bottom, x, z) - y; if (d > o.down) o.down = d;
    d = depth(c.left, z, y) - x; if (d > o.left) o.left = d;
    d = x - depth(c.right, z, y); if (d > o.right) o.right = d;
    d = depth(c.front, x, y) - z; if (d > o.front) o.front = d;
    d = z - depth(c.back, x, y); if (d > o.back) o.back = d;
  }
  return o;
}

export const CORE = 0, CROWN = 1, ARM = 2, LEG = 4;
const REGION = Array.from({ length: NB }, (_, b) => (b === HEAD || b === JAW ? CROWN : b < 6 || b === clav(0) || b === clav(1) ? CORE : b < 16 ? ARM + (b >= 11 ? 1 : 0) : LEG + (b >= 20 ? 1 : 0)));
export const regionOf = (bone: number) => REGION[bone] ?? CORE;

export interface Figure {
  key: string;
  parts: Skin[];
  eye: Vector3;
  packed?: boolean;
}

export const PACKED = 0.26;

export function figure(key: string, s: Skin, eye: Vector3, fixed = false): Figure {
  const groups: number[][] = [[], [], [], [], [], []];
  for (let i = 0; i < s.n; i++) groups[regionOf(s.bone[i * 4])].push(i);
  const parts = groups.map((ids) => {
    const q: Skin = { n: ids.length, pos: new Float32Array(ids.length * 3), bone: new Uint8Array(ids.length * 4), w: new Float32Array(ids.length * 4) };
    ids.forEach((i, k) => { q.pos.set(s.pos.subarray(i * 3, i * 3 + 3), k * 3); q.bone.set(s.bone.subarray(i * 4, i * 4 + 4), k * 4); q.w.set(s.w.subarray(i * 4, i * 4 + 4), k * 4); });
    return q;
  });
  let packed = false;
  if (fixed) for (let i = 2; i < parts[CORE].pos.length && !packed; i += 3) packed = parts[CORE].pos[i] > PACKED;
  return { key, parts, eye, packed };
}

interface Hand {
  along: number;
  inward: number;
  cup: number;
  over?: number;
}
interface Manner { recline: number; curve: number; tilt: number; gaze: number; nod: number; hands: [Hand, Hand]; knees: [number, number]; feet: [number, number] }

export const MANNERS: Manner[] = [
  { recline: 0.3, curve: 0.1, tilt: 0, gaze: 0.08, nod: 0, hands: [{ along: 0.5, inward: 0.02, cup: 0.1 }, { along: 0.42, inward: 0.03, cup: 0.2 }], knees: [0.15, 0.13], feet: [0, 0.05] },
  { recline: 0.26, curve: 0.12, tilt: -0.02, gaze: -0.1, nod: 0.03, hands: [{ along: 0.4, inward: 0.1, cup: 0.55, over: 0.02 }, { along: 0.38, inward: 0.1, cup: 0.45 }], knees: [0.1, 0.1], feet: [0.04, 0.02] },
  { recline: 0.36, curve: 0.14, tilt: 0.04, gaze: 0.22, nod: -0.02, hands: [{ along: 0.56, inward: 0.01, cup: 0.15 }, { along: 0.34, inward: 0.06, cup: 0.5 }], knees: [0.15, 0.12], feet: [0, 0.1] },
  { recline: 0.22, curve: 0.1, tilt: -0.03, gaze: 0.16, nod: 0.06, hands: [{ along: 0.36, inward: 0.02, cup: 0.3, over: 0.03 }, { along: 0.4, inward: 0.15, cup: 0.35 }], knees: [0.11, 0.09], feet: [0.08, 0.06] },
];
const DRIVING: Manner = { recline: 0.3, curve: 0.1, tilt: 0, gaze: 0, nod: 0, hands: MANNERS[0].hands, knees: [0.14, 0.14], feet: [0.02, 0] };

export const mannerFor = (index: number, turn: number) => (index + turn) % MANNERS.length;

export interface Seated {
  row: Float32Array;
  k: number;
  local: Float32Array;
  root: Vector3;
  glance: number;
  wheel?: { at: Vector3; axis: Vector3; range: number };
  spill: number;
  tight?: boolean;
  eye: Vector3;
}

export const stature = (scale: number) => clamp(scale, 0.8, 1.25);
export const SHRINK = 0.04;

interface Ease { k: number; x: number; y: number; z: number; recline: number; curve: number; slump: number }

const SEAT = SEATS.drive;
const eq = new Quaternion(), eu = new Euler(), FWD = V(0, 0, -1), Y_AXIS = V(0, 1, 0);
const LIFTS = [0.3, 0.5, 0.1, 0.7, -0.15, 0.9, -0.4];
const SLACK = 0.002, SLACK_END = 0.004;
const PACK_GIVE = 0.01, PACK_SLIDE = 0.18;
const RIM = 0.025;
const UNDER = [[0, 0.1], [0.2, 0.15], [0.4, 0], [0, 0.2], [0.5, 0.1], [0.8, 0], [0.8, 0.1], [0.4, 0.25], [0, 0.3], [0.1, 0.4], [0.4, 0.4], [0.8, 0.4], [0, 0.5], [0.4, 0.5], [1, 0.5], [0, 0.58], [0.1, 0.65], [0.4, 0.65], [0.8, 0.65], [0, 0.72], [0, 0.8], [0.5, 0.8], [1, 0.8]];
const MOST = [[0, 0], [-0.06, -0.1], [-0.06, 0.1], [0.06, 0], [-0.12, -0.15]];
const TRUNK = [CORE, CROWN], ALL = [CORE, CROWN, 2, 3, 4, 5];

const LINED = new WeakMap<CabinSpace, CabinSpace>();
function linedOf(c: CabinSpace) {
  if (!c.lining) return c;
  let l = LINED.get(c);
  if (!l) LINED.set(c, (l = { ...c, top: c.lining, lining: undefined }));
  return l;
}

export class Fitter {
  readonly r: Rig;
  private row = new Float32Array(NB * 8);
  private M = new Float32Array(NB * 12);
  private buf = ALL.map(() => new Float32Array(0));
  private one = spill();
  readonly fist: Vector3[];
  private armLen: number; private legLen: number;

  private c!: CabinSpace; private f!: Figure; private m!: Manner;
  private out = 1;
  private gaze = 0;

  constructor(joints: ArrayLike<number>) {
    const r = (this.r = new Rig(joints));
    this.fist = [0, 1].map((s) => new Vector3().setFromMatrixPosition(gripFrame(r, s)));
    this.armLen = r.len(upper(0), fore(0)) + r.len(fore(0), hand(0));
    this.legLen = r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0));
  }

  private skin() { this.r.write(this.row, 0); matrices(this.row, 0, this.M); }
  private points(i: number, k: number) {
    const s = this.f.parts[i];
    if (this.buf[i].length !== s.n * 3) this.buf[i] = new Float32Array(s.n * 3);
    return pose(s, this.M, this.buf[i], k, 0, -SEAT * k, 0);
  }
  private spills(parts: number[], k: number) {
    this.skin();
    const o = spill(), q = this.one;
    for (const i of parts) {
      overflow(this.c, this.points(i, k), q);
      o.up = Math.max(o.up, q.up); o.down = Math.max(o.down, q.down); o.left = Math.max(o.left, q.left);
      o.right = Math.max(o.right, q.right); o.front = Math.max(o.front, q.front); o.back = Math.max(o.back, q.back);
    }
    return o;
  }
  private eye(k: number) { const e = this.f.eye, p = this.r.carry(HEAD, e.x, e.y, e.z); p.y -= SEAT; return p.multiplyScalar(k); }

  private trunk(e: Ease) {
    const r = this.r.reset(), m = this.m, tilt = m.tilt * this.out, lean = e.recline + e.slump * 0.5, curve = e.curve + e.slump;
    r.bend(HIPS, -lean);
    r.bend(SPINE, curve * 0.5, 0, tilt * 0.5).bend(CHEST, curve * 0.5, 0, tilt * 0.5);
    const down = lean - curve - 0.07 + m.nod + e.slump * 0.3;
    r.bend(NECK, down * 0.5 + e.slump * 1.2, this.gaze * 0.4, -tilt * 0.3).bend(HEAD, down * 0.5 - e.slump * 1.0, this.gaze * 0.6, -tilt * 0.3);
    for (const s of [0, 1]) r.shrug(s, -0.02 - e.slump * 0.4, 0.06 + e.slump * 0.4);
    r.fk();
    const a = r.at[thigh(0)], b = r.at[thigh(1)];
    r.root.x += e.x / e.k - (a.x + b.x) / 2; r.root.y += SEAT + e.y / e.k - (a.y + b.y) / 2; r.root.z += e.z / e.k - (a.z + b.z) / 2;
    r.fk();
  }

  private ease(base: Ease, t: number, lean: number, drop: number): Ease {
    const a = Math.min(1, t * 1.25), b = this.hard ? t : t * 0.75;
    return { ...base, y: base.y - drop * a, z: base.z - 0.08 * Math.max(lean, 0) * b - 0.04 * b,
      recline: base.recline + (lean > 0 ? 0.34 : 0.35) * lean * b, curve: base.curve * (1 - 0.4 * b), slump: (this.c.driver ? 0.2 : 0.24) * b };
  }

  private sunkPack(k: number) {
    const g = this.c.backrest;
    if (!g || !this.f.packed) return 0;
    let most = 0;
    for (const i of TRUNK) {
      const P = this.points(i, k);
      for (let j = 0; j < P.length; j += 3) {
        const x = P[j], y = P[j + 1];
        if (Math.abs(x) > 0.25 || y < 0.15 || y > 0.85) continue;
        most = Math.max(most, P[j + 2] - depth(g, x, y) - PACK_GIVE);
      }
    }
    return most;
  }

  private clearPack(e: Ease, base: Ease) {
    if (!this.c.backrest || !this.f.packed) return;
    for (let n = 0; n < 6; n++) {
      this.trunk(e); this.skin();
      const d = this.sunkPack(e.k);
      if (d <= SLACK) break;
      const lean = Math.min(Math.max(0, e.recline - 0.1), d * 1.2);
      e.recline -= lean;
      e.z = Math.max(base.z - PACK_SLIDE, e.z - (lean > 0 ? d * 0.5 : d) - SLACK);
    }
  }

  private settle(e: Ease, base: Ease) {
    let o = spill();
    for (let n = 0; n < 4; n++) {
      this.trunk(e); o = this.spills(TRUNK, e.k);
      let moved = false;
      if (o.left > 0 !== o.right > 0) { const x = clamp(e.x + (o.left - o.right) * 1.1 + Math.sign(o.left - o.right) * 0.005, base.x - 0.14, base.x + 0.14); moved ||= Math.abs(x - e.x) > 1e-3; e.x = x; }
      if (o.front > 0 !== o.back > 0) { const z = clamp(e.z + (o.front - o.back) * 1.1, base.z - this.slide, base.z + 0.2); moved ||= Math.abs(z - e.z) > 1e-3; e.z = z; }
      if (o.down > 0 && o.up === 0) { e.y += o.down + 0.005; moved = true; }
      if (!moved) break;
    }
    this.trunk(e);
    return this.spills(TRUNK, e.k);
  }

  private lifts = [0.3, 0.3];
  private gripAt(w: SteeringWheel, s: number, lift: number) {
    const axis = V(...w.axis).normalize(), right = V(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), up = V().crossVectors(axis, right);
    const radial = right.multiplyScalar(sx(s) * Math.cos(lift)).addScaledVector(up, Math.sin(lift)).normalize();
    return { at: V(...w.at).addScaledVector(radial, w.r), radial, axis, up };
  }
  private toRig(p: Vector3, k: number) { return V(p.x / k, p.y / k + SEAT, p.z / k); }

  private short(e: Ease) {
    const w = this.c.wheel;
    if (!w) return 0;
    let most = -1;
    for (const s of [0, 1]) most = Math.max(most, this.strain(w, s, this.lifts[s], e.k));
    return most;
  }
  private strain(w: SteeringWheel, s: number, lift: number, k: number) {
    return this.toRig(this.gripAt(w, s, lift).at, k).distanceTo(this.r.at[upper(s)]) - (this.armLen * 0.9 + 0.03);
  }

  private arrange(e: Ease, base: Ease) {
    this.clearPack(e, base);
    let o = this.settle(e, base);
    for (let n = 0; this.c.wheel && n < 7; n++) {
      const gap = this.short(e);
      if (gap <= 0) break;
      if (e.recline > (this.c.heavy && this.c.wheel.at[1] < 0.24 ? -0.1 : 0.05)) e.recline -= Math.min(gap * 1.5, 0.1); else if (e.z > base.z - 0.22) e.z -= Math.min(gap * e.k, 0.06); else break;
      o = this.settle(e, base);
    }
    return o;
  }

  private sinkRoom(base: Ease, eyeLine: number, hard: boolean) {
    const c = this.c;
    let under = -Infinity;
    for (const z of [-0.05, 0.05, 0.15]) for (const x of [-0.1, 0, 0.1]) under = Math.max(under, depth(c.bottom, base.x + x, base.z + z));
    const room = Math.max(0, base.y - (under + 0.11 * base.k));
    const sill = Math.min(c.belt, depth(c.top, 0, 0.1) - 0.45), see = eyeLine - sill - (hard ? 0.04 : c.driver ? 0.1 : 0.07);
    return clamp(Math.min(room, see), Math.min(room, 0.06), hard ? 0.3 : 0.14);
  }

  private placeTrunk(base: Ease): { e: Ease; left: number } {
    const c = this.c, start = { ...base };
    const first = this.arrange(start, base);
    if (worst(first) <= SLACK) return { e: start, left: 0 };
    this.trunk(base);
    const drop = this.sinkRoom(base, this.eye(base.k).y, this.hard);
    let best = start, least = worst(first);
    const leans = c.driver ? [0.6, 0.2] : [1, 0.3];
    if (first.back > 0 || first.up > 0) leans.push(-0.6);
    const test = (t: number, lean: number) => {
      const e = this.ease(base, t, lean, drop), w = worst(this.arrange(e, base));
      if (w < least) { least = w; best = e; }
      return { e, ok: w <= SLACK };
    };
    let pick: { t: number; lean: number } | null = null;
    for (const lean of leans) {
      let hi = test(1, lean).ok ? 1 : test(0.5, lean).ok ? 0.5 : 0;
      if (!hi) continue;
      let lo = 0;
      for (let n = 0; n < 4; n++) { const mid = (lo + hi) / 2; if (test(mid, lean).ok) hi = mid; else lo = mid; }
      if (!pick || hi < pick.t - 0.25) pick = { t: hi, lean };
      if (hi < 0.6) break;
    }
    return pick ? { e: test(pick.t, pick.lean).e, left: 0 } : { e: best, left: least };
  }

   
  private rest = 0; private sunk = 0;
  private leg(e: Ease, s: number, tuck: number, narrow: number, under = 0, aside = 0) {
    const { r, c, m } = this, k = e.k, i = sx(s) * this.out > 0 ? 0 : 1;
    const ankle = r.rest[foot(s)].y, len = this.legLen * k;
    const wide = (m.knees[i] + 0.06 * aside) * k * (1 - 0.5 * narrow), x = e.x + sx(s) * wide;
    const sunk = this.sunk;
    let floor = c.floor - sunk;
    const stretch = clamp((0.5 - (e.y - floor)) / 0.28 + 0.8 * under, 0, 1), pitch = mix(0.05, 0.55, stretch) * (1 - Math.min(1, tuck) * 0.5);
    const rise = (ankle + 0.015 + 0.08 * Math.sin(pitch)) * k;
    let z = e.z - len * mix(0.55, 0.9, stretch) + m.feet[i] * 0.8 * k;
    const usual = c.index && c.knee > -0.7 && c.reach > -0.75 ? Math.min(c.reach, -0.56) : c.reach, ahead = Math.min(usual, Math.max(-0.76, usual - 0.05 * stretch - 0.2 * under - sunk * 1.2));
    z = Math.max(z, Math.min(ahead + m.feet[i] * 0.5, e.z - 0.3 - sunk)) + tuck * 0.2;
    let y = floor + rise;
    for (let n = 0; n < 2; n++) {
      const wall = Math.max(depth(c.front, x, y), depth(c.front, x, y + 0.06));
      z = Math.max(z, wall + (0.2 + 0.01 * under) * k);
      if (sunk > 0) floor = Math.min(c.floor, Math.max(c.floor - sunk, depth(c.bottom, x, z)));
      y = Math.max(floor, depth(c.bottom, x, z), depth(c.bottom, x, z - 0.14), depth(c.bottom, x, z + 0.08)) + rise + tuck * 0.05;
    }
    z = Math.min(z, e.z - 0.22);
    r.ik(thigh(s), shin(s), foot(s), this.toRig(V(x, y, z), k), V(sx(s) * (0.05 + (m.knees[i] - 0.09) * 3 + sunk * 2 + 1.6 * aside) * (1 - narrow), 1 - 0.5 * aside, -0.7), FWD);
    r.setWorld(foot(s), eq.setFromEuler(eu.set(pitch, -sx(s) * 0.08, 0, 'YXZ')));
    r.rot(toe(s), 0); r.fk1(toe(s));
  }

  private girth(s: number) {
    const r = this.r, P = this.f.parts[LEG + s], hip = r.rest[thigh(s)], knee = r.rest[shin(s)], ankle = r.rest[foot(s)];
    let up = 0.05, side = 0.05, low = 0.04;
    for (let i = 0; i < P.n; i++) {
      const x = P.pos[i * 3], y = P.pos[i * 3 + 1], z = P.pos[i * 3 + 2];
      if (y > knee.y && y < hip.y - 0.1) {
        const u = (hip.y - y) / (hip.y - knee.y);
        up = Math.max(up, mix(hip.z, knee.z, u) - z);
        side = Math.max(side, Math.abs(x - mix(hip.x, knee.x, u)));
      } else if (y > ankle.y + 0.12 && y <= knee.y) low = Math.max(low, mix(knee.z, ankle.z, (knee.y - y) / (knee.y - ankle.y)) - z);
    }
    return [Math.min(up, 0.12), Math.min(side, 0.11), Math.min(low, 0.09)];
  }

  private rimCut(s: number, k: number, g: number[]) {
    const w = this.c.wheel!, r = this.r, hip = r.at[thigh(s)], knee = r.at[shin(s)], ankle = r.at[foot(s)];
    const axis = V(...w.axis).normalize(), right = V(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), up = V().crossVectors(axis, right);
    const p = V(), q = V(), seg = V();
    let most = 0;
    for (let n = 0; n <= 10; n++) {
      const t = (n / 10) * 1.57, c = Math.cos(t) * sx(s), d = -Math.sin(t);
      p.set(...w.at).addScaledVector(right, c * w.r).addScaledVector(up, d * w.r);
      for (let j = 0; j < 2; j++) {
        const a = j ? knee : hip, b = j ? ankle : knee;
        seg.subVectors(b, a);
        q.set(p.x / k, p.y / k + SEAT, p.z / k).sub(a);
        const u = clamp(q.dot(seg) / seg.lengthSq(), 0, 1);
        q.addScaledVector(seg, -u);
        const across = j ? g[2] : g[1], over = j ? g[2] : g[0];
        const h = Math.hypot(q.x / across, Math.hypot(q.y, q.z) / over);
        most = Math.max(most, (1 - h) * over * k + RIM);
      }
    }
    return most;
  }

  private hold(s: number, at: Vector3, elbow: Vector3, palm: Vector3, point: Vector3, g: number) {
    const r = this.r, wrist = at.clone(), now = V(), f = this.fist[s];
    for (let n = 0; n < 3; n++) {
      r.grip(s, g);
      r.arm(s, wrist, elbow, palm, point);
      r.carry(hand(s), f.x, f.y, f.z, now);
      wrist.add(at).sub(now);
    }
    r.arm(s, wrist, elbow, palm, point);
  }

  private chooseGrip(e: Ease, s: number) {
    const w = this.c.wheel!;
    let best = 0.3, score = Infinity;
    for (const l of LIFTS) {
      const g = this.gripAt(w, s, l).at, edge = Math.min(g.x - depth(this.c.left, g.z, g.y), depth(this.c.right, g.z, g.y) - g.x, g.z - depth(this.c.front, g.x, g.y));
      const q = Math.max(0, this.strain(w, s, l, e.k)) * 4 + Math.max(0, 0.06 - edge) * 3 + Math.abs(l - 0.3) * 0.02;
      if (q < score) { score = q; best = l; }
    }
    this.lifts[s] = best;
  }

  private arm(e: Ease, s: number, narrow: number) {
    const { r, c, m } = this, k = e.k, out = sx(s);
    if (c.wheel) {
      const g = this.gripAt(c.wheel, s, this.lifts[s]);
      const palm = g.radial.clone().negate().addScaledVector(g.axis, -0.25).normalize();
      const point = g.axis.clone().negate().addScaledVector(g.up, 0.45).addScaledVector(g.radial, -0.15).normalize();
      this.hold(s, this.toRig(g.at, k), V(out * 0.6 * (1 - 0.8 * narrow), -1, 0.2), palm, point, 0.9);
      return;
    }
    const h = m.hands[out * this.out > 0 ? 0 : 1], lap = c.driver ? MANNERS[0].hands[0] : h;
    const hip = r.at[thigh(s)], knee = r.at[shin(s)], along = V().subVectors(knee, hip).normalize();
    const over = V(0, 1, 0).addScaledVector(along, -along.y).normalize();
    const at = hip.clone().lerp(knee, lap.along);
    at.x -= out * lap.inward;
    at.addScaledVector(over, this.lap + 0.005 + (lap.over ?? 0));
    const palm = over.clone().negate().add(V(-out * lap.cup * 1.4, 0, 0)).normalize();
    const point = along.clone().add(V(-out * (0.25 + lap.inward * 6), -0.12, 0)).normalize();
    this.hold(s, at, V(out * (0.55 - 0.6 * narrow), -0.5, 0.8), palm, point, 0.22 + lap.cup * 0.4);
  }
  private lap = 0.085;

  private measureLap() {
    const r = this.r, hip = r.at[thigh(1)], knee = r.at[shin(1)], len = hip.distanceTo(knee), dir = V().subVectors(knee, hip).normalize();
    this.skin();
    const P = this.points(LEG + 1, 1), q = V();
    let top = 0.07;
    for (let i = 0; i < P.length; i += 3) {
      q.set(P[i], P[i + 1] + SEAT, P[i + 2]).sub(hip);
      const u = q.dot(dir) / len;
      if (u > 0.25 && u < 0.7 && Math.abs(q.x) < 0.06) top = Math.max(top, q.y);
    }
    this.lap = Math.min(top, 0.11);
  }

  private whole(e: Ease) {
    this.trunk(e);
    this.sunk = Math.max(0, this.rest - e.y);
    for (const s of [0, 1]) {
      let tuck = 0, narrow = 0;
      for (let n = 0; n < 6; n++) {
        this.leg(e, s, tuck, narrow);
        const o = this.spills([LEG + s], e.k);
        if (worst(o) <= 0) break;
        if (o.left + o.right > 0) narrow = Math.min(1.4, narrow + 0.5);
        if (o.front + o.down + o.up + o.back > 0) tuck += 0.3;
      }
      if (this.c.wheel && this.c.heavy) this.underWheel(e, s, tuck, narrow);
    }
    if (!this.c.wheel) this.measureLap();
    for (const s of [0, 1]) {
      let narrow = 0;
      if (this.c.wheel) this.chooseGrip(e, s);
      for (let n = 0; n < 4; n++) {
        this.arm(e, s, narrow);
        if (worst(this.spills([ARM + s], e.k)) <= 0) break;
        narrow += 0.45;
      }
    }
    return this.spills(ALL, e.k);
  }

  private legIn(s: number, k: number, g: number[]) {
    const L = this.c.legroom, o = [0, 0];
    if (!L) return o;
    this.skin();
    const P = this.points(LEG + s, k);
    for (let j = 0; j < P.length; j += 3) {
      const x = P[j], y = P[j + 1], z = P[j + 2];
      if (z > -0.15 || y > 0.35) continue;
      o[0] = Math.max(o[0], depth(L.left, z, y) - x, x - depth(L.right, z, y));
      o[1] = Math.max(o[1], depth(L.front, x, y) - z);
    }
    const a = this.r.at[shin(s)], b = this.r.at[foot(s)], w = g[2] * k;
    for (let n = 0; n <= 3; n++) {
      const u = n / 4, x = mix(a.x, b.x, u) * k, y = (mix(a.y, b.y, u) - SEAT) * k, z = mix(a.z, b.z, u) * k;
      o[0] = Math.max(o[0], depth(this.c.left, z, y) - x + w + 0.01, x + w + 0.01 - depth(this.c.right, z, y));
      if (z > -0.15 || y > 0.35) continue;
      o[0] = Math.max(o[0], depth(L.left, z, y) - x + w, x + w - depth(L.right, z, y));
      o[1] = Math.max(o[1], depth(L.front, x, y) - z + w);
    }
    return o;
  }

  private underWheel(e: Ease, s: number, tuck: number, narrow: number) {
    const g = this.girth(s), was = Math.max(worst(this.spills([LEG + s], e.k)), SLACK);
    if (this.f.packed) for (let n = 0; n < 3 && tuck < 0.8; n++) {
      const deep = this.legIn(s, e.k, g)[1] - 0.08, cut = this.rimCut(s, e.k, g);
      if (deep <= 0) break;
      const next = Math.min(0.8, tuck + deep * 5);
      this.leg(e, s, next, narrow);
      if (worst(this.spills([LEG + s], e.k)) > was || this.legIn(s, e.k, g)[1] >= deep + 0.08 || this.rimCut(s, e.k, g) > cut + 0.02) break;
      tuck = next;
    }
    this.leg(e, s, tuck, narrow);
    const [side, front] = this.legIn(s, e.k, g).map((d) => Math.max(d, 0.015));
    let least = this.rimCut(s, e.k, g), best = [tuck, 0, 0];
    if (least <= 0) return;
    for (const [under, aside] of UNDER) {
      let t = tuck * (1 - under);
      this.leg(e, s, t, narrow, under, aside);
      for (let n = 0; n < 4; n++) {
        const deep = Math.max(this.spills([LEG + s], e.k).front - was, this.legIn(s, e.k, g)[1] - front);
        if (deep <= 0) break;
        t += Math.min(0.4, deep * 5 + 0.05);
        this.leg(e, s, t, narrow, under, aside);
      }
      const cut = this.rimCut(s, e.k, g), into = this.legIn(s, e.k, g);
      if (cut < least - 0.003 && worst(this.spills([LEG + s], e.k)) <= was && into[0] <= side && into[1] <= front) { least = cut; best = [t, under, aside]; }
      if (least <= 0) break;
    }
    this.leg(e, s, best[0], narrow, best[1], best[2]);
  }

  private hard = false;
  private get slide() { return this.c.driver ? 0.3 : 0.12; }
  private attempt(base: Ease) {
    const c = this.c, { e: got, left } = this.placeTrunk(base);
    let e = got;
    if (!this.hard) return { e, o: left > 0 ? { ...spill(), up: Math.max(left, 0.01) } : this.whole(e) };
    let o = this.whole(e);
    const wide = c.driver ? 0.08 : 0.16;
    let best = { e, o };
    for (let n = 0; n < 3 && worst(best.o) > SLACK_END; n++) {
      const dn = (o.down - o.up) * 0.5;
      e = { ...e, x: clamp(e.x + (o.left - o.right) * 0.8, base.x - wide, base.x + wide), z: clamp(e.z + (o.front - o.back) * 0.8, base.z - this.slide, base.z + (c.driver ? 0.08 : 0.2)), y: e.y + clamp(dn, -0.05, 0.05) };
      o = this.whole(e);
      if (worst(o) < worst(best.o)) best = { e, o };
    }
    const from = best.e;
    for (const [dz, bend] of MOST) {
      if (worst(best.o) <= SLACK_END) break;
      e = { ...from, z: from.z + dz, recline: from.recline + bend, slump: Math.max(from.slump, 0.3) };
      this.arrange(e, base);
      o = this.whole(e);
      if (worst(o) < worst(best.o)) best = { e, o };
    }
    if (best.o !== o) best = { e: best.e, o: this.whole(best.e) };
    return best;
  }

  fit(c: CabinSpace, f: Figure, scale: number, manner: number): Seated {
    this.c = c; this.f = f; this.m = c.driver ? DRIVING : MANNERS[manner % MANNERS.length];
    this.out = c.side || (manner % 2 ? 1 : -1);
    this.gaze = -this.m.gaze * this.out;
    const k = stature(scale);
    const recline = this.m.recline * (c.floor < -0.4 ? 0.7 : 1);
    const base: Ease = { k, x: 0, y: 0.09 * k, z: 0.03, recline, curve: this.m.curve, slump: 0 };
    if (c.cushion !== undefined && c.cushion < -0.02) base.y += Math.max(c.cushion, -0.1);
    this.rest = base.y;
    if (c.heavy && c.wheel && c.wheel.at[1] < 0.24) base.y -= Math.min(0.05, (0.24 - c.wheel.at[1]) * 0.8);
    if (c.eye) {
      this.trunk(base);
      const dy = this.eye(k).y - base.y, want = Math.atan2(c.eye[2] - base.z + 0.06, Math.max(dy, 0.4));
      base.recline = clamp(mix(recline, want + 0.12, 0.5), recline - 0.1, recline + 0.08);
    }
    if (c.rest !== undefined) base.z = clamp(c.rest - 0.24, -0.04, 0.06);
    this.lifts[0] = this.lifts[1] = 0.3;
    this.hard = false;
    let { e, o } = this.attempt(base);
    if (worst(o) > SLACK_END) {
      this.hard = true;
      let held = { c, e, o, w: Infinity };
      const roomy = c.spare ?? c, lined = linedOf(roomy), tries: [CabinSpace, number][] = [];
      for (const room of lined === roomy ? [roomy] : [lined, roomy]) tries.push([room, 1], [room, 1 - SHRINK]);
      for (const [room, keep] of tries) {
        this.c = room;
        const r = this.attempt({ ...base, k: k * keep });
        if (room !== roomy && worst(r.o) > SLACK_END) continue;
        if (worst(r.o) < held.w || worst(r.o) <= SLACK_END) held = { c: room, ...r, w: worst(r.o) };
        if (held.w <= SLACK_END) break;
      }
      this.c = held.c; ({ e, o } = held);
      o = this.whole(e);
    }
    const eye = this.eye(e.k), r = this.r, row = new Float32Array(NB * 8), root = r.root.clone(), local = new Float32Array(NB * 4);
    r.write(row, 0);
    r.local.forEach((q, i) => q.toArray(local, i * 4));
    const fit: Seated = { row, k: e.k, local, root, glance: 0, spill: worst(o), eye, tight: this.hard };
    for (const g of [0.4, 0.25, 0.12]) {
      let ok = true;
      for (const sg of [-1, 1]) { restore(r, fit); turnHead(r, g * sg); if (worst(this.spills([CROWN], e.k)) > 0) ok = false; }
      if (ok) { fit.glance = g; break; }
    }
    if (c.wheel) {
      fit.wheel = { at: this.toRig(V(...c.wheel.at), e.k), axis: V(...c.wheel.axis).normalize(), range: 0 };
      for (const g of [0.3, 0.15]) {
        let ok = true;
        for (const sg of [-1, 1]) { restore(r, fit); if (!steerHands(r, fit, g * sg) || worst(this.spills([ARM, ARM + 1], e.k)) > 0) ok = false; }
        if (ok) { fit.wheel.range = g; break; }
      }
    }
    return fit;
  }
}

export function restore(r: Rig, f: Seated) {
  for (let i = 0; i < NB; i++) r.local[i].fromArray(f.local, i * 4);
  r.root.copy(f.root);
  return r.fk();
}

const hq = new Quaternion(), wq = new Quaternion(), wv = V();
export function turnHead(r: Rig, yaw: number) {
  for (const [b, share] of GLANCE) {
    r.fk1(b);
    r.setWorld(b, wq.copy(r.world[b]).premultiply(hq.setFromAxisAngle(Y_AXIS, yaw * share)));
  }
  r.fk1(JAW);
}
const GLANCE = [[NECK, 0.4], [HEAD, 0.6]] as const;

export function steerHands(r: Rig, f: Seated, a: number) {
  const w = f.wheel!;
  hq.setFromAxisAngle(w.axis, a);
  let ok = true;
  for (let s = 0; s < 2; s++) {
    const h = hand(s), at = wv.copy(r.at[h]).sub(w.at).applyQuaternion(hq).add(w.at);
    wq.copy(r.world[h]).premultiply(hq);
    r.reach(upper(s), at, 0); r.turnTo(h, wq);
    if (r.at[h].distanceTo(at) > 0.01) ok = false;
  }
  return ok;
}

const OTHER = Array.from({ length: NB }, (_, b) => (b < 6 ? b : b < 11 ? b + 5 : b < 16 ? b - 5 : b < 20 ? b + 4 : b - 4));
export function reflect(from: Rig, to: Rig) {
  for (let i = 0; i < NB; i++) { const q = from.local[OTHER[i]]; to.local[i].set(q.x, -q.y, -q.z, q.w); }
  to.root.set(-from.root.x - from.rest[0].x - to.rest[0].x, from.root.y, from.root.z);
  return to.fk();
}
