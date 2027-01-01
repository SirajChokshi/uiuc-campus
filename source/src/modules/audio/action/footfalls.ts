import { smoothstep } from '../dsp.ts';
import type { Surface } from '../library.ts';
import type { Cue } from './model.ts';

interface Contacts { start: number[]; len: number[] }
interface ClipInfo { name?: string; dur?: number; loop?: boolean; stride?: number; course?: { plants?: [number, number][][] } }
interface BakedPose { clip?: ClipInfo; start?: number; frames?: number; feet?: Contacts }
interface Motion { phase?: number; time?: number; reverse?: boolean; cur?: BakedPose; gaits?: { a: BakedPose; b: BakedPose; k: number } | null }
interface Shoe { hold?: string; u?: number }
interface Close {
  footing?: { L?: { step?: number }[] }; feet?: { t?: number }[];
  shift?: { busy?: boolean; kind?: string | null; f?: Shoe[] } | null;
}
interface Inner { m?: { anim?: Motion }; R?: { poses?: ArrayLike<number>; joints?: ArrayLike<number> }; live?: Close | null }

const inner = (c: unknown) => (c ?? {}) as Inner;
const BONES = 24;
const footBone = (s: number) => 18 + 4 * s;

export const frac = (x: number) => x - Math.floor(x);

export function pathOf(c: unknown, bone: number): Float32Array | null {
  const { m, R } = inner(c), b = m?.anim?.cur, d = R?.poses, j = R?.joints, n = b?.frames ?? 0;
  if (!b || !d || !j || j.length !== BONES * 3 || n < 4 || ((b.start ?? 0) + n) * BONES * 8 > d.length) return null;
  const out = new Float32Array(n * 3), x = j[bone * 3], y = j[bone * 3 + 1], z = j[bone * 3 + 2];
  for (let f = 0; f < n; f++) {
    const o = ((b.start ?? 0) + f) * BONES * 8 + bone * 8, qx = d[o], qy = d[o + 1], qz = d[o + 2], qw = d[o + 3];
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    out[f * 3] = x + qw * tx + qy * tz - qz * ty + d[o + 4];
    out[f * 3 + 1] = y + qw * ty + qz * tx - qx * tz + d[o + 5];
    out[f * 3 + 2] = z + qw * tz + qx * ty - qy * tx + d[o + 6];
  }
  return out;
}

export function extreme(p: Float32Array, axis: number, sign: number) {
  const n = p.length / 3; let best = 0;
  for (let f = 1; f < n; f++) if ((p[f * 3 + axis] - p[best * 3 + axis]) * sign > 0) best = f;
  return best / n;
}

const readable = (c: Contacts | undefined): c is Contacts => !!c && Number.isFinite(c.start?.[0] + c.start?.[1] + c.len?.[0] + c.len?.[1]);

function landingsIn(c: unknown): [number, number] | null {
  const a = pathOf(c, footBone(0)), b = a && pathOf(c, footBone(1));
  if (!a || !b) return null;
  let lo = Infinity, hi = -Infinity;
  for (let i = 2; i < a.length; i += 3) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); }
  return hi - lo > 0.15 ? [extreme(a, 2, -1), extreme(b, 2, -1)] : null;
}

export type Fall = 'step' | 'brace' | 'settle';
const stands = (list: [number, number][], u: number) => Array.isArray(list) && list.some(([a, b]) => u >= a - 1e-3 && u <= b + 1e-3);

export class Footfalls {
  leading = false;
  kind: Fall = 'step';
  private clock = 0; private last = -9; private lastFoot = -1;
  private owner: object | null = null; private source: unknown = null;
  private phase = 0; private at = [0, 0.5];
  private owed = 0;
  private found = new WeakMap<object, [number, number] | null>();
  private up = [false, false]; private down = [false, false]; private pinned = [false, false];

  reset() {
    this.leading = false; this.source = null; this.owed = 0;
    for (let s = 0; s < 2; s++) this.up[s] = this.pinned[s] = false;
  }
  mark() { this.last = this.clock; this.lastFoot = -1; }

