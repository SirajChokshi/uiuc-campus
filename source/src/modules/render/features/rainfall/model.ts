import { smooth } from '../../weather.ts';

export const FALL = 10;
export const NEAR = [21, 16, 21] as const, FAR = [84, 30, 84] as const;
export const SHEETS = 0.004, CLUSTERS = 0.12, HALOS = 0.08, INBEAM = 0.06;
export const WRAP = 33600;

export function gust(t: number) {
  const g = 0.5 + 0.27 * Math.sin(t * 0.83) + 0.15 * Math.sin(t * 1.97 + 1.3) + 0.12 * Math.sin(t * 0.31 + 4) + 0.06 * Math.sin(t * 4.1 + 2);
  return Math.min(1, Math.max(0, g));
}

export const carry = (storm: number, g: number) => 0.21 + storm * (0.05 + 0.3 * g);

export const darkness = (night: number) => smooth(0.15, 0.75, night);

export const reach = (rain: number, storm: number) => smooth(0.2, 0.65, rain) * (0.6 + 0.4 * storm);

export class Motion {
  readonly v = [0, 0, 0];
  private last = [NaN, NaN, NaN];

  step(x: number, y: number, z: number, dt: number, cut: boolean, given?: readonly number[] | null) {
    const d = [x - this.last[0], y - this.last[1], z - this.last[2]];
    this.last = [x, y, z];
    const moved = Math.hypot(d[0], d[1], d[2]);
    if (cut || !(moved < 90 * Math.max(dt, 1 / 60) + 1)) { this.v.fill(0); if (!given) return; }
    if (dt <= 0 && !cut) return;
    const to = given ? [given[0], given[1], given[2]] : d.map((m) => m / dt);
    const speed = Math.hypot(to[0], to[1], to[2]);
    if (!Number.isFinite(speed)) { this.v.fill(0); return; }
    const k = 0.75 * smooth(4, 10, speed) * Math.min(1, 28 / Math.max(speed, 1e-3));
    const e = cut ? 1 : 1 - Math.exp(-dt * 5);
    for (let i = 0; i < 3; i++) this.v[i] += (to[i] * k - this.v[i]) * e;
  }
}

export interface Light { x: number; y: number; z: number; range: number; r: number; g: number; b: number; away: number }

export const glowReach = (range: number) => Math.min(Math.max(range * 0.3 + 1, 3), 7.5);

export function pickLamps(list: Light[], most: number, gain: number, limit = 55) {
  list.sort((a, b) => a.away - b.away);
  const edge = Math.min(limit, list[most]?.away ?? limit);
  let n = 0;
  for (; n < Math.min(most, list.length) && list[n].away < edge; n++) {
    const l = list[n], top = (Math.max(l.r, l.g, l.b) / Math.max(1, l.range / 3) ** 2);
    const k = (gain * Math.min(1.2, Math.sqrt(top)) * smooth(0, 10, edge - l.away)) / Math.max(l.r, l.g, l.b, 1e-6);
    const peak = Math.max(l.r, l.g, l.b, 1e-6), deep = (c: number) => (c / peak) ** 2 * peak * k;
    l.r = deep(l.r); l.g = deep(l.g); l.b = deep(l.b);
    l.range = glowReach(l.range);
  }
  list.length = n;
  return list;
}

export class Slots {
  readonly at: (Light | null)[];
  constructor(n: number) { this.at = Array(n).fill(null); }
  fill(list: Light[]) {
    const same = (a: Light, b: Light) => a.x === b.x && a.y === b.y && a.z === b.z;
    const left = list.slice();
    for (let i = 0; i < this.at.length; i++) {
      const old = this.at[i], j = old ? left.findIndex((l) => same(l, old)) : -1;
      this.at[i] = j < 0 ? null : left.splice(j, 1)[0];
    }
    for (let i = 0; i < this.at.length && left.length; i++) this.at[i] ??= left.shift()!;
    return this.at;
  }
}
