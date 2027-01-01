

interface V3 { x: number; y: number; z: number }
export interface Leaves { prepareOpening?(door: never, load: never): Promise<{ at: V3; width: number; top: number; nx: number; nz: number } | null> }

export interface Opening { at: V3; nx: number; nz: number; half: number; top: number; lo: number; hi: number }

const fin = (...v: unknown[]) => v.every((n) => typeof n === 'number' && Number.isFinite(n));

interface Passage { exit: unknown; opening: Opening; gone(x: number, y: number, z: number): boolean }

export function kept(w: object, exit: unknown): { opening: Opening; gone(x: number, y: number, z: number): boolean } | null {
  const seen = (w as { shell?: { passage?: Passage | null } }).shell?.passage;
  return seen && seen.exit === exit ? { opening: seen.opening, gone: seen.gone } : null;
}

export function leafOpening(o: { at: V3; width: number; top: number; nx: number; nz: number } | null): Opening | null {
  return o && fin(o.at?.x, o.at?.z, o.width, o.top, o.nx, o.nz) ? { at: o.at, nx: o.nx, nz: o.nz, half: o.width / 2, top: o.top, lo: -0.1, hi: 0.1 } : null;
}
