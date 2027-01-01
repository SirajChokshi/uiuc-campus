
import { ATLAS_PAD as PAD, type AtlasItem, type AtlasPage } from '../atlas.ts';

const GRAIN = 16, LEAST = 64;

interface Layout { w: number; h: number; at?: Int32Array }

const side = (n: number, max: number) => Math.min(max, Math.max(LEAST, Math.ceil(n / GRAIN) * GRAIN));

function stack(items: AtlasItem[], order: number[], width: number, max: number, limit: number): Layout | undefined {
  const xs = [0], ys = [0], at = new Int32Array(items.length * 2);
  let right = 0, bottom = 0;
  for (const i of order) {
    const w = items[i].w + PAD, h = items[i].h + PAD, n = xs.length;
    let pick = -1, top = max;
    for (let k = 0; k < n && xs[k] + w <= width; k++) {
      let y = ys[k];
      for (let j = k + 1; j < n && xs[j] < xs[k] + w && y < top; j++) if (ys[j] > y) y = ys[j];
      if (y < top) { pick = k; top = y; }
    }
    if (pick < 0) return;
    const x = xs[pick], end = x + w, low = top + h;
    if (low + PAD > max) return;
    if (end > right) right = end;
    if (low > bottom) bottom = low;
    if (side(right + PAD, max) * side(bottom + PAD, max) >= limit) return;
    at[i * 2] = x + PAD; at[i * 2 + 1] = top + PAD;
    let j = pick + 1;
    while (j < n && xs[j] < end) j++;
    if (end < width && (j === n || xs[j] > end)) { xs.splice(pick + 1, j - pick - 1, end); ys.splice(pick + 1, j - pick - 1, ys[j - 1]); }
    else { xs.splice(pick + 1, j - pick - 1); ys.splice(pick + 1, j - pick - 1); }
    ys[pick] = low;
    if (ys[pick + 1] === low) { xs.splice(pick + 1, 1); ys.splice(pick + 1, 1); }
    if (pick > 0 && ys[pick - 1] === low) { xs.splice(pick, 1); ys.splice(pick, 1); }
  }
  return { w: side(right + PAD, max), h: side(bottom + PAD, max), at };
}

function tighten(items: AtlasItem[], page: AtlasPage, max: number): AtlasPage {
  let right = 0, bottom = 0, widest = 0, area = 0;
  for (const t of items) {
    right = Math.max(right, t.x + t.w + PAD); bottom = Math.max(bottom, t.y + t.h + PAD);
    widest = Math.max(widest, t.w + PAD); area += (t.w + PAD) * (t.h + PAD);
  }
  let best: Layout = { w: Math.min(page.w, side(right, max)), h: Math.min(page.h, side(bottom, max)) };
  const all = items.map((_, i) => i);
  const orders = [
    [...all].sort((a, b) => items[b].h - items[a].h || items[b].w - items[a].w),
    [...all].sort((a, b) => Math.max(items[b].w, items[b].h) - Math.max(items[a].w, items[a].h)),
    all.sort((a, b) => items[b].w * items[b].h - items[a].w * items[a].h || items[b].h - items[a].h),
  ];
  const widths = new Set([widest, max - PAD]);
  for (let w = Math.max(widest, Math.sqrt(area) * 0.5); w < max - PAD; w *= 1.1) widths.add(side(w + PAD, max) - PAD);
  for (const w of widths) for (const o of orders) best = stack(items, o, w, max, best.w * best.h) ?? best;
  const at = best.at;
  if (at) items.forEach((t, i) => { t.x = at[i * 2]; t.y = at[i * 2 + 1]; });
  return { w: best.w, h: best.h };
}

export function tightPages(items: AtlasItem[], pages: AtlasPage[], max: number): AtlasPage[] {
  return pages.map((p, i) => tighten(items.filter((t) => t.page === i), p, max));
}
