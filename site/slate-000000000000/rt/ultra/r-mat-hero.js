// r-mat part `hero`: opaque surfaces of landmarks and storefronts in u-shops-hero and u-shops-signs.
// Baked by bake/r-mat-hero.mjs. Families 160-165. Switches: c-r-mat-hero-fit, -relief, -detail, -wear.
import { swapped } from './r-mat-swap.js';
import { heroWGSL, heroTable } from './r-mat-hero-wgsl.js';
import { HF, DSIZE, ROW } from './r-mat-hero-def.js';
import { CLASSES } from './r-mat-lib.js';
import { landmarkRows, landmarkHero } from './r-glass-landmark.js';
import { table as tableOf } from './plug.js';

export const switches = ['fit', 'relief', 'detail', 'wear'];

async function pixels(res) {
  const b = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0); b.close();
  return { w: g.canvas.width, h: g.canvas.height, d: new Uint8ClampedArray(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data.buffer) };
}
function halve(d, w) {
  const W = w >> 1, o = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const i = (y * 2 * w + x * 2) * 4, j = i + w * 4, k = (y * W + x) * 4;
    for (let c = 0; c < 4; c++) o[k + c] = (d[i + c] + d[i + 4 + c] + d[j + c] + d[j + 4 + c] + 2) >> 2;
  }
  return o;
}

export default async (P) => {
  let meta;
  try { meta = await P.json('hero.json'); } catch { return null; }
  const get = (f) => P.get(f).then(pixels);
  const [table, fourth, ...layers] = await Promise.all([P.get('table.bin').then((r) => r.arrayBuffer()), get('fourth.webp'), ...meta.layers.map((f) => get(f))]);
  const changed = await swapped(P);
  if (!changed) return null;

  const { G, device } = P;
  // The low tier keeps half the resolution.
  const skip = P.low ? 1 : 0, N = DSIZE >> skip, mips = Math.log2(N) - 1;
  const T = G.tex('mat-hero', N, N, 'rgba8unorm', { layers: layers.length, mips, usage: 6, keep: true });
  const per = fourth.w / DSIZE;
  layers.forEach((L, i) => {
    let d = new Uint8Array(L.d.buffer);
    const ox = (i % per) * DSIZE, oy = Math.floor(i / per) * DSIZE;
    for (let y = 0; y < DSIZE; y++) for (let x = 0; x < DSIZE; x++) d[(y * DSIZE + x) * 4 + 3] = fourth.d[((oy + y) * fourth.w + ox + x) * 4];
    if (skip) d = halve(d, DSIZE);
    for (let m = 0, w = N; m < mips; m++, w >>= 1) {
      device.queue.writeTexture({ texture: T.t, mipLevel: m, origin: [0, 0, i] }, d, { bytesPerRow: w * 4, rowsPerImage: w }, [w, w, 1]);
      if (m + 1 < mips) d = halve(d, w);
    }
  });
  const rows = heroTable(table), glazed = landmarkRows(P, rows, CLASSES.length * 8, ROW, P.app?.layers, CLASSES, HF.kept), { binding } = tableOf(device, 'mat-hero-table', 'matHeroU', rows);
  return {
    table: { name: 'matHeroU', data: rows },
    bindings: [
      ['var matHeroT: texture_2d_array<f32>', { texture: { viewDimension: '2d-array' } }, T.view],
      binding,
    ],
    wgsl: glazed ? landmarkHero(heroWGSL(P, meta, skip)) : heroWGSL(P, meta, skip),
    hooks: { surface: `if (s.family < ${HF.scan}u || s.family > ${HF.deep}u) { return s; }\nreturn matHeroSurface(s);` },
    stats: () => ({ materials: changed, rows: meta.rows, texMB: +((N * N * 4 * layers.length * 1.33) / 1e6).toFixed(1) }),
  };
};
