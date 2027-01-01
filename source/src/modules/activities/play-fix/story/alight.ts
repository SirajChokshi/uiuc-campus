
export const PATIENCE = 20;

export const heldBack = (waited: number, dt: number) => Math.max(0, Math.min(dt, PATIENCE - waited));

export const droveOff = (gap: number) => gap > 45;
