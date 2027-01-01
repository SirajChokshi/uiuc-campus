import { mat, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Box4, Model } from '../../../modules/landmarks/site.ts';

const mortar = mat('rough', 0x8a7864);
const stones = [0x8e5232, 0x74442f, 0xa06a40, 0x6e3e30, 0xa88c68, 0x85543a, 0x5e4636, 0x94603c].map((c) => mat('rough', c));
const far = mat('rough', 0x85604a);
const siding = mat('wood', 0xdccfb4, { r: 0.8 });
const groove = mat('plain', 0xb5a88e);
const frame = mat('plain', 0x5f5a48, { r: 0.5 });
const glass = mat('glass', 0x3c464c);
const shingle = mat('slate', 0x3f352f);
const under = mat('plain', 0x2e2620);
const deck = mat('concrete', 0x5a504c);
const hatch = mat('concrete', 0x8a8078);

const H = 0.62, EAVE = 5.5, NOTCH = 7.8, TOP = 8.5, PROUD = 0.4, LIP = 0.12;
const zAt = (y: number) => PROUD + ((y - EAVE) / (TOP - EAVE)) * (LIP - PROUD);

export function chateau(key: string, id: string, ref: Box4, view: [number, number]): Model {
  return {
    key, name: 'Chateau Apartments', ref, ids: [id], match: /(?!)/, view, range: 0.7, height: TOP,
    doorStyle: { w: 1.1, h: 2.2, trim: frame, leaf: frame, lamps: false, double: false },
    build(k, s) {
      s.shell(k, k.hi ? mortar : far, TOP - 0.1, deck);
      const ring = s.poly[0];
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      k.box(under, cx - 2.5, TOP - 0.2, cz - 1.8, cx + 2.5, 10.7, cz + 1.8, 'b', hatch);

      for (const e of s.edges.slice(0, ring.length)) {
        if (e.len < 4) continue;
        const n = e.len > 20 ? 5 : 3, step = (e.len - 4.6) / (n - 1);
        const us = Array.from({ length: n }, (_, i) => 2.3 + step * i);
        const gaps: [number, number][] = [];
        let prev = 0;
        for (const u of us) { gaps.push([prev, u - H]); prev = u + H; }
        gaps.push([prev, e.len]);

        k.on(e, () => {
          const skirt = (a: number, b: number, y0: number) => {
            const ga = a <= 0 ? 1 : 0, gb = b >= e.len ? 1 : 0, za = zAt(y0);
            k.quad(shingle, [a - ga * za, y0, za], [b + gb * za, y0, za], [b + gb * LIP, TOP, LIP], [a - ga * LIP, TOP, LIP]);
            k.quad(under, [a, y0, -0.1], [b, y0, -0.1], [b + gb * za, y0, za], [a - ga * za, y0, za]);
            k.quad(under, [a - ga * LIP, TOP, LIP], [b + gb * LIP, TOP, LIP], [b, TOP - 0.08, -0.3], [a, TOP - 0.08, -0.3]);
            if (y0 < NOTCH) for (const [x, d, open] of ([[a, -1, !ga], [b, 1, !gb]] as const)) if (open) k.polyTo(shingle, [[x, y0, 0], [x, y0, za], [x, NOTCH, zAt(NOTCH)], [x, NOTCH, 0]], [d, 0, 0]);
          };
          for (const [a, b] of gaps) skirt(a, b, EAVE);

          for (const u of us) {
            skirt(u - H, u + H, NOTCH);
            const doorway = !e.clear(u, H * 2, 1.0), y0 = doorway ? 2.8 : -1;
            k.panel(siding, u - H, y0, u + H, NOTCH, k.lo ? 0.08 : 0.03);
            if (k.hi) for (let x = u - H + 0.155; x < u + H - 0.05; x += 0.155) k.panel(groove, x - 0.012, y0, x + 0.012, NOTCH, 0.04);
            for (const [y, t] of [[0.15, 1.05], [3.15, 4.45], [6.3, 7.65]]) {
              if (doorway && y < 1) continue;
              const g: Mat = k.glassFor({ glass, lit: 0.45 });
              if (k.mid) k.panel(frame, u - 0.56, y - 0.07, u + 0.56, t + 0.07, 0.06);
              k.panel(g, u - 0.48, y, u + 0.48, t, k.lo ? 0.14 : 0.08);
            }
          }
          if (!k.hi) return;
          for (const [a, b] of gaps) {
            const cols = Math.max(1, Math.round((b - a) / 0.46)), cw = (b - a) / cols;
            for (let c = 0; c < cols; c++) {
              for (let y = -0.3 - k.rnd() * 0.3; y < EAVE - 0.1;) {
                const h = Math.min(0.28 + k.rnd() * 0.34, EAVE - y), mx = a + (c + 0.5) * cw, my = y + h / 2;
                const m = stones[Math.floor(k.rnd() * stones.length)], z = 0.02 + k.rnd() * 0.03, rot = k.rnd() * 3, pts: V3[] = [];
                for (let i = 0; i < 6; i++) {
                  const t = rot + (i + k.rnd() * 0.5) * (Math.PI / 3), f = 0.92 + k.rnd() * 0.3;
                  pts.push([Math.min(b, Math.max(a, mx + Math.cos(t) * cw * 0.6 * f)), Math.min(EAVE, my + Math.sin(t) * h * 0.6 * f), z]);
                }
                if (e.clear(mx, cw, 1.0) || y > 2.8) k.poly(m, pts);
                y += h;
              }
            }
          }
        });
      }
    },
  };
}
