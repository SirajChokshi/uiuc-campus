import { SURF, type P3 } from '../mesh.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { paint, tone, type Ink, type Pen } from './pen.ts';

export const enamel = (c: number): Ink => ({ c, s: SURF.plain, fin: FIN.enamel });
export const zinc = (c = 0xa4a8ab): Ink => ({ c, s: SURF.metal, fin: FIN.zinc });
export const hollow = (c = 0x24262a): Ink => ({ c, s: SURF.plain, fin: FIN.hollow });
export const coil = (c = 0x6c6e6a): Ink => ({ c, s: SURF.plain, fin: FIN.coil });
const grey = enamel(0x9a9c9e), steel = zinc(), iron = paint(0x2c2d2f), white = paint(0xeeede8), black = paint(0x18191b);

export function camera(f: Pen, s: number, y: number, o = 0) {
  if (!f.near) return;
  f.relief(white, s - 0.07, s + 0.07, y - 0.08, y + 0.08, o, o + 0.05);
  f.tube(white, [[s, y, o + 0.04], [s, y, o + 0.16], [s, y - 0.04, o + 0.22]], 0.022, 5);
  f.tube(white, [[s, y - 0.03, o + 0.18], [s, y - 0.14, o + 0.46]], 0.055, 8);
  f.quad(black, Array.from({ length: 8 }, (_, i): P3 => [s + 0.055 * Math.cos(i * 0.785), y - 0.14 + 0.05 * Math.sin(i * 0.785), o + 0.465 + 0.02 * Math.sin(i * 0.785)]), [0, -0.4, 1]);
  if (f.close) f.cheek(white, [[o + 0.18, y + 0.03], [o + 0.5, y - 0.095], [o + 0.5, y - 0.08], [o + 0.18, y + 0.045]], s - 0.065, s + 0.065);
}

export function bollard(f: Pen, s: number, o: number, y = f.ground(s, o)) {
  const yellow = paint(0xd8a81c);
  f.solid(s - 0.08, s + 0.08, y, y + 1.1, o - 0.08, o + 0.08);
  if (f.near) f.lathe(yellow, s, o, [[0.075, y - 0.2], [0.075, y + 1.02], [0.06, y + 1.08], [0, y + 1.1]], 10);
  else f.cyl(yellow, s, o, y - 0.2, y + 1.1, 0.075, 0.075, 6);
}

export function downspout(f: Pen, s: number, head: number, ink: Ink) {
  const g = f.ground(s, 0.3);
  f.relief(ink, s - 0.06, s + 0.06, g + 0.3, head - 0.3, 0.04, 0.14);
  f.k.ex.roof?.feet?.push(f.p(s, g, 0.1));
  if (!f.near) return;
  f.relief(ink, s - 0.17, s + 0.17, head - 0.22, head + 0.1, 0, 0.26);
  f.relief(tone(ink, 0.92), s - 0.19, s + 0.19, head + 0.1, head + 0.13, 0, 0.28);
  f.quad(ink, [[s - 0.17, head - 0.22, 0.26], [s + 0.17, head - 0.22, 0.26], [s + 0.06, head - 0.36, 0.14], [s - 0.06, head - 0.36, 0.14]], [0, -1, 1], 0.85);
  for (const k of [-1, 1]) f.quad(ink, [[s + k * 0.17, head - 0.22, 0], [s + k * 0.17, head - 0.22, 0.26], [s + k * 0.06, head - 0.36, 0.14], [s + k * 0.06, head - 0.36, 0.04]], [k, -1, 0], 0.85);
  f.cheek(ink, [[0.04, g + 0.32], [0.14, g + 0.32], [0.36, g + 0.16], [0.3, g + 0.07], [0.04, g + 0.2]], s - 0.06, s + 0.06);
  for (let y = g + 1.2; y < head - 0.6; y += 1.6) f.relief(tone(ink, 0.85), s - 0.08, s + 0.08, y, y + 0.04, 0, 0.15);
  f.slab(paint(0xa8a49b, SURF.concrete), s - 0.18, s + 0.18, g - 0.2, g + 0.05, 0.15, 0.8, 1);
}

export function louvre(f: Pen, s: number, y: number, w: number, h: number, ink: Ink = enamel(0xb4b5b0)) {
  const a = s - w / 2, b = s + w / 2, y0 = y - h / 2, y1 = y + h / 2, t = 0.05;
  if (!f.near) { f.face(paint(0x8e908c, SURF.louver), a, b, y0, y1, 0.03); return; }
  f.face(hollow(), a, b, y0, y1, 0.012);
  f.relief(ink, a - t, a, y0 - t, y1 + t, 0, 0.07); f.relief(ink, b, b + t, y0 - t, y1 + t, 0, 0.07);
  f.relief(ink, a, b, y1, y1 + t, 0, 0.08); f.relief(ink, a, b, y0 - t, y0, 0, 0.08);
  const n = Math.max(3, Math.round(h / (f.close ? 0.08 : 0.12))), st = h / n;
  for (let i = 0; i < n; i++) {
    const v = y0 + i * st;
    f.quad(ink, [[a, v + 0.01, 0.06], [b, v + 0.01, 0.06], [b, v + st, 0.015], [a, v + st, 0.015]], [0, 1, 1], [1, 1, 0.8, 0.8]);
  }
}

