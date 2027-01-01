
import { Face, NO } from '../realism/brickwork-kit.ts';
import { SURF, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';

const BLACK: Surf = { s: SURF.plain, c: 0x1e1f21 };
const RIB: Surf = { s: SURF.plain, c: 0x2c2e31 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xe9e8e3 };
const LAMP: Surf = { s: SURF.lamp, c: 0xf4ecd8 };
const STEEL: Surf = { s: SURF.plain, c: 0xa9adb0 };
const PIER = 0.6, BAY = 1.6, PITCH = 2.2, LIFT = 0.33, TRANSOM = 2.4, HEAD = 6.5, RECESS = 0.3, OUT = 1.2, OVER = 0.12, RISE = 0.35;

function north(k: MassSite, w: Wall) {
  const e = w.e, f = new Face(k.m, e), g = k.mass.y0 + LIFT, lo = g + HEAD, hi = k.top + RISE, back = -RECESS + 0.005;
  f.lite = k.lod > 0; f.gr = k.gr;
  for (let i = 0; i < 3; i++) {
    const a = PIER + i * PITCH, b = a + BAY, c = (a + b) / 2;
    const h0 = a - OVER, h1 = b + OVER;
    f.paint(BLACK).slab(h0, h1, lo, hi, OUT, NO.bottom);
    f.quad([h0, k.top - 0.1, 0], [h1, k.top - 0.1, 0], [h1, hi, 0], [h0, hi, 0], 0, 0, -1, 0.9);
    f.paint(SOFFIT).quad([h0, lo, back], [h1, lo, back], [h1, lo, OUT], [h0, lo, OUT], 0, -1, 0, 0.85, 1);
    if (k.lod === 2) continue;
    f.paint(BLACK);
    const t = 0.09, d = back + 0.06;
    f.slab(a, a + t, g - 0.3, lo, d, NO.left | NO.top | NO.bottom, back);
    f.slab(b - t, b, g - 0.3, lo, d, NO.right | NO.top | NO.bottom, back);
    f.slab(a + t, b - t, g - 0.3, g + 0.1, d, NO.left | NO.right | NO.bottom, back);
    f.slab(a + t, b - t, g + TRANSOM - 0.14, g + TRANSOM + 0.08, d, NO.left | NO.right, back);
    f.slab(a + t, b - t, lo - 0.14, lo, d, NO.left | NO.right | NO.top, back);
    if (k.lod) continue;
    const m = (OUT + back) / 2, r = 0.11;
    f.paint(LAMP).quad([c - r, lo - 0.01, m - r], [c + r, lo - 0.01, m - r], [c + r, lo - 0.01, m + r], [c - r, lo - 0.01, m + r], 0, -1, 0);
    f.paint(RIB);
    const n = 16, st = (h1 - h0) / n;
    for (let j = 0; j < n; j++) f.slab(h0 + j * st + 0.03, h0 + j * st + 0.075, lo + 0.01, hi - 0.01, OUT + 0.025, NO.top | NO.bottom, OUT);
    const ns = 10, so = OUT / ns;
    for (let j = 0; j < ns; j++) {
      const o0 = j * so + 0.03, o1 = o0 + 0.045;
      for (const [s, dir] of [[h0 - 0.015, -1], [h1 + 0.015, 1]]) f.quad([s, lo + 0.01, o0], [s, lo + 0.01, o1], [s, hi - 0.01, o1], [s, hi - 0.01, o0], dir, 0, 0);
    }
    if (i === 1) {
      f.paint(BLACK);
      const p = c - 0.52, q = c + 0.52, top = g + TRANSOM - 0.14;
      f.slab(p, p + 0.1, g + 0.1, top, d + 0.01, NO.top | NO.bottom, back);
      f.slab(q - 0.1, q, g + 0.1, top, d + 0.01, NO.top | NO.bottom, back);
      f.slab(p + 0.1, q - 0.1, g + 0.1, g + 0.3, d + 0.01, NO.left | NO.right | NO.bottom, back);
      f.paint(STEEL).slab(q - 0.2, q - 0.17, g + 0.9, g + 1.4, d + 0.08, 0, d);
    }
  }
  if (k.lod < 2) f.paint(BLACK).slab(0, e.len, k.top - 0.1, k.top + 0.03, 0.04);
}

const NW: XZ = [-1017.6, -968.2], NE: XZ = [-1010.4, -968.1], SW: XZ = [-1031, -925.5], SE: XZ = [-1024.4, -923.2];
const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function membrane(k: MassSite, t0: number, t1: number) {
  const y = k.detail.roof.eave + 0.03, P = (t: number, u: number): P3 => { const [x, z] = mix(mix(NW, SW, t), mix(NE, SE, t), u); return [x, y, z]; };
  k.m.paint({ s: SURF.membrane, c: 0x3a3a3e }).faceTo([P(t0, 0.07), P(t0, 0.93), P(t1, 0.93), P(t1, 0.07)], 0, 1, 0);
}

export default {
  id: 'osm:way/245340139', keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    const w = k.detail.walls.find((v) => v.side === 'N' && !v.ring);
    if (w) north(k, w);
    membrane(k, 0.012, 0.13); membrane(k, 0.67, 0.988);
  },
} satisfies Site;
