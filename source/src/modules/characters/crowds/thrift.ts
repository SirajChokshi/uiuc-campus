export interface Thrift {
  tris: number; draws: number; finest: number;
  mass: number[];
}

let now: Thrift | null = null;
export const thrift = () => now;
export function economize(t: Thrift) { now = t; return () => { if (now === t) now = null; }; }

let bodies: { most: number } | null = null;
export const bodiesHeld = () => bodies?.most ?? Infinity;
export function holdBodies(most: number) { const b = (bodies = { most }); return () => { if (bodies === b) bodies = null; }; }
