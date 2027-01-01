import type { Ctx } from '../../../core/types.ts';
import { turnIn } from '../../characters/animcarin/turn.ts';
import type { Character } from '../../characters/api.ts';
import { lead, letGo, type Shuffle } from '../../characters/nbridge1/led.ts';
import { pressed } from '../bugenter/pace.ts';

interface P2 { x: number; z: number }
type Turning = Parameters<typeof turnIn>[0];
interface Climbing extends Turning {
  readonly side: number;
  readonly steps: Steps | null;
  lead(make: (path: readonly P2[], yaw: number, quick: number) => Steps): void;
}
interface Shown { position: { x: number; z: number }; rotation: { y: number } }

const FIXED = 0.22, MEAN = 3.6, LEAST = 0.3, MOST = 0.9;
const SHUFFLE = 0.5, PER_TURN = 0.12, LONGEST_SHUFFLE = 1;
const TURN = 8.5, INTO = 0.12;
const WALK = 2.35, JOG = 2.6;
const N = 48;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const spread = (u: number) => { u = clamp(u, 0, 1); return 0.6 * u + 0.4 * u * u * (3 - 2 * u); };

export const stepsTime = (d: number) => clamp(FIXED + d / MEAN, LEAST, MOST);

function toward(a: number, b: number, via: number) {
  const d = wrap(b - a);
  if (Math.abs(d) < 2.8) return d;
  const other = d - Math.sign(d) * 2 * Math.PI;
  return Math.abs(wrap(a + other / 2 - via)) < Math.abs(wrap(a + d / 2 - via)) ? other : d;
}

export class Steps {
  readonly time: number;
  readonly shuffle: boolean;
  readonly jog: boolean;
  pace = 0;
  left = 0;
  feet: Shuffle | null = null;
  private quick: number;
  private len: number;
  private t = 0;
  private gone = new Float64Array(N + 1);
  private yaw = new Float64Array(N + 1);
  private along: (d: number) => P2;
  private last = 0; private begin = 0; private span = 1;
  private after = 0;
  private goal = 0; private onto = 0;

  constructor(path: readonly P2[], from: number, side: number, quick: number) {
    const acc = [0];
    for (let i = 1; i < path.length; i++) acc.push(acc[i - 1] + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z));
    const L = (this.len = acc[acc.length - 1]), T = (this.time = Math.max(quick, stepsTime(L)));
    this.quick = quick;
    const at = (this.along = (d: number): P2 => {
      let i = 1;
      while (i < path.length - 1 && acc[i] < d) i++;
      const k = clamp((d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1), 0, 1), a = path[i - 1], b = path[i];
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
    });
    const heading = (d: number) => {
      const m = clamp(d, 0.25, Math.max(0.25, L - 0.25)), a = at(m - 0.25), b = at(m + 0.25);
      return Math.atan2(a.x - b.x, a.z - b.z);
    };
    const inward = side < 0 ? -Math.PI / 2 : Math.PI / 2;
    from = wrap(from);
    const on = toward(from, heading(0), inward), off = toward(heading(L), 0, inward);
    this.shuffle = L < Math.min(LONGEST_SHUFFLE, SHUFFLE + PER_TURN * (Math.abs(on) + Math.abs(off)));

    let up = 0.12, down = 0.15, floor = 0.35;
    if (this.shuffle) {
      this.last = -toward(from, 0, inward);
      this.span = T + Math.min(INTO, Math.abs(this.last) / 20);
    } else {
      this.onto = Math.min(0.45 * T, Math.abs(on) / TURN);
      const into = Math.min(INTO, (0.4 * Math.abs(off)) / TURN);
      this.span = Math.max(1e-3, Math.min(0.45 * T + into, Math.abs(off) / TURN));
      this.begin = T + into - this.span;
      up = 0.08 + 0.7 * this.onto; down = 0.12 + 0.7 * Math.max(0, T - this.begin);
      floor = 0.4;
    }
    let sum = 0, top = 0;
    for (let i = 1; i <= N; i++) {
      const t = ((i - 0.5) / N) * T, v = floor + (1 - floor) * Math.min(ease(t / up), ease((T - t) / down));
      top = Math.max(top, v); this.gone[i] = sum += v;
    }
    for (let i = 1; i <= N; i++) this.gone[i] *= L / sum;
    this.jog = !this.shuffle && (top * L * N) / (sum * T) > JOG;

