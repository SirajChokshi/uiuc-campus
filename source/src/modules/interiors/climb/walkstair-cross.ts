
const now = { count: 0, on: false };
export const stairCrossings: Readonly<typeof now> = now;
export function beginCrossing() { now.count++; now.on = true; }
export function endCrossing() { now.on = false; }
