
export interface Box { left: number; top: number; right: number; bottom: number }
export interface Room {
  width: number; height: number;
  em: number; pad: number;
  left: Box[]; right: Box[];
  middle: Box[];
  need: number;
}
export interface Spot { x: number; top: number; width: number }

export const WIDE = 26, NARROW = 17;

const meets = (b: Box, top: number, bottom: number) => b.bottom > top && b.top < bottom;

export function place(r: Room): Spot {
  const gap = r.em * 1.2, wide = Math.min(WIDE * r.em, r.width - 2 * r.pad), narrow = Math.min(NARROW * r.em, wide);
  let top = r.pad;
  for (const b of r.middle) if (b.top < r.height * 0.45) top = Math.max(top, b.bottom + gap * 0.6);
  const sides = [...r.left, ...r.right];
  const tries = [top, ...sides.map((b) => b.bottom + gap * 0.6).filter((y) => y > top && y < r.height * 0.6)].sort((a, b) => a - b);
  for (const y of tries) {
    let lo = r.pad, hi = r.width - r.pad;
    for (const b of r.left) if (meets(b, y, y + r.need)) lo = Math.max(lo, b.right + gap);
    for (const b of r.right) if (meets(b, y, y + r.need)) hi = Math.min(hi, b.left - gap);
    const mid = r.width / 2, even = 2 * Math.min(mid - lo, hi - mid);
    if (even >= narrow) return { x: mid, top: y, width: Math.min(wide, even) };
    if (hi - lo >= narrow) {
      const w = Math.min(wide, hi - lo);
      return { x: Math.min(hi - w / 2, Math.max(lo + w / 2, mid)), top: y, width: w };
    }
  }
  return { x: r.width / 2, top: Math.max(top, ...tries), width: wide };
}

export interface CallSpot { x: number; top: number; scale: number }

export function placeCall(r: Room, x: number, from: number, width: number, tall: number, blocks: Box[]): CallSpot {
  const gap = r.em * 0.6, sides = [...r.left, ...r.right];
  const fit = (cx: number, y: number) => {
    let half = Math.min(cx, r.width - cx) - r.pad;
    for (const b of sides) if (meets(b, y, y + tall)) half = Math.min(half, b.right <= cx ? cx - b.right - gap : b.left >= cx ? b.left - cx - gap : 0);
    return Math.min(1, Math.max(0, (2 * half) / Math.max(1, width)));
  };
  const drop = (cx: number, y: number) => {
    for (let i = 0; i <= blocks.length; i++) {
      const hit = blocks.find((b) => b.right > cx - width / 2 && b.left < cx + width / 2 && meets(b, y, y + tall));
      if (!hit) break;
      y = hit.bottom + gap;
    }
    return y;
  };
  const mid = r.width / 2, limit = r.height * 0.62;
  let best: CallSpot | null = null;
  for (const cx of x === mid ? [mid] : [x, mid]) {
    const ys = [from, ...sides.map((b) => b.bottom + gap).filter((y) => y > from)].sort((a, b) => a - b);
    for (const y0 of ys) {
      const y = drop(cx, y0);
      if (y0 > from && y + tall > limit) break;
      const scale = fit(cx, y);
      if (scale >= 0.8) return { x: cx, top: y, scale };
      if (!best || scale > best.scale) best = { x: cx, top: y, scale };
    }
  }
  const b = best!;
  return b.scale >= 0.6 ? b : { x: mid, top: drop(mid, from), scale: Math.min(1, (r.width - 2 * r.pad) / Math.max(1, width)) };
}
