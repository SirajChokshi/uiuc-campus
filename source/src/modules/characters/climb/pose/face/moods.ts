

export const SMILE = 0, SQUINT = 1, BROW_UP = 2, KNIT = 3, PURSE = 4, PRESS = 5, SHIFT = 6, PART = 7, SHAPES = 8;
export const LOWER = 8, WIDEN = 9, TILT = 10, NOD = 11, CHANNELS = 12;

const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

type Beat = [ch: number, v: number, late: number, rise: number, hold: number, fall: number, lop?: number];
interface Moment { name: string; beats: Beat[]; len: number; kind: number; blink?: number }

const moment = (name: string, kind: number, beats: Beat[], blink?: number): Moment =>
  ({ name, kind, beats, blink, len: Math.max(...beats.map((b) => b[2] + b[3] + b[4] + b[5])) });

export const MOMENTS: Moment[] = [
  moment('pleased', 0, [
    [BROW_UP, 0.3, 0, 0.35, 0.35, 0.7], [WIDEN, 0.2, 0, 0.3, 0.3, 0.5],
    [SMILE, 0.55, 0.15, 0.6, 1.0, 1.1], [SMILE, 0.2, 0.45, 0.4, 0.3, 0.6], [SQUINT, 0.65, 0.25, 0.6, 0.8, 1.0],
    [TILT, 0.5, 0.1, 0.8, 0.9, 1.0],
  ]),
  moment('amused', 0, [
    [SMILE, 0.75, 0.1, 0.55, 0.8, 1.0, 0.2], [SQUINT, 0.65, 0.2, 0.55, 0.7, 1.0, 0.15], [BROW_UP, 0.35, 0, 0.4, 0.7, 0.8, 0.4],
    [PRESS, 0.25, 0.1, 0.4, 0.8, 0.8], [TILT, 0.4, 0.1, 0.7, 0.8, 0.9],
  ]),
  moment('curious', 1, [
    [BROW_UP, 0.32, 0, 0.55, 0.65, 0.9, 0.1], [WIDEN, 0.1, 0, 0.5, 0.65, 0.8],
    [SMILE, 0.35, 0.4, 0.6, 0.5, 0.8], [NOD, 0.4, 0.05, 0.6, 0.7, 0.8],
  ]),
  moment('mulling', 1, [
    [PURSE, 0.65, 0, 0.4, 0.8, 0.6], [SHIFT, 0.5, 0.2, 0.45, 0.6, 0.6], [BROW_UP, 0.28, 0.1, 0.45, 0.7, 0.7, 0.3],
    [TILT, -0.4, 0.1, 0.7, 0.7, 0.8],
  ], 1.6),
  moment('thoughtful', 2, [
    [KNIT, 0.7, 0, 0.45, 1.0, 0.8, 0.1], [SQUINT, 0.7, 0.1, 0.5, 0.9, 0.8, 0.15], [LOWER, 0.5, 0.1, 0.5, 0.9, 0.8],
    [PRESS, 1, 0.2, 0.4, 0.9, 0.7], [SHIFT, -0.4, 0.4, 0.45, 0.6, 0.6], [TILT, -0.4, 0.1, 0.8, 0.8, 0.9],
  ], 2.1),
  moment('peering', 2, [
    [KNIT, 0.6, 0, 0.45, 1.0, 0.8], [SQUINT, 0.95, 0.05, 0.45, 1.0, 0.8], [LOWER, 0.7, 0.05, 0.45, 1.0, 0.8],
    [PRESS, 0.6, 0.2, 0.4, 0.8, 0.7], [NOD, 0.4, 0.1, 0.7, 0.8, 0.9],
  ]),
];
const OPENING = ['pleased', 'thoughtful', 'curious'];

export class Moods {
  readonly left = new Float64Array(CHANNELS);
  readonly right = new Float64Array(CHANNELS);
  blink = false;
  now: Moment | null = null;
  private r: number;
  private t = 0; private at = -1; private wait: number; private gain = 1; private pace = 1; private side: number;
  private last: Moment | null = null; private count = 0;
  private bag: Moment[] = [];
  private seen: (Moment | undefined)[] = [];
  private flash = 0; private flashV = 0;

