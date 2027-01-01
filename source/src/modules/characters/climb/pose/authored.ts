import type { BufferAttribute, InterleavedBufferAttribute, Material, SkinnedMesh } from 'three/webgpu';
import type { Intent } from '../../express/driver.ts';
import { Moods } from './face/moods.ts';
import type { Binding } from './lane.ts';

export type Attr = BufferAttribute | InterleavedBufferAttribute;

export const animated = (b: Binding) => b.skins.some((s) => (s.material as Material | undefined)?.userData?.anim === 1);

export const deformOf = (b: Binding) => {
  let k = 0;
  for (const s of b.skins) {
    const x = (s.material as Material | undefined)?.userData?.deform;
    if (typeof x === 'number' && Number.isFinite(x)) k = Math.max(k, Math.min(1.5, x));
  }
  return k;
};

export function source(skin: SkinnedMesh | undefined, name: string, n: number): Attr | null {
  const A = skin?.geometry.attributes[name] as Attr | undefined;
  return A && A.itemSize === 4 && A.count === n ? A : null;
}

export const CLOTH = '_cloth';

export function marksOf<P extends { n: number }>(parts: P[], skins: SkinnedMesh[]) {
  const marks = new Map<P, Float32Array>();
  parts.forEach((p, m) => {
    const C = source(skins[m], CLOTH, p.n);
    if (!C) return;
    const M = Float32Array.from({ length: p.n }, (_, i) => Math.min(1, Math.max(0, C.getW(i) || 0)));
    if (M.some((x) => x > 0.75)) marks.set(p, M);
  });
  return marks.size ? marks : undefined;
}


export interface Tune {
  gaze: number;
  blink: number;
  follow: number;
  expression: number;
  warmth: number;
  rest: number;
  breath: number;
  head: number;
  asked: boolean;
}

export const LIMITS: Record<Exclude<keyof Tune, 'asked'>, [number, number, number]> = {
  gaze: [0, 1.5, 1], blink: [0.3, 2, 1], follow: [0, 1.5, 1], expression: [0, 2, 1],
  warmth: [0, 0.6, 0.08], rest: [0, 0.25, 0], breath: [0, 2, 1], head: [0, 2, 1],
};

export function tuneOf(x: unknown): Tune {
  const o = (x && typeof x === 'object' && !Array.isArray(x) ? x : {}) as Record<string, unknown>;
  const t = { asked: x === true || o === x } as Tune;
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const [lo, hi, d] = LIMITS[k], v = o[k];
    t[k] = typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  }
  return t;
}

const tunes = new WeakMap<object, Tune>();
export const tuning = (rig: object) => tunes.get(rig);
export function startTuning(rig: object, meshes: object[], x: unknown) {
  const t = tuneOf(x);
  tunes.set(rig, t);
  for (const m of meshes) tunes.set(m, t);
}
export function tuneLife(mesh: object, x: unknown) {
  const had = x === undefined ? undefined : tunes.get(mesh);
  if (!had) return;
  const t = tuneOf(x);
  if (t.asked) Object.assign(had, t);
}


const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const glide = (u: number) => { const t = clamp(u); return t * t * t * (10 + t * (6 * t - 15)); };

export const SMILE = 0, BROW = 1, KNIT = 2, PRESS = 3, WIDE = 4, LOPSIDE = 5, CH = 6;

interface Mood { v: number[]; hold: [number, number]; rise: number; odds: number }
const mood = (odds: number, hold: [number, number], rise: number, o: Record<number, number>): Mood => {
  const v: number[] = new Array(CH).fill(0);
  for (const k of Object.keys(o)) v[+k] = o[+k];
  return { v, hold, rise, odds };
};
const MOODS: Mood[] = [
  mood(3, [1.8, 3.2], 3.5, { [SMILE]: 0.24, [BROW]: 0.12 }),
  mood(2.5, [1, 1.8], 7, { [BROW]: 0.6, [WIDE]: 0.4, [SMILE]: 0.1 }),
  mood(1.5, [1.4, 2.4], 5, { [SMILE]: 0.3, [BROW]: 0.35, [WIDE]: 0.15 }),
  mood(1.5, [1.4, 2.4], 5, { [SMILE]: 0.24, [LOPSIDE]: 0.6, [BROW]: 0.2 }),
  mood(0.8, [1.2, 2], 4, { [KNIT]: 0.3, [PRESS]: 0.5 }),
  mood(0.8, [0.6, 1], 8, { [PRESS]: 0.8 }),
];
const STILL = mood(0, [0.6, 1.6], 3, {});
const ODDS = MOODS.reduce((n, m) => n + m.odds, 0);

