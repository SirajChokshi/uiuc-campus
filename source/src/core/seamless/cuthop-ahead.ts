

let hear: ((x: number, z: number) => void) | null = null;

export function onBound(f: ((x: number, z: number) => void) | null) { hear = f; }

export function boundFor(find: () => readonly [number, number] | null | undefined) {
  if (!hear) return;
  try { const at = find(); if (at) hear(at[0], at[1]); } catch (e) { console.warn('[cuthop]', e); }
}