  constructor(seed: number, favour: number) {
    const s = Number.isFinite(seed) ? Math.abs(seed) : 0.5;
    this.r = 1 + ((Math.imul(Math.floor((s % 1) * 4294967295) ^ Math.floor(s) ^ 0x5bd1e995, 2654435761) >>> 0) % 2147483645);
    for (let i = 0; i < 4; i++) this.rand();
    this.side = favour;
    this.wait = this.span(0.7, 1.0);
    this.t = this.rand() * 40;
  }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }
  private span(a: number, b: number) { return a + (b - a) * this.rand(); }

  notice(k = 1) { this.flashV = Math.max(this.flashV, k); }

  private next(): Moment {
    if (!this.count && !this.bag.length) for (const n of OPENING) {
      const m = MOMENTS.find((q) => q.name === n)!;
      this.seen[m.kind] = m; this.bag.unshift(m);
    }
    if (!this.bag.length) {
      const kinds = [0, 1, 2];
      for (let i = 2; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
      if (this.last && kinds[0] === this.last.kind) [kinds[0], kinds[1]] = [kinds[1], kinds[0]];
      for (const k of kinds) {
        const all = MOMENTS.filter((m) => m.kind === k && m !== this.seen[k]);
        const m = all[Math.floor(this.rand() * all.length)];
        this.seen[k] = m; this.bag.unshift(m);
      }
    }
    return this.bag.pop()!;
  }

  update(dt: number, scale: number, warmth: number) {
    this.t += dt; this.blink = false;
    if (this.at < 0) {
      if ((this.wait -= dt) <= 0) {
        this.now = this.last = this.next(); this.count++;
        this.at = 0; this.gain = this.span(0.92, 1.05); this.pace = this.span(0.95, 1.1);
        if (this.rand() < 0.3) this.side = -this.side;
      }
    } else {
      const was = this.at; this.at += dt * this.pace;
      const m = this.now!;
      if (m.blink !== undefined && was < m.blink && this.at >= m.blink) this.blink = true;
      if (this.at >= m.len) {
        this.at = -1; this.now = null;
        const settle = clamp((this.count - 3) / 8);
        this.wait = this.span(0.6, 0.9) + settle * this.span(1, 3);
      }
    }
    const L = this.left, R = this.right;
    L.fill(0); R.fill(0);
    if (this.now) {
      const [A, B] = this.side < 0 ? [L, R] : [R, L];
      for (const [ch, v, late, rise, hold, fall, lop = 0] of this.now.beats) {
        const u = this.at - late;
        if (u <= 0) continue;
        const e = ease(0, rise, u) * (1 - ease(rise + hold, rise + hold + fall, u)) * v * this.gain;
        if (ch === SHIFT || ch === TILT) { L[ch] += e * this.side; R[ch] += e * this.side; continue; }
        A[ch] += lop < 0 ? e * (1 + lop) : e;
        B[ch] += lop > 0 ? e * (1 - lop) : e;
      }
    }
    this.flash += (this.flashV - this.flash) * (1 - Math.exp(-14 * dt));
    this.flashV *= Math.exp(-3 * dt);
    const t = this.t, d1 = Math.sin(t * 0.71) * 0.5 + Math.sin(t * 1.13 + 1.7) * 0.5, d2 = Math.sin(t * 0.53 + 2) * 0.5 + Math.sin(t * 0.97 + 0.3) * 0.5;
    for (let s = 0; s < 2; s++) {
      const X = s ? R : L, o = s ? 0.02 : -0.02;
      X[BROW_UP] += 0.08 * this.flash + 0.05 * (0.5 + 0.5 * d1) + o * d2;
      X[SMILE] += 0.03 * (0.5 + 0.5 * d2);
      X[PRESS] += 0.06 * (0.5 - 0.5 * d1);
      for (let c = 0; c < CHANNELS; c++) X[c] = clamp(X[c] * scale, c === SHIFT || c >= TILT ? -1 : 0, 1.2);
      X[SMILE] += warmth;
    }
  }
}
