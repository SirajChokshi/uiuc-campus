

let hear: ((x: number, z: number) => void) | null = null;
let beside: ((x: number, z: number) => void) | null = null;

export function besideBound(f: ((x: number, z: number) => void) | null) { beside = f; }

export function onBound(f: ((x: number, z: number) => void) | null) { hear = f; }

export function boundFor(find: () => readonly [number, number] | null | undefined) {
  if (!hear && !beside) return;
  try { const at = find(); if (at) { hear?.(at[0], at[1]); beside?.(at[0], at[1]); } } catch (e) { console.warn('[cuthop]', e); }
}