const RARE: Mood[] = [
  mood(3, [2.5, 4.5], 1.5, { [SMILE]: 0.16, [BROW]: 0.08 }),
  mood(2, [1.5, 2.5], 2.5, { [BROW]: 0.3, [WIDE]: 0.15 }),
  mood(1, [2, 3.5], 1.5, { [SMILE]: 0.14, [LOPSIDE]: 0.4 }),
  mood(1.2, [1, 1.8], 2.5, { [PRESS]: 0.4 }),
  mood(0.8, [1.5, 2.5], 2, { [KNIT]: 0.2, [PRESS]: 0.2 }),
];
const RARE_STILL = mood(0, [8, 16], 1.2, {});
const RARE_ODDS = RARE.reduce((n, m) => n + m.odds, 0);

class Follow {
  x = 0; v = 0;
  step(to: number, w: number, dt: number) {
    if (dt <= 0) return this.x;
    const e = Math.exp(-w * dt), d = this.x - to, c = this.v + w * d;
    this.x = to + (d + c * dt) * e; this.v = (this.v - w * c * dt) * e;
    return this.x;
  }
  set(x: number) { this.x = x; this.v = 0; }
}

export interface Around {
  yaw: number; pitch: number;
  speed: number;
  side: number; high: number; deep: number;
  gaze: number; blink: number; expression: number; warmth: number;
  free: number;
  breath?: { fill: number; effort: number; shown: number } | null;
  rare?: boolean;
  sculpted?: boolean;
}

export class Mind {
  yaw = 0; pitch = 0;
  verge = 0;
  shut = 0;
  lidPitch = 0; browPitch = 0;
  intent = 0;
  headYaw = 0; headPitch = 0; headRoll = 0;
  readonly face = new Float64Array(CH);
  readonly favour: number;
  readonly moods: Moods;
  fill = 0; effort = 0; own = 1;
  mouth = 0;
  calm = 0;
  free = 0;

  private r: number;
  private first = true;
  private t = 0;
  private tempo: number;

  private sgn = 1; private areaY = 0; private areaP = 0; private toArea = 0;
  private fixY = 0; private fixP = 0; private toFix = 0;
  private fromY = 0; private fromP = 0; private goT = 1; private goLen = 0.05;
  private holdY = 0; private holdP = 0;
  private wasY = 0; private wasP = 0; private spinY = 0; private spinP = 0;
  private toY = 0; private toP = 0; private spotY = 0; private spotP = 0;
  private locked = false; private act = '';
  private aimY = 0; private aimP = 0; private lagY = 0; private lagP = 0; private lagT = 1; private lagLen = 0.05;
  private hy = new Follow(); private hp = new Follow(); private hr = new Follow(); private roll = 0;

  private toBlink: number; private bt = -1; private since = 9; private again = false;
  private soft = false;
  private close = 0.08; private stay = 0.03; private open = 0.2; private depth = 1;

  private mood: Mood = STILL; private last: Mood = STILL; private toMood: number; private gain = 1;
  private raw = new Float64Array(CH);
  private flash = 0;
  private heed = 0; private toHeed = 0;

  private phase: number; private len = 4; private size = 1;

