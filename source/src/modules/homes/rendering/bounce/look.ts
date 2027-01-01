import type { Field, Gathered } from './field.ts';

export const HOMEBOUNCE_STRENGTH = 1;

export const LOOK = {
  deep: 0.35, open: 0.6,
  wide: 0.8, curve: 0.8,
  fill: [1.04, 1, 0.95],
  keepDeep: 0.85, keepOpen: 1,
  sun: 8, sky: 2, cap: 1.1,
  openBounce: 0.75,
  shape: 0.8, shapeKeep: 0.28,
  turn: 0.4, away: 0.6,
  glow: 0.8,
  besideAO: 0.4, spare: 0.6, spareKeep: 0.2,
  warm: [1.1, 1, 0.86], hue: 0.6,
  under: 0.6, floors: 0.4,
  overlap: 0.6,
  favour: 0.45, pivot: 0.25, favourMost: 1.7,
  enough: 1.2,
};

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function* compose(F: Field, G: Gathered, ratio: number, out: Float32Array, occluded = false) {
  const { nx, ny, nz, n } = F, L = LOOK, O = F.open;
  const ease = occluded ? L.besideAO : 1, spare = occluded ? L.spare : 0, spareKeep = occluded ? L.spareKeep : 0;
  for (let q = 0; q < n; q++) {
    if ((q & 2047) === 2047) yield;
    if (F.live[q] !== 1) continue;
    const h = q * 6, round = (O[h] + O[h + 1] + O[h + 4] + O[h + 5]) / 4;
    const s = F.shape[q] < 0 ? F.shape[q] * ease : F.shape[q], glow = G.glow[q] * ratio * L.glow;
    for (let f = 0; f < 6; f++) {
      const i = (h + f) * 3, o = (f * n + q) * 4;
      const own = f === 3 ? round * 1.6 : O[h + f] * 0.85 + round * 0.3;
      const t = Math.min(1, Math.max(0, own / L.wide)) ** L.curve;
      const ks = ratio * L.sun, kk = L.sky, cover = (1 - t) ** 2;
      const d = f === 2 || f === 3 ? 0 : F.toward[h + f], lean = 1 + d * (d > 0 ? L.turn : L.away);
      const more = Math.max(0, glow * lean - G.sun[i + 1] * ks) * cover;
      let r = (G.sun[i] * ks + more) * L.warm[0] + G.sky[i] * kk, g = (G.sun[i + 1] * ks + more) * L.warm[1] + G.sky[i + 1] * kk, b = (G.sun[i + 2] * ks + more) * L.warm[2] + G.sky[i + 2] * kk;
      const l = lum(r, g, b);
      if (l > 1e-6) {
        const held = (1 + (L.openBounce - 1) * t) / Math.sqrt(1 + (l / L.cap) ** 2);
        r = (l + (r - l) * L.hue) * held; g = (l + (g - l) * L.hue) * held; b = (l + (b - l) * L.hue) * held;
      }
      const least = L.deep * (1 + ((1 + L.shape * s) * lean - 1) * cover) * (1 + spare * (1 - t));
      const fill = least + (L.open - least) * t, k = f === 3 ? L.under * (0.5 + 0.5 * t) : 1;
      out[o] = (r + fill * L.fill[0]) * k; out[o + 1] = (g + fill * L.fill[1]) * k; out[o + 2] = (b + fill * L.fill[2]) * k;
      const held = L.keepDeep + (L.shapeKeep * s + (lean - 1) * 0.3) * cover + spareKeep * (1 - t);
      out[o + 3] = held + ((f === 3 ? L.keepDeep + 0.05 : L.keepOpen) - held) * t;
    }
  }

  const layer = nx * nz, steps = [1, -1, nx, -nx, layer, -layer], have = Uint8Array.from(F.live);
  const near = (q: number, s: number) => {
    const x = q % nx, z = ((q / nx) | 0) % nz, y = (q / layer) | 0;
    return (s === 0 ? x < nx - 1 : s === 1 ? x > 0 : s === 2 ? z < nz - 1 : s === 3 ? z > 0 : s === 4 ? y < ny - 1 : y > 0) ? q + steps[s] : -1;
  };
  const raw = out.slice(), acc = new Float32Array(4);
  for (let q = 0; q < n; q++) {
    if ((q & 1023) === 1023) yield;
    if (!have[q]) continue;
    for (let f = 0; f < 6; f++) {
      const o = (f * n + q) * 4;
      let w = 2;
      for (let c = 0; c < 4; c++) acc[c] = raw[o + c] * 2;
      for (let s = 0; s < 6; s++) {
        const m = near(q, s);
        if (m < 0 || !have[m]) continue;
        w++;
        for (let c = 0; c < 4; c++) acc[c] += raw[(f * n + m) * 4 + c];
      }
      for (let c = 0; c < 4; c++) out[o + c] = acc[c] / w;
    }
  }
  for (let pass = 0; pass < 3; pass++) {
    const grown: number[] = [];
    for (let q = 0; q < n; q++) {
      if ((q & 2047) === 2047) yield;
      if (have[q]) continue;
      let w = 0;
      for (let s = 0; s < 6; s++) { const m = near(q, s); if (m >= 0 && have[m]) w++; }
      if (!w) continue;
      for (let f = 0; f < 6; f++) {
        acc.fill(0);
        for (let s = 0; s < 6; s++) { const m = near(q, s); if (m >= 0 && have[m]) for (let c = 0; c < 4; c++) acc[c] += out[(f * n + m) * 4 + c]; }
        for (let c = 0; c < 4; c++) out[(f * n + q) * 4 + c] = acc[c] / w;
      }
      grown.push(q);
    }
    for (const q of grown) have[q] = 1;
  }
  for (let q = 0; q < n; q++) if (!have[q]) for (let f = 0; f < 6; f++) { const o = (f * n + q) * 4; out[o] = out[o + 1] = out[o + 2] = 0; out[o + 3] = 1; }
}