  covers(speed: number, now: number) {
    const plant = speed > now + 1.2 && this.clock - this.last > 0.15;
    if (this.leading && !plant && ++this.owed <= 2) return true;
    if (!plant) this.leading = false;
    this.mark();
    return false;
  }

  step(dt: number, body: unknown, speed: number, grounded: boolean): number {
    this.clock += dt;
    const { m, live } = inner(body), a = m?.anim, cur = a?.cur, clip = cur?.clip;
    if (!a || !cur || !clip || !grounded) { this.reset(); return -1; }
    if (this.owner !== a) { this.reset(); this.owner = a; }

    const G = a.gaits, dur = clip.dur ?? 0, time = (a.time ?? NaN) / dur;
    let source: object | null = null, phase = 0, dir = 1;
    if (G && readable(G.a?.feet) && Number.isFinite(a.phase)) {
      const A = G.a.feet, B = readable(G.b?.feet) ? G.b.feet : A, k = G.k || 0;
      dir = a.reverse ? -1 : 1;
      for (let s = 0; s < 2; s++) {
        const from = A.start[s] + (dir < 0 ? A.len[s] : 0), to = B.start[s] + (dir < 0 ? B.len[s] : 0);
        this.at[s] = frac(from + (frac(to - from + 0.5) - 0.5) * k);
      }
      source = G; phase = a.phase!;
    } else if (!G && clip.loop && dur > 0 && Number.isFinite(time) && /wade|walk/.test(clip.name ?? '')) {
      let l = this.found.get(cur);
      if (l === undefined) this.found.set(cur, (l = landingsIn(body)));
      if (l) { this.at[0] = l[0]; this.at[1] = l[1]; source = cur; phase = frac(time); }
    }
    const stated = clip.course?.plants, said = !source && stated?.[1] && dur > 0 && Number.isFinite(time) ? stated : null;
    const key = source ?? (said && cur);

    let foot = -1, kind: Fall = 'step';
    const S = live?.shift, hands = S?.busy && S.kind && S.f?.length === 2 ? S : null;
    for (let s = 0; s < 2; s++) {
      const f = hands?.f![s], set = f?.hold === 'pin' && (f.u ?? 1) >= 0.9;
      if (set && !this.pinned[s] && hands!.kind !== 'start' && foot < 0) { foot = s; kind = 'brace'; }
      this.pinned[s] = set;
    }

    if (key) {
      const fresh = key !== this.source;
      if (fresh) { this.source = key; this.owed = 0; }
      for (let s = 0; s < 2; s++) {
        if (said) {
          const on = stands(said[s], time);
          if (on && !this.down[s] && !fresh) foot = s;
          this.down[s] = on;
        } else if (!fresh && !hands) {
          const is = frac((phase - this.at[s]) * dir);
          if (is < 0.4 && frac((this.phase - this.at[s]) * dir) - is > 0.5) foot = s;
        }
      }
      this.phase = phase; this.leading = this.owed <= 2;
    } else { this.source = null; this.leading = false; }

    for (let s = 0; s < 2; s++) {
      const calm = !key && !hands, up = calm && ((live?.footing?.L?.[s]?.step ?? 1) < 0.85 || (live?.feet?.[s]?.t ?? 1) < 0.85);
      if (this.up[s] && !up && calm && foot < 0) { foot = s; kind = 'settle'; }
      this.up[s] = up;
    }
    if (foot < 0) return -1;
    this.owed = 0;
    const gap = this.clock - this.last;
    if (gap < 0.14 || (kind === 'step' && foot === this.lastFoot && gap < 0.4)) return -1;
    this.kind = kind === 'step' && speed < 0.4 ? 'settle' : kind;
    this.last = this.clock; this.lastFoot = foot;
    return foot;
  }
}

export const stepLevel = (speed: number) => 0.55 + smoothstep(1, 7, Math.abs(speed) || 3) * 0.75;
export function treadCues(s: Surface, speed: number, wet: number, scale = 1): Cue[] {
  const volume = stepLevel(speed) * scale, out: Cue[] = [{ name: `step_${s}`, volume }];
  if (wet > 0.3 && s !== 'water' && s !== 'snow') out.push({ name: 'step_wet', volume: wet * volume });
  return out;
}
