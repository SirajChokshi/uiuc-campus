export function ownSpot<T extends { x: number; y: number; off: boolean }>(ctx: { services?: { player?: { firstPerson?: boolean } } }, at: T, w: number, h: number): T {
  return at.off && ctx.services?.player?.firstPerson ? { ...at, x: w * 0.24, y: h * 0.5, off: false } : at;
}
