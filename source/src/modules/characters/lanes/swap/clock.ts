let frame = 100, now = 0;
export function swapTick(t: number) { now = t; frame++; }
export const frameNow = () => frame, timeNow = () => now;
