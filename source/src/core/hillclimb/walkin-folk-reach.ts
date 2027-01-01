
const kept = new WeakMap<object, Map<string, unknown>>();

export function lend<T>(ctx: object, name: string, thing: T): T {
  let m = kept.get(ctx);
  if (!m) kept.set(ctx, (m = new Map()));
  m.set(name, thing);
  return thing;
}
export const reach = <T>(ctx: object, name: string) => kept.get(ctx)?.get(name) as T | undefined;

interface V3 { x: number; y: number; z: number }

export interface Passage {
  building: string;
  hero: string;
  level: number;
  at: V3;
  nx: number; nz: number;
  width: number;
  out: V3; in: V3;
  door: readonly [number, number];
  floor?: (x: number, z: number) => number;
}

export interface Passing {
  crossing: Passage | null;
  open: Passage | null;
  last: Passage | null;
  when: number;
}

export const passingOf = (ctx: object): Passing => reach<Passing>(ctx, 'passing') ?? lend<Passing>(ctx, 'passing', { crossing: null, open: null, last: null, when: -Infinity });

export const depthOf = (d: Passage, x: number, z: number) => (x - d.at.x) * d.nx + (z - d.at.z) * d.nz;
export const sideOf = (d: Passage, x: number, z: number) => (z - d.at.z) * d.nx - (x - d.at.x) * d.nz;
export const treads: { of: ((d: Passage) => Passage['floor']) | null } = { of: null };
export const spotOf = (d: Passage, a: number, s = 0): V3 => {
  const end = a >= 0 ? d.out : d.in, len = Math.abs(depthOf(d, end.x, end.z)) || 1, k = Math.min(1, Math.abs(a) / len);
  const x = d.at.x + d.nx * a - d.nz * s, z = d.at.z + d.nz * a + d.nx * s;
  if (treads.of && !d.floor) d.floor = treads.of(d);
  return { x, y: d.floor ? d.floor(x, z) : d.at.y + (end.y - d.at.y) * k, z };
};

export class Once {
  private said = new Map<string, number>();
  private gap: number;
  constructor(gap: number) { this.gap = gap; }
  fresh(key: string, now: number) {
    const was = this.said.get(key);
    this.said.set(key, now);
    if (this.said.size > 64) for (const [k, t] of this.said) if (now - t > this.gap) this.said.delete(k);
    return was === undefined || now - was > this.gap || now < was;
  }
  clear() { this.said.clear(); }
}
