
export interface Size { w: number; h: number }
export interface Spot { x: number; y: number }
export interface Layout { w: number; h: number; at: Spot[] }
interface Free { x: number; y: number; w: number; h: number }

const LONGEST = 2048;

function fill(sizes: readonly Size[], order: number[], width: number): Layout {
  let free: Free[] = [{ x: 0, y: 0, w: width, h: 1 << 20 }];
  const at: Spot[] = new Array(sizes.length);
  let right = 0, bottom = 0;
  for (const i of order) {
    const { w, h } = sizes[i];
    let best: Free | null = null, grow = Infinity, slack = Infinity;
    for (const f of free) {
      if (f.w < w || f.h < h) continue;
      const g = Math.max(0, f.y + h - bottom), s = Math.min(f.w - w, f.h - h);
      if (g < grow || (g === grow && (s < slack || (s === slack && best && (f.y < best.y || (f.y === best.y && f.x < best.x)))))) { best = f; grow = g; slack = s; }
    }
    const x = best!.x, y = best!.y;
    at[i] = { x, y };
    right = Math.max(right, x + w); bottom = Math.max(bottom, y + h);
    const next: Free[] = [];
    for (const f of free) {
      if (x >= f.x + f.w || x + w <= f.x || y >= f.y + f.h || y + h <= f.y) { next.push(f); continue; }
      if (x > f.x) next.push({ x: f.x, y: f.y, w: x - f.x, h: f.h });
      if (x + w < f.x + f.w) next.push({ x: x + w, y: f.y, w: f.x + f.w - x - w, h: f.h });
      if (y > f.y) next.push({ x: f.x, y: f.y, w: f.w, h: y - f.y });
      if (y + h < f.y + f.h) next.push({ x: f.x, y: y + h, w: f.w, h: f.y + f.h - y - h });
    }
    free = next.filter((a, k) => !next.some((b, j) => j !== k && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
      && (j < k || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h)));
  }
  return { w: right, h: bottom, at };
}

function widths(sizes: readonly Size[], least: number, most: number) {
  let sums = new Set([0]);
  for (const { w } of sizes) {
    const more = new Set(sums);
    for (const s of sums) if (s + w <= most) more.add(s + w);
    sums = more;
    if (sums.size > 400) sums = new Set([...sums].sort((a, b) => a - b).filter((_, i) => i % 2 === 0));
  }
  const all = [...sums].filter((w) => w >= least).sort((a, b) => a - b);
  const step = Math.max(1, Math.ceil(all.length / 48));
  const out = all.filter((_, i) => i % step === 0);
  if (!out.includes(least)) out.unshift(least);
  return out;
}

function better(l: Layout, than: Layout) {
  if ((l.h > LONGEST) !== (than.h > LONGEST)) return l.h <= LONGEST;
  const a = l.w * l.h, b = than.w * than.h;
  return a < b || (a === b && Math.max(l.w, l.h) < Math.max(than.w, than.h));
}

export function arrange(sizes: readonly Size[]): Layout {
  const least = Math.max(...sizes.map((s) => s.w)), total = sizes.reduce((n, s) => n + s.w, 0);
  const ids = sizes.map((_, i) => i);
  const by = (key: (s: Size) => number) => [...ids].sort((a, b) => key(sizes[b]) - key(sizes[a]) || a - b);
  const orders = [by((s) => s.w * s.h), by((s) => s.h * 4096 + s.w), by((s) => Math.max(s.w, s.h) * 4096 + Math.min(s.w, s.h))];
  let best: Layout | null = null;
  for (const width of widths(sizes, least, Math.max(least, Math.min(total, LONGEST)))) for (const order of orders) {
    const l = fill(sizes, order, width);
    if (!best || better(l, best)) best = l;
  }
  return best!;
}
