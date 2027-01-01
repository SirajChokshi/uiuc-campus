
import type { Cab, Hold } from './cab.ts';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));

export function curve(t: number, k: readonly number[]) {
  const n = k.length >> 1;
  if (t <= k[0]) return k[1];
  if (t >= k[2 * n - 2]) return k[2 * n - 1];
  let i = 0;
  while (t > k[2 * i + 2]) i++;
  const T = (j: number) => k[2 * j], Y = (j: number) => k[2 * j + 1];
  const slope = (j: number) => {
    if (j <= 0 || j >= n - 1) return 0;
    const a = (Y(j) - Y(j - 1)) / (T(j) - T(j - 1)), b = (Y(j + 1) - Y(j)) / (T(j + 1) - T(j));
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = T(i + 1) - T(i), u = (t - T(i)) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * Y(i) + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * Y(i + 1) + (u3 - u2) * h * slope(i + 1);
}

export interface Plant extends Hold { face: number }
interface Move { a: number; b: number; to: Plant; lift: number; trail?: boolean }

export const STAND = 0.92, SAT = 0.1;
const GAP = 0.12;

export interface Body extends Hold { face: number; lean: number; twist: number; tilt: number; look: number; gaze: number }
export interface Foot extends Plant { air: number }

export interface Given extends Hold { face: number; feet?: [Plant, Plant] }

const OPENING = 0.3;

export class Course {
  readonly cab: Cab;
  readonly up: boolean;
  readonly stand: Hold;
  readonly latch: number; readonly wide: number;
  time: number;
  readonly feet: { from: Plant; moves: Move[] }[] = [];
  private k: Record<'out' | 'y' | 'z' | 'face' | 'lean' | 'twist', number[]>;
  grip: [number, number, number, number];
  sit: [number, number];
  readonly land: number;
  readonly open: boolean;
  private usual = (u: number) => u;

  constructor(cab: Cab, up: boolean, stand: Hold, given?: Given) {
    this.cab = cab; this.up = up; this.stand = stand; this.open = up && !!given;
    const { sill, flank, skin, seat, steps, z0, z1 } = cab, low = steps[0], high = steps[steps.length - 1], two = steps.length > 1;
    const tall = clamp((sill - 0.6) / 0.6), bare = low.y > sill - 0.05;
    const lane = clamp(seat.z - 0.12, z0 + 0.36, z1 - 0.3), footZ = clamp(low.z, z0 + 0.12, z1 - 0.25);
    const satY = seat.y + SAT, standY = stand.y + STAND;
    const overY = Math.min(Math.max(satY + 0.14, sill + 0.55), cab.roof - 0.72);
    const floorZ = clamp(seat.z - 0.36, z0 + 0.22, z1 - 0.3);
    const outside = (f: number): Plant => ({ out: stand.out + (f ? -GAP : GAP), y: stand.y, z: stand.z, face: 0 });
    const by = (f: number, out: number, y: number, z: number, face: number, gap = GAP): Plant => ({ out: out - (f ? 1 : -1) * gap * Math.cos(face), y, z: z + (f ? 1 : -1) * gap * Math.sin(face), face });
    const onStep = (f: number, s: Hold, face: number): Plant => ({ out: s.out + 0.09, y: s.y, z: s.z + (f ? 0.12 : -0.08), face });
    const onFloor = (f: number): Plant => ({ out: Math.min(skin - 0.2, seat.out + 0.12) + (f ? -0.08 : 0.08), y: sill, z: floorZ + (f ? 0.06 : 0), face: 0.35 });
    const base = Math.max(flank, skin) + 0.4;

    if (up) {
      this.latch = 0.08; this.wide = 0.27; this.land = 1;
      this.time = mix(1.3, 1.55, tall) + (two ? 0.1 : 0);
      const reachOut = Math.min(stand.out, skin + 0.5), reachZ = mix(stand.z, Math.min(stand.z, cab.handle.z + 0.3), 0.6);
      const baseZ = clamp(footZ + 0.12, z0 + 0.4, z1 - 0.05);
      const inFace = mix(1.15, 1.3, tall);
      const midY = mix(standY, overY, 0.5);
      const t1 = bare ? 0.5 : 0.4, t2 = two ? 0.58 : 0.6, t3 = two ? 0.71 : 0.68;
      this.k = {
        out: [0, stand.out, 0.1, reachOut, 0.3, base, t1, base - 0.04, t2, base - 0.12, t3 + 0.1, mix(base - 0.12, seat.out, 0.5), 0.93, seat.out + 0.03, 1, seat.out],
        y: [0, standY, 0.12, standY - 0.02, 0.3, standY - 0.03, ...(bare ? [0.36, standY - 0.08, t1, mix(standY, overY, 0.45), t2, mix(standY, overY, 0.75)] : [t1 - 0.04, standY - 0.06, t2, Math.min(overY - 0.1, Math.max(midY, low.y + 0.78))]), t3 + 0.06, overY, 0.9, satY + 0.03, 1, satY],
        z: [0, stand.z, 0.1, reachZ, 0.32, baseZ, t2, mix(baseZ, lane, 0.4), t3 + 0.06, lane, 0.92, seat.z, 1, seat.z],
        face: [0, 0, 0.1, 0.6, 0.32, inFace, t2, inFace, t3 + 0.08, 0.7, 0.93, 0.05, 1, 0],
        lean: [0, 0, 0.1, 0.12, 0.3, 0.1, t1, 0.22, t2, 0.3, t3 + 0.08, 0.55, 0.92, 0.1, 1, 0],
        twist: [0, 0, 0.1, 0.3, 0.3, 0.12, t2, 0.1, t3 + 0.06, -0.35, 0.92, 0, 1, 0],
      };
      this.grip = [0.24, 0.36, t3 + 0.04, t3 + 0.18];
      this.sit = [0.78, 0.99];
      const near = (f: number) => by(f, base, stand.y, baseZ, inFace);
      if (bare) {
        this.feet.push({ from: outside(0), moves: [{ a: 0.08, b: 0.24, to: near(0), lift: 0.08 }, { a: 0.34, b: t1 + 0.02, to: { out: low.out, y: sill, z: low.z - 0.08, face: inFace }, lift: 0.1, trail: true }, { a: t2 + 0.04, b: t2 + 0.22, to: onFloor(0), lift: 0.08 }] });
        this.feet.push({ from: outside(1), moves: [{ a: 0.16, b: 0.32, to: near(1), lift: 0.08 }, { a: 0.4, b: t2 + 0.12, to: onFloor(1), lift: 0.08, trail: true }] });
      } else if (two) {
        this.feet.push({ from: outside(0), moves: [{ a: 0.08, b: 0.24, to: near(0), lift: 0.08 }, { a: 0.27, b: t1, to: onStep(0, low, inFace), lift: 0.1 }, { a: t2 - 0.02, b: t3, to: onFloor(0), lift: 0.1 }] });
        this.feet.push({ from: outside(1), moves: [{ a: 0.16, b: 0.32, to: near(1), lift: 0.08 }, { a: t1 + 0.05, b: t2 + 0.02, to: onStep(1, high, inFace), lift: 0.08, trail: true }, { a: t3 - 0.02, b: t3 + 0.14, to: onFloor(1), lift: 0.1 }] });
      } else {
        this.feet.push({ from: outside(0), moves: [{ a: 0.08, b: 0.24, to: near(0), lift: 0.08 }, { a: 0.27, b: t1, to: onStep(0, low, inFace), lift: 0.1 }, { a: t2 - 0.04, b: t2 + 0.2, to: onFloor(0), lift: 0.1 }] });
        this.feet.push({ from: outside(1), moves: [{ a: 0.16, b: 0.32, to: near(1), lift: 0.08 }, { a: t1 + 0.04, b: t2 + 0.12, to: onFloor(1), lift: 0.08, trail: true }] });
      }
      if (given) this.setOff(given, near);
    } else {
      this.latch = 0; this.wide = 0.18;
      this.time = mix(1.1, 1.35, tall);
      const step = bare ? { ...low, out: low.out + 0.1, y: sill - 0.4 } : low, away = -1.15, edge = skin - 0.06;
      const dropY = Math.min(overY - 0.1, step.y + 0.8), hop = 0.54;
      this.land = 0.76;
      const landY = standY - mix(0.1, 0.17, tall);
      this.k = {
        out: [0, seat.out, 0.12, seat.out + 0.06, 0.32, edge - 0.04, 0.46, skin + 0.2, hop, Math.max(skin, flank) + 0.28, this.land, stand.out - 0.03, 1, stand.out],
        y: [0, satY, 0.14, satY + 0.02, 0.32, overY - 0.04, 0.48, dropY, hop, dropY - 0.02, hop + 0.08, mix(dropY, landY, 0.25), this.land, landY + 0.07, this.land + 0.08, landY, 1, standY],
        z: [0, seat.z, 0.14, seat.z - 0.04, 0.32, lane, 0.5, mix(lane, clamp(step.z + 0.1, z0 + 0.35, z1 - 0.1), 0.7), this.land, stand.z - 0.03, 1, stand.z],
        face: [0, 0, 0.1, -0.2, 0.32, away, 0.52, away, this.land, -0.6, 1, 0],
        lean: [0, 0, 0.14, 0.15, 0.32, 0.45, 0.48, 0.25, hop, 0.2, this.land, 0.2, this.land + 0.08, 0.32, 1, 0],
        twist: [0, 0, 0.12, -0.3, 0.3, 0, 1, 0],
      };
      this.grip = [0.22, 0.34, 0.5, 0.6];
      this.sit = [0.04, 0.24];
      const hang = (f: number): Plant => ({ out: Math.max(skin, flank) + 0.16, y: sill - 0.12, z: lane + (f ? -0.12 : 0.12), face: away });
      const stepAt: Plant = { out: step.out + 0.02, y: step.y, z: clamp(step.z, z0 + 0.2, z1 - 0.1) + 0.08, face: away };
      this.feet.push({ from: onFloor(0), moves: [{ a: 0.1, b: 0.3, to: hang(0), lift: 0.12 }, { a: 0.3, b: 0.46, to: stepAt, lift: 0.02 }, { a: hop, b: this.land, to: { ...outside(0), face: -0.5 }, lift: 0.04 }, { a: 0.82, b: 0.96, to: outside(0), lift: 0.04 }] });
      this.feet.push({ from: onFloor(1), moves: [{ a: 0.16, b: 0.36, to: hang(1), lift: 0.12 }, { a: 0.38, b: hop, to: { out: Math.max(skin, flank) + 0.36, y: step.y + 0.02, z: clamp(step.z, z0 + 0.2, z1 - 0.1) - 0.16, face: away }, lift: 0.03 }, { a: hop, b: this.land + 0.02, to: { ...outside(1), face: -0.5 }, lift: 0.04 }, { a: 0.86, b: 1, to: outside(1), lift: 0.04 }] });
    }
  }

  private setOff(g: Given, near: (f: number) => Plant) {
    const go = Math.hypot(curve(OPENING, this.k.out) - g.out, curve(OPENING, this.k.z) - g.z);
    const rest = this.time * (1 - OPENING) * 0.9, lead = clamp(0.16 + 0.4 * go, 0.2, 0.5), setoff = lead / (lead + rest);
    const on = (u: number) => setoff + ((u - OPENING) / (1 - OPENING)) * (1 - setoff);
    this.usual = (u) => (u < setoff ? (OPENING * u) / setoff : OPENING + ((u - setoff) / (1 - setoff)) * (1 - OPENING));
    const first: Record<keyof typeof this.k, number> = { out: g.out, y: g.y, z: g.z, face: g.face, lean: 0, twist: 0 };
    for (const n of Object.keys(first) as (keyof typeof this.k)[]) {
      const k = this.k[n], next = [0, first[n]];
      for (let i = 0; i < k.length; i += 2) {
        if (k[i] < OPENING) continue;
        next.push(on(k[i]), n === 'y' ? Math.max(k[i + 1], Math.min(g.y, this.stand.y + STAND)) : k[i + 1]);
      }
      this.k[n] = next;
    }
    this.time = lead + rest;
    this.grip = [0.04, on(0.42), on(this.grip[2]), on(this.grip[3])];
    this.sit = [on(this.sit[0]), on(this.sit[1])];
    const from = [0, 1].map((f) => g.feet?.[f] ?? this.feet[f].from), to = near(1);
    const far = Math.hypot(to.out - from[1].out, to.z - from[1].z) > 0.25;
    this.feet.forEach((F, f) => {
      const moves = F.moves.slice(1).map((m) => ({ ...m, a: on(m.a), b: on(m.b) }));
      F.from = from[f];
      if (f === 0) {
        moves[0].a = far ? setoff * 0.3 : 0.02; moves[0].b = Math.max(moves[0].b, moves[0].a + 0.24 / this.time);
        if (moves[1].a < moves[0].b) moves[1].a = moves[0].b;
        F.moves = moves;
      } else F.moves = far ? [{ a: 0, b: setoff, to, lift: 0.08 }, ...moves] : moves;
    });
  }

  body(u: number, o: Body): Body {
    const k = this.k;
    o.out = curve(u, k.out); o.y = curve(u, k.y); o.z = curve(u, k.z); o.face = curve(u, k.face);
    o.lean = curve(u, k.lean); o.twist = curve(u, k.twist);
    if (this.open) u = this.usual(u);
    o.tilt = this.up ? 0.06 * Math.sin(u * Math.PI * 5) * bump(0.1, 0.3, 0.7, 0.85, u) : 0;
    o.look = this.up ? -0.15 * bump(0, 0.1, 0.3, 0.45, u) + 0.15 * bump(0.4, 0.5, 0.6, 0.75, u) : 0.3 * bump(0.15, 0.3, 0.6, 0.8, u);
    o.gaze = this.up ? 0.4 * bump(0, 0.08, 0.2, 0.35, u) - 0.3 * bump(0.65, 0.75, 0.8, 0.95, u) : -0.5 * bump(0, 0.1, 0.2, 0.35, u) + 0.4 * bump(0.55, 0.7, 0.8, 1, u);
    return o;
  }

  foot(f: number, u: number, o: Foot): Foot {
    const F = this.feet[f];
    let from = F.from;
    for (const m of F.moves) {
      if (u >= m.b) { from = m.to; continue; }
      if (u <= m.a) break;
      const t = (u - m.a) / (m.b - m.a), to = m.to, rise = to.y - from.y;
      const h = ease(m.trail ? 0.6 : rise > 0.15 ? 0.35 : 0, rise < -0.15 ? 0.8 : 1, t), v = m.trail ? ease(0.1, 0.85, t) : rise > 0.15 ? ease(0, 0.7, t) : rise < -0.15 ? t * (0.5 + 0.5 * t) : ease(0, 1, t);
      o.out = mix(from.out, to.out, h); o.z = mix(from.z, to.z, h); o.face = mix(from.face, to.face, h);
      o.air = Math.sin(Math.PI * t); o.y = mix(from.y, to.y, v) + m.lift * o.air;
      return o;
    }
    o.out = from.out; o.y = from.y; o.z = from.z; o.face = from.face; o.air = 0;
    return o;
  }

  seated(u: number) { const k = ease(this.sit[0], this.sit[1], u); return this.up ? k : 1 - k; }
  height(u: number) { return this.up ? ease(0.2, 1, this.usual(u)) : 1 - ease(0, this.land, u); }
  nearest(h: Hold) {
    const k = this.k, end = this.up ? 1 : this.land;
    let best = 0, least = Infinity;
    for (let i = 0; i <= 80; i++) {
      const u = (end * i) / 80, dy = curve(u, k.y) - h.y;
      const d = Math.hypot(curve(u, k.out) - h.out, (this.up && dy < 0 ? 4 : 1.5) * dy, 0.5 * (curve(u, k.z) - h.z));
      if (d < least) { least = d; best = u; }
    }
    return best;
  }
  at(h: number) {
    let a = 0, b = 1;
    for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if ((this.height(m) < h) === this.up) a = m; else b = m; }
    return (a + b) / 2;
  }
}
