import { at, M, MeshBuilder, solid, type Mat } from './mesh.ts';

export type WheelStyle = 'alloy' | 'sport' | 'steel' | 'truck' | 'suv' | 'bike' | 'scooter';

export function wheel(style: WheelStyle, r: number, w: number, lod: number, accent: Mat = M.paint) {
  const b = new MeshBuilder(lod), h = w / 2, seg = [28, 14, 8][lod];
  if (style === 'bike' || style === 'scooter') {
    const tr = style === 'bike' ? 0.028 : 0.04, rr = r - tr * 1.7;
    const prof: [number, number][] = lod === 2 ? [[-tr, rr], [0, r], [tr, rr]] : [[-tr * 0.6, rr], [-tr, r - tr], [-tr * 0.6, r - tr * 0.25], [0, r], [tr * 0.6, r - tr * 0.25], [tr, r - tr], [tr * 0.6, rr]];
    b.lathe(prof, M.rubber, seg);
    b.lathe([[tr * 0.6, rr], [tr * 0.5, rr - 0.025], [-tr * 0.5, rr - 0.025], [-tr * 0.6, rr]], accent, seg);
    const hub = style === 'bike' ? 0.06 : 0.07;
    b.lathe([[-0.05, 0.001], [-0.05, hub], [0.05, hub], [0.05, 0.001]], M.gunmetal, lod ? 6 : 12);
    if (lod < 2) {
      const n = style === 'bike' ? (lod ? 6 : 16) : 5;
      for (let i = 0; i < n; i++) b.with(at(0, 0, 0, (i / n) * Math.PI * 2), () => {
        if (style === 'bike') b.tube([[i % 2 ? 0.03 : -0.03, hub * 0.8, 0], [0, rr - 0.02, 0.03]], lod ? 0.008 : 0.004, M.steel, 3, false);
        else b.box(0, (hub + rr) / 2, 0, 0.03, rr - hub, 0.035, accent);
      });
    }
    return b;
  }
  const rimK = { alloy: 0.68, sport: 0.74, steel: 0.62, truck: 0.6, suv: 0.68 }[style], rr = r * rimK;
  const rim = style === 'steel' ? solid(0x1c1d20, 0.4, 0.6, 0.3) : style === 'sport' ? M.gunmetal : style === 'truck' ? M.chrome : M.alloy;
  if (lod === 2) {
    b.lathe([[-h, rr], [-h, r], [h, r], [h, rr]], M.rubber, seg);
    b.lathe([[h, rr], [h - 0.02, 0.001]], rim, seg);
    return b;
  }
  const sh = Math.min(0.04, w * 0.18);
  b.lathe(lod ? [[-h, rr], [-h, r], [h, r], [h, rr]] : [[-h + 0.01, rr], [-h - 0.005, lerpR(rr, r, 0.5)], [-h, r - sh], [-h + sh, r], [h - sh, r], [h, r - sh], [h + 0.005, lerpR(rr, r, 0.5)], [h - 0.01, rr]], M.rubber, seg);
  b.lathe([[h - 0.01, rr], [h, rr - 0.012], [h - 0.02, rr - 0.02]], rim, seg);
  b.lathe([[h - 0.02, rr - 0.02], [-h + 0.02, rr - 0.025]], M.gunmetal, seg);
  b.lathe([[-h + 0.03, rr], [-h + 0.03, 0.001]], M.under, seg);
  const face = h - 0.035;
  if (style === 'truck' || style === 'steel') {
    const dish = style === 'truck' ? 0.07 : 0.02;
    b.lathe([[face, rr - 0.015], [face - dish, rr * 0.72], [face - dish, rr * 0.45], [face - dish + 0.05, rr * 0.3], [face - dish + 0.06, 0.001]], rim, seg);
    if (lod === 0) for (let i = 0; i < 8; i++) b.with(at(0, 0, 0, (i / 8) * Math.PI * 2), () => {
      b.box(face - dish + 0.004, rr * 0.6, 0, 0.01, rr * 0.14, rr * 0.2, M.under);
      b.box(face - dish + 0.02, rr * 0.4, 0, 0.03, 0.025, 0.025, M.chrome);
    });
    return b;
  }
  b.lathe([[0.0, rr * 0.82], [0.0, rr * 0.3]], M.disc, seg);
  if (lod === 0) b.with(at(0, 0, 0, 0.8), () => b.box(0.01, rr * 0.7, 0, 0.07, rr * 0.28, rr * 0.6, style === 'sport' ? solid(0xc01818, 0.3) : M.gunmetal, 0.015));
  const n = style === 'sport' ? 5 : style === 'suv' ? 6 : 5;
  for (let i = 0; i < n; i++) for (const o of style === 'suv' || lod ? [0] : [-0.13, 0.13]) {
    b.with(at(0, 0, 0, (i / n) * Math.PI * 2 + o), () => {
      const sw = style === 'suv' || lod ? rr * 0.3 : rr * 0.12;
      b.with(at(face - 0.01, rr * 0.6, 0, 0, 0, -0.12), () => b.box(0, 0, 0, 0.03, rr * 0.78, sw, rim));
    });
  }
  b.lathe([[face - 0.04, rr * 0.3], [face - 0.01, rr * 0.28], [face, rr * 0.12], [face + 0.005, 0.001]], (i) => (i === 2 ? M.gloss : rim), lod ? 8 : 14);
  return b;
}
const lerpR = (a: number, b: number, t: number) => a + (b - a) * t;