    const H = new Float64Array(N + 1);
    H[N] = -off;
    for (let i = N - 1; i >= 0; i--) H[i] = H[i + 1] - wrap(heading(this.gone[i + 1]) - heading(this.gone[i]));
    this.goal = H[0];
    if (!this.shuffle) this.last = H[N];
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * T, k = 1 - spread((t - this.begin) / this.span);
      this.yaw[i] = this.shuffle ? this.last * k : (H[i] - (this.onto > 0 ? on * (1 - spread(t / this.onto)) : 0)) * k;
    }
  }

  private read(A: Float64Array, t: number) {
    const x = clamp(t / this.time, 0, 1) * N, i = Math.min(N - 1, Math.floor(x));
    return A[i] + (A[i + 1] - A[i]) * (x - i);
  }

  haste(k: number) { return (k * this.time) / this.quick; }

  advance(t: number, dt: number) {
    const d = this.read(this.gone, t), y = this.read(this.yaw, t);
    this.t = t;
    if (dt > 0) this.pace = (d - this.read(this.gone, t - dt)) / dt;
    this.left = t < this.onto ? this.goal - y : t > this.begin ? -y : 0;
    if (this.feet) this.feet.u = t / this.time;
    return d;
  }
  facing(t: number) { return wrap(this.read(this.yaw, t)); }

  lay(o: P2, car: number) {
    if (!this.shuffle || this.feet) return;
    const c = Math.cos(car), n = Math.sin(car), here = this.along(this.read(this.gone, this.t));
    const x0 = o.x - (here.x * c + here.z * n), z0 = o.z - (here.z * c - here.x * n);
    this.feet = {
      u: this.t / this.time, far: this.len,
      at: (u) => {
        const p = this.along(this.read(this.gone, u * this.time));
        return { x: x0 + p.x * c + p.z * n, z: z0 + p.z * c - p.x * n, yaw: car + this.facing(u * this.time) };
      },
    };
  }

  settle(s: Climbing, o: Shown, car: number, dt: number) {
    if (s.step > 0) this.after += dt * (s.hurry ? 2.6 : 1);
    const u = (this.time + this.after - this.begin) / this.span;
    if (u >= 1) return;
    const yaw = this.last * (1 - spread(u)), out = s.outside;
    o.rotation.y = car + wrap(yaw);
    const x = s.at.x - out.x, z = s.at.z - out.z, c = Math.cos(yaw), n = Math.sin(yaw);
    const mx = x * c + z * n - x, mz = z * c - x * n - z, C = Math.cos(car), M = Math.sin(car);
    o.position.x += mx * C + mz * M; o.position.z += mz * C - mx * M;
  }
}

export function leadIn(s: Climbing, ctx: Ctx) {
  if (s.steps || !s.entering || s.round || s.phase !== 'walk' || pressed(ctx)) return;
  s.lead((path, yaw, quick) => new Steps(path, yaw, s.side || -1, quick));
}

export function faceIn(s: Climbing, ch: Character, car: number, was: number, dt: number) {
  const S = s.steps, o = ch.object;
  if (!S) { ch.steer?.(null); turnIn(s, o, car, was, dt); return; }
  if (s.phase !== 'walk') S.settle(s, o, car, dt);
  if (s.phase !== 'walk' || s.hurry) { letGo(); ch.steer?.(null); return; }
  S.lay(o.position, car);
  lead(S.feet);
  ch.steer?.(S.shuffle ? 0 : clamp(S.pace, 1.3, 2.3), S.shuffle ? 0 : S.left);
}

export function walkIn(s: Climbing & { readonly pace: number }, ch: Character) {
  const S = s.steps;
  let v = s.pace;
  if (S && !s.hurry) {
    if (S.shuffle && ch.steer) { ch.play('idle'); return; }
    ch.play(S.jog ? 'run' : 'walk', S.jog ? Math.max(0.6, S.pace) : clamp(S.pace, 0.6, WALK));
    return;
  }
  if (S) v = clamp(S.pace * 1.5, 1.2, 7.5);
  ch.play(v > 5.8 ? 'sprint' : v > 2.4 ? 'run' : 'walk', v);
}
