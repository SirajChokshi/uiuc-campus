import type { XZ } from '../../../../core/data.ts';

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const wrap360 = (d: number) => ((d % 360) + 360) % 360;
export const turn = (a: number, b: number) => ((((b - a) % 360) + 540) % 360) - 180;
export const bearing = (a: XZ, b: XZ) => wrap360((Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180) / Math.PI);
export const headingOf = (yaw: number) => wrap360((-yaw * 180) / Math.PI);
export const yawOf = (deg: number) => (-deg * Math.PI) / 180;
export const dirOf = (deg: number): XZ => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];
export const along = (p: XZ, deg: number, d: number): XZ => { const [x, z] = dirOf(deg); return [p[0] + x * d, p[1] + z * d]; };
export const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const POINTS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compassWord = (deg: number) => POINTS[Math.round(wrap360(deg) / 45) % 8];
export const degText = (deg: number) => `${String(Math.round(wrap360(deg)) % 360).padStart(3, '0')}°`;
export const roundTo = (v: number, k: number) => Math.round(v / k) * k;

export function shuffle<T>(a: readonly T[], rng: () => number): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export function nearestOnRing(ring: readonly XZ[], p: XZ) {
  let best: XZ = ring[0], d = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
    const t = l ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l) : 0, q: XZ = [a[0] + dx * t, a[1] + dz * t], e = gap(q, p);
    if (e < d) { d = e; best = q; }
  }
  return { at: best, d };
}

export function cross(a: XZ, ba: number, b: XZ, bb: number): XZ | null {
  const [ax, az] = dirOf(ba), [bx, bz] = dirOf(bb), den = ax * bz - az * bx;
  if (Math.abs(den) < 0.12) return null;
  const dx = b[0] - a[0], dz = b[1] - a[1], t = (dx * bz - dz * bx) / den, u = (dx * az - dz * ax) / den;
  return t > 0 && u > 0 ? [a[0] + ax * t, a[1] + az * t] : null;
}

export function fix(lines: readonly { at: XZ; deg: number }[]): XZ | null {
  const hits: XZ[] = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const c = cross(lines[i].at, lines[i].deg, lines[j].at, lines[j].deg); if (c) hits.push(c); }
  if (!hits.length) return null;
  return [hits.reduce((s, h) => s + h[0], 0) / hits.length, hits.reduce((s, h) => s + h[1], 0) / hits.length];
}

export const spread = (a: number, b: number) => { const t = Math.abs(turn(a, b)); return t > 90 ? 180 - t : t; };

export function chainStops<T extends { at: XZ }>(pool: readonly T[], start: XZ, n: number, lo: number, hi: number, range: number, rng: () => number, bias: (t: T) => number = () => 0): T[] {
  const pickRun = (l: number, h: number, r: number) => {
    const out: T[] = [];
    let cur = start, prev: XZ | undefined;
    while (out.length < n) {
      let best: T | undefined, low = Infinity;
      for (const t of pool) {
        const d = gap(cur, t.at);
        if (d < l || d > h || gap(start, t.at) > r || out.some((o) => o === t || gap(o.at, t.at) < l * 0.8)) continue;
        const back = prev && Math.abs(turn(bearing(prev, cur), bearing(cur, t.at))) > 140 ? 60 : 0;
        const cost = Math.abs(d - (l + h) / 2) * 0.4 + back + rng() * 90 - bias(t);
        if (cost < low) { low = cost; best = t; }
      }
      if (!best) break;
      out.push(best); prev = cur; cur = best.at;
    }
    return out;
  };
  let run = pickRun(lo, hi, range);
  for (const k of [1.5, 2.5, 6]) { if (run.length >= n) break; const wider = pickRun(lo / 1.6, hi * k, range * k); if (wider.length > run.length) run = wider; }
  return run;
}

 
export const paceScore = (t: number, par: number, limit: number) => clamp(1 - (t - par) / Math.max(1, limit - par));

export const HUNT = { guess: 0.12, hint: [0.06, 0.1, 0.35], clockPerGuess: 20 };
export const huntScore = (guesses: number, hints: readonly number[]) => clamp(1 - guesses * HUNT.guess - hints.reduce((s, h) => s + h, 0));

export const ORIENT = { reach: 3.5, strayPenalty: 15 };
export const orientScore = (t: number, par: number, limit: number, strays: number, helped: number) => clamp(0.35 + 0.65 * paceScore(t, par, limit * 0.8) - strays * 0.08 - helped * 0.2);

export const GUIDE = { top: 5.3, together: 16, lagWarn: 22, lost: 70, lostFor: 25, right: 0.06, wrong: 0.14 };
export function moodRate(farthest: number, onRoad: boolean, waiting: number) {
  let r = 0;
  if (farthest > GUIDE.lagWarn) r -= Math.min(0.03, 0.006 + (farthest - GUIDE.lagWarn) * 0.0008);
  else if (farthest < GUIDE.together) r += 0.004;
  if (onRoad) r -= 0.012;
  if (waiting > 8) r -= 0.01;
  return r;
}

export const DIG = { hit: 6, tries: 8, lock: 10 };
export const signal = (err: number) => clamp(1 - Math.abs(err) / 70) ** 1.8;
export const readBearing = (aim: number, truth: number, degErr = 0) => wrap360(truth + (Math.abs(turn(truth, aim)) <= DIG.lock ? degErr : turn(truth, aim) * 0.6));
export function warmth(d: number) { return d < 12 ? 'Scalding' : d < 22 ? 'Hot' : d < 40 ? 'Warm' : d < 70 ? 'Cool' : 'Cold'; }
export const digScore = (misses: number, t: number, par: number) => clamp(1 - misses * 0.14 - (1 - paceScore(t, par, par * 2.5)) * 0.35);

export class Gait {
  jog = 4.3; private latch = false; private held = 0;
  rushing = false;
  update(dt: number, speed: number, sprint: boolean, pad: boolean, moving: boolean) {
    this.latch = pad && moving && (this.latch || sprint);
    const want = sprint || this.latch;
    this.held = want ? 0 : this.held + dt;
    if (!want && this.held > 1 && speed > this.jog) this.jog = Math.min(8, this.jog + (speed - this.jog) * Math.min(1, dt * 2));
    this.rushing = speed > this.jog * 1.18 && (want || speed > this.jog * 1.3);
  }
}

export const FLAME = { burn: 1 / 110, rush: 1 / 22, gust: 1 / 8 };
export const legBurn = (len: number) => 0.5 / Math.max(40, (len / 3.6) * 1.25 + 8);
export function flameRate(speed: number, gusting: boolean, rushing = false, burn = FLAME.burn) {
  let r = -burn;
  if (rushing) r -= FLAME.rush;
  if (gusting && speed > 1) r -= FLAME.gust;
  return r;
}
