import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { SEATS, type Baked } from '../anims.ts';
import { remounting } from '../animseat/mounting.ts';
import type { Animator } from '../motion.ts';
import { BONES, HEAD, HIPS, NB, Rig, SPINE, thigh, upper } from '../rig.ts';

export interface Cabin {   cabin?: unknown; kind: string; object: Object3D; position: Vector3; size: Vector3; yaw: number; seat?: Vector3 }
type Grip = 'free' | 'wheel' | 'bars';

const CROWN = 0.18, ROOF = 0.06;
const ABOVE: Record<string, number> = { police: 0.22, taxi: 0.2 };
const SPAN: Record<Grip, [number, number]> = { free: [0.86, 1.12], wheel: [0.9, 1.1], bars: [0.94, 1.06] };
const W = NB * 8;
const LEAN = 0.16, X = new Vector3(1, 0, 0), tilt = new Quaternion();
const SLACK = 0.008;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, t: number) => { const k = clamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const aboard = (c: Baked | undefined) => !!c && (c.clip.name === 'drive' || !!c.clip.door || c.clip.name.startsWith('ride'));

export function seatedSize(own: number, grip: Grip, headroom: number, risen: number) {
  const [lo, hi] = SPAN[grip];
  return clamp(own, lo, grip === 'bars' ? hi : clamp((headroom - ROOF) / risen, 1, hi));
}

const OTHER = BONES.map((b) => BONES.indexOf((b.endsWith('L') ? `${b.slice(0, -1)}R` : b.endsWith('R') ? `${b.slice(0, -1)}L` : b) as (typeof BONES)[number]));
const goal = new Vector3(), turned = new Quaternion(), grip0 = new Vector3();

function target(R: Rig, a: number, pivot: Vector3, s: number) {
  const end = a + 2, was = R.at[end];
  grip0.lerpVectors(was, R.at[end + 1], a >= thigh(0) ? 0.6 : 0.8);
  return goal.subVectors(grip0, pivot).divideScalar(s).add(pivot).sub(grip0).add(was);
}

function lean(R: Rig, by: number) {
  if (by < 0.002) return;
  R.turnTo(SPINE, tilt.setFromAxisAngle(X, -by).multiply(R.world[SPINE]));
  R.fk();
}

function hold(R: Rig, a: number, to: Vector3, k: number) {
  const end = a + 2;
  goal.lerpVectors(R.at[end], to, k);
  turned.copy(R.world[end]);
  R.reach(a, goal, 0);
  R.setWorld(end, turned);
  R.fk1(end + 1);
}
const goals = [0, 1, 2, 3].map(() => new Vector3());

const LEVEL: [number, number] = [0, 0];

export interface Rider { of: Cabin | null; sought: number;   fit?: { scale: number; wheel: Grip; size: number; low: [number, number] } }

export class Stature {
  private rig: Rig; private other: Rig;
  private all: () => readonly Cabin[];
  private risen = 0;
  private least = new WeakMap<Baked, [number, number]>();
  private pivot = new Vector3(); private local = new Vector3();
  size = 1; lift = 0;

  constructor(joints: ArrayLike<number>, all: () => readonly Cabin[]) { this.rig = new Rig(joints); this.other = new Rig(joints); this.all = all; }

  around(o: Object3D, at: Vector3): Cabin | null {
    const list = this.all();
    let best: Cabin | null = null, gap = Infinity;
    for (const v of list) {
      const dx = at.x - v.position.x, dz = at.z - v.position.z, r = (v.size?.z ?? 5) / 2 + 1.5, d = dx * dx + dz * dz;
      if (d > r * r) continue;
      for (let p = o.parent; p; p = p.parent) if (p === v.object) return v;
      if (d < gap && Math.abs(at.y - v.position.y) < 3) { gap = d; best = v; }
    }
    return best;
  }

  private smallest(c: Baked, poses: Float32Array, bars: boolean) {
    const had = this.least.get(c);
    if (had) return had;
    const R = this.other, P = new Vector3(0, SEATS[c.clip.name] ?? SEATS.drive, 0), most = bars ? 0 : LEAN;
    const limbs = bars ? [upper(0), upper(1), thigh(0), thigh(1)] : [upper(0), upper(1)];
    const fits = (s: number, by: number) => {
      for (let f = 0; f < c.frames; f += Math.max(1, c.frames >> 2)) {
        R.read(poses, c.start + f);
        const was = limbs.map((a) => R.at[a].distanceTo(R.at[a + 2])), goals = limbs.map((a) => target(R, a, P, s).clone());
        lean(R, by);
        if (!limbs.every((a, i) => goals[i].distanceTo(R.at[a]) <= Math.max((R.len(a, a + 1) + R.len(a + 1, a + 2)) * 0.97, was[i] + SLACK))) return false;
      }
      return true;
    };
    let out: [number, number] = [1, 0];
    for (let lo = SPAN[bars ? 'bars' : 'wheel'][0]; lo < 0.995; lo += 0.01) {
      const by = [0, 0.5, 1].map((k) => k * most).find((b) => fits(lo, b));
      if (by !== undefined) { out = [lo, by]; break; }
    }
    this.least.set(c, out);
    return out;
  }

  wants(a: Animator) { return aboard(a.cur) || (a.rowA !== a.rowB && aboard(a.faded)); }

  place(who: Rider, o: Object3D, at: Vector3, a: Animator, poses: Float32Array, table: Float32Array, row: number, flip: boolean) {
    const R = this.rig.read(table, row), P = this.pivot.set(0, a.pivot, 0);
    this.size = a.size; this.lift = a.pivot;
    const before = a.rowA !== a.rowB ? a.faded : a.cur, now = aboard(a.cur) ? a.cur : before;
    const k = Math.abs(a.scale - 1) > 0.002 && aboard(now) ? clamp((a.scale - a.size) / (a.scale - 1), 0, 1) : 0;
    if (k > 0) {
      const bars = now.clip.name.startsWith('ride'), anew = remounting(who, a, bars);
      if (anew || (who.sought-- <= 0 && !(bars && who.of && !a.cur.clip.name.startsWith('ride')))) {
        const was = who.of; who.of = this.around(o, at); who.sought = who.of ? 30 : 10;
        if (who.of !== was || anew) who.fit = undefined;
      }
      const v = who.of;
      const c = now, name = c.clip.name;
      if (v?.seat && (bars || !v.cabin)) {
        const seat = SEATS[bars ? name : 'drive'] ?? SEATS.drive;
        if (who.fit?.scale !== a.scale) {
          const L = v.object.worldToLocal(this.local.copy(at));
          const grip: Grip = bars ? 'bars' : Math.abs(L.x - v.seat.x) < 0.25 && Math.abs(L.z - v.seat.z) < 0.4 ? 'wheel' : 'free';
          const rear = L.z > v.seat.z + 0.5 ? 0.03 : 0;
          if (!this.risen) { const d = a.clip('drive'); this.risen = d ? this.other.read(poses, d.start).at[HEAD].y + CROWN - SEATS.drive : 0.93; }
          const sat = seatedSize(a.scale, grip, v.size.y - v.seat.y - (ABOVE[v.kind] ?? 0) - rear, this.risen);
          const low = grip !== 'free' && sat < 1 ? this.smallest((c.clip.door ? a.clip('drive') : c) ?? c, poses, bars) : LEVEL;
          who.fit = { scale: a.scale, wheel: grip, size: Math.max(sat, low[0]), low };
        }
        const { wheel: grip, size: sat, low: [low, by] } = who.fit;
        let inside = 1;
        if (c.clip.door) {
          const [dx, , dz] = c.clip.door, far = Math.hypot(dx, dz) || 1;
          const out = (R.at[HIPS].x * dx + R.at[HIPS].z * dz) / (far * far);
          inside = ease(0.85, 0.25, out);
          P.set(dx * (1 - inside), seat * inside, dz * (1 - inside));
        } else P.set(0, seat * k, 0);
        const s = (this.size = a.scale + (sat - a.scale) * inside * k);
        if (s !== 1) this.lift = P.y;
        if (Math.abs(s - 1) > 1e-4 && grip !== 'free' && inside > 0.01) {
          for (let side = 0; side < 2; side++) { goals[side].copy(target(R, upper(side), P, s)); goals[side + 2].copy(target(R, thigh(side), P, s)); }
          lean(R, by * clamp((1 - s) / (1 - low || 1), 0, 1));
          for (let side = 0; side < 2; side++) {
            hold(R, upper(side), goals[side], inside * k);
            if (bars) hold(R, thigh(side), goals[side + 2], inside * k);
          }
        }
        R.root.x += (P.x * (1 - s)) / s; R.root.z += (P.z * (1 - s)) / s;
        R.fk();
      }
    } else { who.of = null; who.sought = 0; }
    if (!flip) { if (this.size !== a.size) R.write(table, row * W); return; }
    const M = this.other;
    for (let i = 0; i < NB; i++) {
      const j = OTHER[i], q = R.world[j];
      M.world[i].set(q.x, -q.y, -q.z, q.w);
      M.at[i].set(-R.at[j].x, R.at[j].y, R.at[j].z);
    }
    M.write(table, row * W);
  }
}

export function unmirrored(m: Matrix4, out: Matrix4): Matrix4 | null {
  if (m.determinant() >= 0) return null;
  const e = out.copy(m).elements;
  e[0] = -e[0]; e[1] = -e[1]; e[2] = -e[2];
  return out;
}
