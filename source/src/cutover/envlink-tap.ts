
export interface LampTap {
  flash(x: number, y: number, z: number, c: readonly number[], size: number, life: number, power: number): void;
  beam(kind: 'search' | 'torch', id: number, x: number, y: number, z: number, tx: number, ty: number, tz: number, r: number, level: number): void;
  flare(id: number, x: number, y: number, z: number, level: number): void;
}

export const tap: { to: LampTap | null } = { to: null };

export const sceneryLamps = new Set<string>();
export const lampKey = (x: number, y: number, z: number) => `${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`;
