
type Forget = (owner: object) => void;
const planned: Forget[] = [], drawn: Forget[] = [];

export function afterPlanning<T extends object>(f: (plan: T) => void) { planned.push(f as Forget); }
export function afterDrawing<T extends object>(f: (plan: T) => void) { drawn.push(f as Forget); }

export function planningDone(plan: object) { for (const f of planned) f(plan); }
export function drawingDone(plan: object) { for (const f of drawn) f(plan); }

export const gridAlong = (x: number, z: number, dx: number, dz: number, s: number, ku: number, u0: number, grow: number, dv: number) =>
  (px: number, pz: number): [number, number] => [u0 + (-(px - x) * dz + (pz - z) * dx) * ku, (s + (px - x) * dx + (pz - z) * dz) * grow + dv];

const LISTS = ['pos', 'nor', 'uv', 'col', 'aux', 'idx'] as const;
type Lists = Record<(typeof LISTS)[number], number[]>;
interface Gathered { ground: Lists; wire: Lists; solid: Lists; close: Lists; scrap: Lists; layers: Lists[]; twin: Gathered | null }

export function emptyGathered(o: Gathered | null) {
  if (!o) return;
  for (const b of [o.ground, o.wire, o.solid, o.close, o.scrap, ...o.layers]) for (const k of LISTS) b[k] = [];
  emptyGathered(o.twin);
}
