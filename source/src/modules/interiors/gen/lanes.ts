type Side = 0 | 1 | 2 | 3;

export const isLane = (w: number, d: number) => d >= 8 && d > w * 2.5;

export function laneBank(w: number, d: number, most: number, wall: (s: Side) => number, deep: (s: Side) => number, clear: (s: Side, t: number) => boolean): { side: Side; at: number[] } | null {
  const gap = 0.05, edge = 0.05, pitch = w + gap;
  let best: { side: Side; at: number[] } | null = null, bs = -Infinity;
  for (const side of [0, 1, 3, 2] as Side[]) {
    const L = wall(side), spare = deep(side) - d, room = Math.min(most, Math.floor((L - edge * 2 + gap) / pitch));
    if (spare < 0.1 || room < 1) continue;
    const slack = L - edge * 2 - (room * pitch - gap);
    let at: number[] = [];
    for (const f of [0.5, 0, 1, 0.25, 0.75]) {
      const list: number[] = [];
      for (let k = 0; k < room; k++) { const t = edge + w / 2 + slack * f + k * pitch; if (clear(side, t)) list.push(t); }
      if (list.length > at.length) at = list;
      if (at.length === room) break;
    }
    const score = at.length + (spare >= 1.5 ? 0.5 : 0) + (side === 2 ? -0.4 : 0) + Math.min(spare, 10) / 100;
    if (at.length && score > bs) { bs = score; best = { side, at }; }
  }
  return best;
}
