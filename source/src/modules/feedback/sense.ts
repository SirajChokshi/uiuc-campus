
export const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);
export const ramp = (a: number, b: number, v: number) => clamp01((v - a) / (b - a));

export type Ground = 'smooth' | 'jointed' | 'soft' | 'loose' | 'water';

const seen = new Map<string, Ground>();
export function groundOf(key: string | undefined): Ground {
  if (!key) return 'smooth';
  let g = seen.get(key);
  if (g) return g;
  g = /water/.test(key) ? 'water'
    : /gravel|dirt|soil|earth|mud|sand|mulch|chip|bark|ballast|unpaved|cobble|^ground$/.test(key) ? 'loose'
    : /turf/.test(key) ? 'smooth'
    : /grass|field|snow|leaves|moss/.test(key) ? 'soft'
    : /brick|paver|paving|wood|plank|rail|grate|sett/.test(key) ? 'jointed'
    : 'smooth';
  if (seen.size < 256) seen.set(key, g);
  return g;
}

export const FIRMNESS: Record<Ground, number> = { smooth: 1, jointed: 1, soft: 0.7, loose: 0.85, water: 0.6 };

export interface Texture { level: number; every: number; ms: number }
export function textureOf(g: Ground, speed: number, two: boolean, out: Texture): Texture {
  const f = ramp(two ? 1.5 : 3, two ? 9 : 18, speed), k = two ? 1.2 : 1;
  out.level = 0;
  switch (g) {
    case 'smooth': break;
    case 'jointed': out.level = 0.09 * f * k; out.every = 0.16; out.ms = 50; break;
    case 'soft': out.level = 0.08 * f * k; out.every = 0.26; out.ms = 110; break;
    case 'loose': out.level = 0.14 * f * k; out.every = 0.14; out.ms = 70; break;
    case 'water': out.level = 0.1 * f; out.every = 0.3; out.ms = 180; break;
    default: { const never: never = g; void never; }
  }
  return out;
}

export interface Mover { id: number; x: number; z: number; vx: number; vz: number; hw: number; hl: number }
interface Pass { gap: number; closing: number; fired: boolean; t: number }

export class Passes {
  private map = new Map<number, Pass>();
  private quietUntil = 0;
  private last = -9;

  reset(now: number, quiet = 1) { this.map.clear(); this.quietUntil = now + quiet; }
  touched(id: number | undefined, now: number) {
    this.quietUntil = Math.max(this.quietUntil, now + 1);
    const p = id === undefined ? undefined : this.map.get(id);
    if (p) p.fired = true;
  }

  check(me: Mover, speed: number, o: Mover, now: number, limit = 1.5): number {
    const dx = o.x - me.x, dz = o.z - me.z;
    const os = Math.hypot(o.vx, o.vz);
    let ux: number, uz: number;
    if (speed > 3) { ux = me.vx / speed; uz = me.vz / speed; } else if (os > 3) { ux = -o.vx / os; uz = -o.vz / os; } else return 0;
    const along = dx * ux + dz * uz, side = Math.abs(dz * ux - dx * uz);
    const c = os > 0.5 ? Math.abs((o.vx * ux + o.vz * uz) / os) : 1, q = Math.sqrt(Math.max(0, 1 - c * c));
    const reach = me.hl + o.hl * c + o.hw * q, wide = o.hw * c + o.hl * q;
    let p = this.map.get(o.id);
    if (!p) {
      if (along < reach * 0.5 || os < 2) return 0;
      if (this.map.size > 48) for (const [id, e] of this.map) if (now - e.t > 4) this.map.delete(id);
      this.map.set(o.id, (p = { gap: Infinity, closing: 0, fired: false, t: now }));
    }
    if (p.fired && now - p.t > 8 && along > reach + 4) { p.fired = false; p.gap = Infinity; }
    if (p.fired) return 0;
    p.t = now;
    if (along < reach + 1) {
      const gap = side - me.hw - wide;
      if (gap < p.gap) { p.gap = gap; p.closing = speed - (o.vx * ux + o.vz * uz); }
    }
    if (along > reach * 0.3) return 0;
    p.fired = true;
    if (!(p.gap < limit && p.gap > -0.2 && p.closing > 7) || now < this.quietUntil || now - this.last < 0.6) return 0;
    this.last = now;
    return Math.max(0.05, clamp01((1 - Math.max(0, p.gap) / limit) * 0.6 + ramp(7, 30, p.closing) * 0.4));
  }
}
