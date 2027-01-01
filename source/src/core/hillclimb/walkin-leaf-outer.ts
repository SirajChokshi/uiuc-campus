

export interface Axes { x: number; y: number; z: number; nx: number; nz: number }
export interface Hole { s0: number; s1: number; y0: number; y1: number; front: number; back: number; cut: number }
export interface Gate { x: number; y: number; z: number; nx: number; nz: number; hw: number; hh: number; deep?: number; cut?: number; show?: number; lining?: ArrayLike<number> | null; dressed?: boolean }

export interface Seen { eyeInside: boolean; gate: Gate | null }

export interface Peers {
  seen(): Seen | null;
  gate?(door: unknown): Gate | null;
  models?(): readonly unknown[] | undefined;
  sillReady?(door: unknown): 'ready' | 'wait' | 'none';
  sill?(door: unknown, axes: Axes, region: ArrayLike<number>, add: (v: ArrayLike<number>, kind: number) => void): number;
}

export const outer = { peers: null as Peers | null,   taken: null as ((now: unknown, w: unknown) => void) | null,   led: null as ((gate: unknown, view?: unknown) => void) | null,   sooner: null as ((speed: number) => number) | null,   narrowed: null as ((way: unknown) => boolean) | null,   clear: null as ((e: { x: number; z: number }, body: { x: number; z: number }) => void) | null };

export function holeOf(g: Gate, f: Axes): Hole {
  const dx = g.x - f.x, dz = g.z - f.z, a = dx * f.nx + dz * f.nz, s = dz * f.nx - dx * f.nz, y = g.y - f.y;
  return { s0: s - g.hw, s1: s + g.hw, y0: y - g.hh, y1: y + g.hh, front: a, back: a - (g.deep ?? 0), cut: g.cut ?? 0.1 };
}
