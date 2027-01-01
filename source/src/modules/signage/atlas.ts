export interface AtlasItem { w: number; h: number; x: number; y: number; page: number }
export interface AtlasPage { w: number; h: number }

const PAD = 8;
const pow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(64, n)));

function shelves(items: AtlasItem[], max: number, pages: AtlasPage[]) {
  const sorted = [...items].sort((a, b) => b.h - a.h || b.w - a.w);
  let x = PAD, y = PAD, row = 0, usedW = 0, page = 0;
  const close = () => pages.push({ w: Math.min(max, pow2(usedW + PAD)), h: Math.min(max, pow2(y + row + PAD)) });
  for (const it of sorted) {
    if (x + it.w + PAD > max) { x = PAD; y += row + PAD; row = 0; }
    if (y + it.h + PAD > max) { close(); page++; x = PAD; y = PAD; row = 0; usedW = 0; }
    it.x = x; it.y = y; it.page = page;
    x += it.w + PAD; row = Math.max(row, it.h); usedW = Math.max(usedW, x - PAD);
  }
  close();
}

export function packAtlas(items: AtlasItem[], max: number, minScale = 0.6): AtlasPage[] {
  if (!items.length) return [];
  const src = items.map((i) => [i.w, i.h]);
  const fit = (k: number) => items.forEach((i, n) => {
    const lim = Math.min(k, (max - 2 * PAD) / Math.max(src[n][0], src[n][1]));
    i.w = Math.max(8, Math.round(src[n][0] * lim)); i.h = Math.max(8, Math.round(src[n][1] * lim));
  });
  const area = src.reduce((s, [w, h]) => s + (w + PAD) * (h + PAD), 0);
  let k = Math.min(1, Math.sqrt((0.92 * max * max) / area));
  k = Math.max(k, minScale);
  for (;;) {
    fit(k);
    const pages: AtlasPage[] = [];
    shelves(items, max, pages);
    if (pages.length === 1 || k <= minScale) return pages;
    k = Math.max(minScale, k * 0.9);
  }
}

export const ATLAS_PAD = PAD;