  constructor(seed: number) {
    const s = Number.isFinite(seed) ? Math.abs(seed) : 0.5;
    this.r = 1 + ((Math.imul(Math.floor((s % 1) * 4294967295) ^ Math.floor(s), 2246822519) >>> 0) % 2147483645);
    for (let i = 0; i < 3; i++) this.rand();
    this.favour = this.rand() < 0.5 ? -1 : 1;
    this.sgn = this.favour;
    this.tempo = 0.9 + this.rand() * 0.2;
    this.toBlink = 0.6 + this.rand() * 2.2;
    this.toMood = 0.3 + this.rand() * 1.2;
    this.phase = this.rand();
    this.t = this.rand() * 50;
    this.moods = new Moods(s, this.favour);
  }
  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }
  private span(a: number, b: number) { return a + (b - a) * this.rand(); }
  private bell() { return (this.rand() + this.rand() + this.rand()) / 1.5 - 1; }

  reset() { this.first = true; this.bt = -1; this.shut = 0; }

  update(I: Intent, A: Around, dt: number) {
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    this.t += dt;
    const calm = I.calm ? 1 : 0;
    this.calm = this.first ? calm : this.calm + (calm - this.calm) * damp(calm ? 3 : 10, dt);
    const free = A.free * calm * (I.walking ? 0.4 : 1);
    this.free = this.first ? free : this.free + (free - this.free) * damp(free > this.free ? 3 : 8, dt);
    this.breathe(I, A, dt);
    this.look(I, A, dt);
    this.blink(I, A, dt);
    this.feel(I, A, dt);
    this.first = false;
  }

  private breathe(I: Intent, A: Around, dt: number) {
    const load = ease(2.2, 7, A.speed);
    this.effort += (load - this.effort) * damp(load > this.effort ? 0.35 : 0.13, dt);
    if (A.breath) {
      this.fill = clamp(A.breath.fill); this.effort = clamp(A.breath.effort);
      this.own = 1 - clamp(A.breath.shown);
    } else {
      this.own = 1;
      this.phase += dt / (this.len / (1 + 1.8 * this.effort));
      if (this.phase >= 1) { this.phase %= 1; this.len = this.span(3.4, 4.6) / this.tempo; this.size = this.rand() < 0.08 ? 1.6 : this.span(0.8, 1.15); }
      const p = this.phase, inn = 0.36 + 0.08 * this.effort;
      this.fill = (p < inn ? ease(0, inn, p) : 1 - ease(inn, 0.9 + 0.1 * this.effort, p)) * this.size;
    }
    const hard = Math.max(ease(0.12, 0.8, this.effort), I.running ? 0.15 + 0.6 * I.spent : 0.6 * I.spent);
    const want = I.panting ? Math.max(I.least, I.pant + hard * (0.1 + 0.16 * Math.min(1, this.fill))) : 0;
    this.mouth = this.first ? want : this.mouth + (want - this.mouth) * damp(10, dt);
  }

  private start(y: number, p: number, A: Around) {
    y = clamp(y, -A.side, A.side); p = clamp(p, -A.deep, A.high);
    const amp = Math.hypot(y - this.fixY, p - this.fixP);
    this.fromY = this.fixY; this.fromP = this.fixP;
    this.toY = y; this.toP = p;
    this.goLen = 0.03 + 0.16 * amp; this.goT = this.first ? this.goLen : 0;
    if (this.first) { this.fixY = y; this.fixP = p; return; }
    if (amp > 0.16 && this.since > 1.8 && this.rand() < 0.15 + amp * 1.2) this.begin();
    if (amp > 0.14 && this.rand() < 0.3) this.flash = 1;
    if (A.sculpted && amp > 0.18) this.moods.notice(0.6);
  }

  private look(I: Intent, A: Around, dt: number) {
    let dy = A.yaw - this.wasY, dp = A.pitch - this.wasP;
    dy -= Math.round(dy / (2 * Math.PI)) * 2 * Math.PI;
    if (this.first || Math.abs(dy) > 0.5) dy = dp = 0;
    this.wasY = A.yaw; this.wasP = A.pitch;
    if (dt > 0) { const k = damp(12, dt); this.spinY += (dy / dt - this.spinY) * k; this.spinP += (dp / dt - this.spinP) * k; }
    if (this.first) this.spinY = this.spinP = 0;

    const wy = A.yaw + I.yaw, wp = A.pitch + I.pitch;
    let jy = wy - this.aimY;
    jy -= Math.round(jy / (2 * Math.PI)) * 2 * Math.PI;
    const leap = this.locked && I.locked ? Math.hypot(jy, wp - this.aimP) : 0;
    this.aimY = wy; this.aimP = wp;
    if (I.locked !== this.locked || leap > 0.12) {
      const ty = I.locked ? clamp(I.yaw, -A.side, A.side) : 0, tp = I.locked ? clamp(I.pitch, -A.deep, A.high) : 0, amp = Math.hypot(ty - this.yaw, tp - this.pitch);
      this.lagY = this.yaw - ty; this.lagP = this.pitch - tp; this.lagT = 0; this.lagLen = 0.04 + 0.12 * amp;
      this.fromY = this.fromP = this.fixY = this.fixP = this.toY = this.toP = this.spotY = this.spotP = this.holdY = this.holdP = 0;
      this.goT = this.goLen;
      if (!this.first && amp > 0.12 && this.since > 1 && this.rand() < 0.3 + amp) this.begin();
      if (!this.first && I.locked && !I.near && amp > 0.12) { this.flash = 1; if (A.sculpted) this.moods.notice(); }
      if (!this.first && I.locked && A.rare && this.toHeed <= 0) { this.heed = 1; this.toHeed = this.span(5, 9); }
      this.locked = I.locked; this.toFix = 0.4; this.areaY = this.areaP = this.roll = 0;
      this.toArea = this.span(1.2, 2.4);
    }
    if (I.act !== this.act) {
      if (!this.first && !I.walking && !I.running && this.since > 1.5 && I.surprise < 0.5 && this.rand() < 0.3) this.begin();
      this.act = I.act;
    }

    const reach = A.gaze * (I.running ? 0.5 : I.walking ? 0.8 : 1);
    const wide = Math.min(0.24, A.side * 0.8) * reach, up = Math.min(0.1, A.high * 0.6) * reach, down = Math.min(0.08, A.deep * 0.4) * reach;
    this.toFix -= dt * this.tempo; this.toArea -= dt * this.tempo;
    let moved = false;
    if (I.locked || I.fixed) {
      this.areaY = this.areaP = 0;
      if (this.toFix <= 0) {
        const scan = I.locked ? clamp(Math.atan(0.1 / Math.max(0.5, I.far)), 0.03, 0.05) : 0.03;
        const off = I.talking && I.locked && this.rand() < 0.12 ? 0.22 : I.near ? 0.05 : scan;
        this.spotY = this.bell() * off * 1.4; this.spotP = this.bell() * off;
        this.toFix = this.span(0.35, 1.4);
        moved = true;
      }
    } else {
      if (this.toArea <= 0) {
        const away = Math.abs(this.areaY) > wide * 0.3;
        if (away || this.first) {
          this.areaY = this.bell() * wide * 0.3; this.areaP = this.bell() * 0.02 + 0.01;
          this.toArea = this.first ? this.span(0.6, 1.6) : this.span(1, 2.4);
        } else {
          const sgn = this.rand() < 0.7 ? -this.sgn : this.sgn;
          this.sgn = sgn;
          this.areaY = sgn * wide * this.span(0.6, 1);
          const v = this.span(-1, 1);
          this.areaP = v > -0.2 ? Math.abs(v) * up : v * down;
          this.toArea = this.span(0.8, 1.8);
        }
        this.roll = this.bell() * 0.03;
        this.toFix = 0;
      }
      if (this.toFix <= 0) {
        const ang = this.rand() * Math.PI * 2, rad = this.span(0.025, 0.07) * reach;
        this.spotY = Math.cos(ang) * rad; this.spotP = Math.sin(ang) * rad * 0.6;
        this.toFix = 0.3 + 1.3 * this.rand() ** 1.6;
        moved = true;
      }
    }
    if (moved) { this.start(this.areaY + this.spotY, this.areaP + this.spotP, A); this.holdY = this.holdP = 0; }
    this.goT = Math.min(this.goLen, this.goT + dt);
    const u = glide(this.goT / this.goLen);
    this.fixY = this.fromY + (this.toY - this.fromY) * u; this.fixP = this.fromP + (this.toP - this.fromP) * u;

    let y = this.fixY, p = this.fixP, verge = 0.012;
    if (I.locked) {
      y += clamp(I.yaw, -A.side, A.side); p += clamp(I.pitch, -A.deep, A.high);
      verge = Math.min(0.07, Math.atan(0.032 / Math.max(0.3, I.far)));
    } else {
      const lead = ease(0.4, 1.4, Math.hypot(this.spinY, this.spinP));
      this.holdY = (this.holdY - dy * 0.8 * (1 - lead)) * Math.exp(-1.5 * dt);
      this.holdP = (this.holdP - dp * 0.8 * (1 - lead)) * Math.exp(-1.5 * dt);
      this.holdY = clamp(this.holdY, -0.08, 0.08); this.holdP = clamp(this.holdP, -0.03, 0.04);
      y += this.holdY + clamp(this.spinY * 0.08, -0.15, 0.15) * lead;
      p += this.holdP + clamp(this.spinP * 0.06, -0.08, 0.08) * lead;
    }
    if (this.first) this.lagT = this.lagLen;
    this.lagT = Math.min(this.lagLen, this.lagT + dt);
    const left = 1 - glide(this.lagT / this.lagLen);
    this.yaw = clamp(y + this.lagY * left, -A.side, A.side); this.pitch = clamp(p + this.lagP * left, -A.deep, A.high);
    this.verge += (verge - this.verge) * (this.first ? 1 : damp(15, dt));
    const on = I.locked ? 1 : 0;
    this.intent += (on - this.intent) * (this.first ? 1 : damp(8, dt));
    this.lidPitch += (this.pitch - this.lidPitch) * (this.first ? 1 : damp(28, dt));
    this.browPitch += (this.pitch - this.browPitch) * (this.first ? 1 : damp(9, dt));

    const free = I.locked || I.fixed || I.walking ? 0 : 1;
    const gy = this.areaY * 0.35 * free, gp = this.areaP * 0.35 * free, gr = this.roll * free;
    if (this.first) { this.hy.set(gy); this.hp.set(gp); this.hr.set(gr); }
    this.headYaw = this.hy.step(gy, 5, dt); this.headPitch = this.hp.step(gp, 5, dt); this.headRoll = this.hr.step(gr, 3, dt);
  }

  private begin() {
    if (this.bt >= 0) return;
    this.bt = 0;
    const pace = this.span(0.85, 1.2) / this.tempo;
    this.close = 0.07 * pace; this.stay = this.span(0.015, 0.03); this.open = this.span(0.15, 0.2) * pace;
    if (this.soft) { this.close = 0.13 * pace; this.stay = this.span(0.07, 0.1); this.open = this.span(0.28, 0.34) * pace; }
    this.depth = this.again ? 0.95 : 1;
    this.again = !this.again && this.rand() < 0.1;
  }

  private blink(I: Intent, A: Around, dt: number) {
    this.since += dt;
    this.soft = !!A.sculpted;
    if (this.soft && this.moods.blink && this.since > 1.2) this.begin();
    if (this.bt < 0 && (this.toBlink -= dt * I.often * A.blink * this.tempo) <= 0) this.begin();
    if (this.bt < 0) { this.shut = 0; return; }
    const was = this.bt, c = this.close, h = c + this.stay, end = h + this.open;
    this.bt += dt;
    const t = this.bt;
    let b: number;
    if (was < c && t > h) b = 1;
    else if (t < c) { const u = t / c; b = u * u * (3 - 2 * u) * 0.6 + (1 - (1 - u) * (1 - u)) * 0.4; }
    else if (t < h) b = 1;
    else {
      const u = clamp((t - h) / this.open);
      b = (1 - u) ** 2.4 * (1 + 0.6 * u * (1 - u));
    }
    this.shut = b * this.depth;
    if (t >= end) {
      this.bt = -1; this.since = 0; this.shut = 0;
      this.toBlink = this.again ? this.span(0.12, 0.25) : clamp(3.4 * Math.exp(this.bell() * 0.8), 1.6, 6.5);
    }
  }

  private feel(I: Intent, A: Around, dt: number) {
    if (A.sculpted) {
      this.face.fill(0);
      this.moods.update(dt, A.expression * this.calm * (I.walking ? 0.6 : 1), A.warmth * this.calm);
      return;
    }
    if (A.rare && this.mood === STILL) { this.mood = RARE_STILL; this.toMood = this.span(RARE_STILL.hold[0], RARE_STILL.hold[1]); }
    if ((this.toMood -= dt) <= 0) {
      const still = A.rare ? RARE_STILL : STILL, list = A.rare ? RARE : MOODS, odds = A.rare ? RARE_ODDS : ODDS;
      let m = still;
      if (this.mood === still) {
        while (m === still || m === this.last) { let pick = this.rand() * odds; for (const q of list) { m = q; if ((pick -= q.odds) <= 0) break; } }
        this.last = m;
      }
      this.mood = m; this.gain = this.span(0.7, 1.2); this.toMood = this.span(m.hold[0], m.hold[1]);
    }
    this.flash *= Math.exp(-2.5 * dt);
    const scale = A.expression * this.calm * (I.walking ? 0.6 : 1);
    for (let i = 0; i < CH; i++) {
      const to = this.mood.v[i] * (i === LOPSIDE ? 1 : this.gain), now = this.raw[i];
      this.raw[i] = this.first ? to : now + (to - now) * damp(to > now ? this.mood.rise : A.rare ? 1.2 : 2.2, dt);
      this.face[i] = this.raw[i] * scale;
    }
    const drift = Math.sin(this.t * 0.37) * 0.5 + Math.sin(this.t * 0.61 + 1.3) * 0.5;
    const k = A.rare ? 0.6 : 1;
    this.face[SMILE] += (A.warmth + 0.03 * k * drift * A.expression) * this.calm;
    this.face[BROW] += this.flash * 0.3 * k * scale;
    if (!A.rare) return;
    this.toHeed -= dt;
    this.heed *= Math.exp(-1.1 * dt);
    const h = this.heed * scale, sway = Math.sin(this.t * 0.83 + 0.4) * 0.5 + Math.sin(this.t * 1.37) * 0.5;
    this.face[BROW] += 0.35 * h + 0.08 * (0.5 + 0.5 * sway) * scale;
    this.face[WIDE] += 0.2 * h;
    this.face[SMILE] += 0.08 * h;
    this.face[PRESS] += 0.08 * (0.5 - 0.5 * sway) * scale;
  }
}