export function hood(f: Pen, s: number, y: number, w = 0.4) {
  if (!f.near) return;
  f.cheek(steel, [[0, y - w / 2], [w * 0.6, y - w / 2], [w * 0.5, y], [0, y + w / 2]], s - w / 2, s + w / 2);
  f.flat(hollow(), s - w / 2 + 0.03, s + w / 2 - 0.03, 0.03, w * 0.55, y - w / 2 - 0.005, -1);
}

export function roundVent(f: Pen, s: number, y: number, r = 0.2) {
  if (!f.near) return;
  f.tube(steel, [[s, y, 0], [s, y, 0.12]], r, 12);
  f.disc(hollow(), s, y, r * 0.8, 0.125, 12);
  f.disc(tone(steel, 0.9), s, y, r * 0.45, 0.14, 10);
}

export function conduit(f: Pen, pts: [number, number][], count = 1, r = 0.022) {
  if (!f.near) return;
  for (let i = 0; i < count; i++) {
    const d = i * r * 3.2;
    f.tube(steel, pts.map(([s, y]): P3 => [s + d, y - d, r + 0.012]), r, 5);
    if (f.close) for (let j = 1; j < pts.length; j++) {
      const [a, b] = pts[j - 1], [c, e] = pts[j], s = (a + c) / 2 + d, y = (b + e) / 2 - d;
      f.relief(tone(steel, 0.8), s - 0.035, s + 0.035, y - 0.035, y + 0.035, 0, 2 * r + 0.018);
    }
  }
}

export function meters(f: Pen, s: number, y: number, count: number) {
  if (!f.near) return;
  const pitch = 0.42, w = (count * pitch) / 2;
  f.relief(grey, s - w, s + w, y - 0.55, y - 0.3, 0, 0.16);
  f.tube(steel, [[s, y - 0.55, 0.08], [s, -0.2, 0.08]], 0.04, 6);
  for (let i = 0; i < count; i++) {
    const c = s - w + pitch * (i + 0.5);
    f.relief(tone(grey, 0.95), c - 0.15, c + 0.15, y - 0.3, y + 0.2, 0, 0.12);
    f.tube(paint(0x6f7678), [[c, y, 0.12], [c, y, 0.24]], 0.1, 10);
    f.disc(paint(0xb9c2c4), c, y, 0.1, 0.242, 10);
    if (f.close) f.face(iron, c - 0.05, c + 0.05, y, y + 0.04, 0.248);
  }
}

export function gasMeter(f: Pen, s: number, y: number) {
  if (!f.near) return;
  const body = enamel(0x8d8f8a);
  f.slab(body, s - 0.18, s + 0.18, y - 0.22, y + 0.2, 0.15, 0.4);
  f.face(white, s - 0.1, s + 0.1, y + 0.02, y + 0.12, 0.405);
  f.tube(steel, [[s - 0.1, y + 0.2, 0.27], [s - 0.1, y + 0.45, 0.27], [s - 0.45, y + 0.45, 0.27], [s - 0.45, -0.2, 0.27]], 0.025);
  f.tube(steel, [[s + 0.1, y + 0.2, 0.27], [s + 0.1, y + 0.5, 0.27], [s + 0.1, y + 0.5, 0]], 0.025);
  f.tube(body, [[s - 0.45, y + 0.05, 0.27], [s - 0.45, y + 0.05, 0.4]], 0.11, 10);
  f.disc(body, s - 0.45, y + 0.05, 0.11, 0.402, 10);
  f.relief(paint(0xc8a020), s - 0.5, s - 0.4, y - 0.35, y - 0.3, 0.28, 0.32);
}

export function canopy(f: Pen, a: number, b: number, y: number, depth: number, thick: number, ink: Ink, under: Ink, lamp?: Ink) {
  f.slab(ink, a, b, y, y + thick, 0, depth, 2);
  f.flat(under, a, b, 0, depth, y - 0.004, -1);
  if (!f.near) return;
  f.slab(tone(ink, 0.94), a - 0.015, b + 0.015, y + thick - 0.03, y + thick + 0.01, 0, depth + 0.015, 1);
  for (const s of [a + 0.3, b - 0.3]) {
    f.beam(steel, [s, y + thick, depth - 0.15], [s, y + thick + 0.7, 0.02], 0.025);
    f.relief(steel, s - 0.06, s + 0.06, y + thick + 0.62, y + thick + 0.8, 0, 0.03);
  }
  if (lamp) for (const t of [0.3, 0.7]) {
    const s = a + (b - a) * t, o = depth / 2;
    const ring = (r: number, h: number) => Array.from({ length: 10 }, (_, i): P3 => [s + r * Math.cos(i * 0.6283), h, o + r * Math.sin(i * 0.6283)]);
    f.quad(steel, ring(0.13, y - 0.01), [0, -1, 0]);
    f.quad(lamp, ring(0.1, y - 0.016), [0, -1, 0]);
  }
}
