import { lib, shade, solid, type Kit, type P2, type Picture, type Surf, type V3 } from '../../kit.ts';
import type { Collider, Lamp } from '../../site.ts';
import { PRECAST_DARK, bench, bikeShelter, corral, ironFence, pergola, BRICK, BRONZE, CREAM, IRON, LIME, NAVY, ORANGE, PAVE, PAVE_GREY, PRECAST, SOIL, STEEL, arcPath, band, bed, blockBench, boulder, bush, cafeSet, coping, festoon, grass, lightPost, linkWalk, flowers, pad, perennial, pickets, pier, plant, rectPad, seatWall, trough, urn, type Palette } from './parts.ts';

type Ground = (x: number, z: number) => number;
export interface Piece { w: number; d: number; link?: boolean; sway?: number; draw(k: Kit, gy: Ground, link: number, at?: number): void; collide?: Collider[]; lamps?: Lamp[] }

function blockI(k: Kit, x: number, y: number, z: number, s: number, fill: Surf) {
  const P: P2[] = [[-0.36, -0.5], [0.36, -0.5], [0.36, -0.28], [0.16, -0.28], [0.16, 0.28], [0.36, 0.28], [0.36, 0.5], [-0.36, 0.5], [-0.36, 0.28], [-0.16, 0.28], [-0.16, -0.28], [-0.36, -0.28]];
  k.extrude(fill, P.map(([a, b]): P2 => [x + a * s, y + b * s]), z, z + 0.03);
}

export function gateway(len: number, pal: Palette): Piece {
  const apron = 0.8;
  const R = len * 1.35, half = Math.asin(len / 2 / R), cz = -R + 0.6;
  const at = (a: number, r: number): P2 => [Math.sin(a) * r, cz + Math.cos(a) * r];
  const P = (r: number, grow = 0, n = 14) => arcPath(r, cz, -half - grow, half + grow, n);
  const zFront = at(half, R - 1.2)[1];
  const white = { fg: 0xf6f4ee, font: 'serif' as const, glow: 0.5 };
  const sc = len / 8;
  const collide: Collider[] = [-0.66, 0, 0.66].map((f) => { const [x, z] = at(half * f, R); return { x, z, w: len / 3, d: f ? 1.3 : 0.6, h: 1.5 }; });
  return {
    w: len + 2.4, d: 4.6, link: true, collide, lamps: [{ at: [0, 1.2, cz + R - 2], power: 6, range: 9 }],
    draw(k, gy, link) {
      const end = link ? Math.min(zFront - apron, -2.3 - link) : zFront - apron;
      const g: Ground = (x, z) => gy(x, z) - (link ? Math.max(0, 1 - (z - end) / 1.5) * 0.05 : 0);
      const fan = (r0: number, grow: number, stop: number, side: number) => (u: number, v: number): P2 => {
        const p = at((u * 2 - 1) * (half + grow), r0), e = Math.min(1, v * 1.6), e2 = e * e * (3 - 2 * e), q = (u * 2 - 1) * (link ? 1.9 : len / 2) + (u * 2 - 1) * side;
        return [p[0] + (q - p[0]) * e2, p[1] + (stop - p[1]) * v];
      };
      pad(k, fan(R - 1.0, 0.07, end, 0.22), 12, 8, g, LIME, 0.07);
      pad(k, fan(R - 1.35, -0.02, end + 0.25, 0), 12, 8, g, PAVE, 0.085);
      for (const s of [-1, 1]) {
        const e = at(s * half, R);
        grass(k, e[0] + s * 1.1, 0, e[1] + 0.3, 0.9, pal.grass);
        for (let i = 0; i < 4; i++) flowers(k, e[0] + s * (0.95 + (i >> 1) * 0.45), 0.02, e[1] - 0.5 + (i % 2) * 0.45, 0.22, pal.bloom[(i + (s > 0 ? 1 : 0)) % 2]);
        bush(k, e[0] + s * 1.3, 0, e[1] + 1.3, 0.6, 1.2, s > 0 ? pal.accent : pal.green);
      }
      band(k, LIME, P(R), 0.5, -0.3, 0.36, 0.04);
      band(k, BRICK, P(R), 0.36, 0.36, 1.42);
      const n = Math.round(len / 1.1);
      for (let i = 0; i < n; i++) { const a0 = -half + (2 * half * i) / n; band(k, shade(LIME, 0.95 + (i % 3) * 0.04), arcPath(R, cz, a0 + 0.001, a0 + (2 * half) / n - 0.001, 2), 0.46, 1.42, 1.62); }
      const mid = at(0, R);
      k.at(mid[0], 0, mid[1], 0, () => { const c: P2[] = Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * 0.4, 1.6 + Math.sin((i / 8) * Math.PI) * 0.16]); k.extrude(LIME, c, -0.2, 0.2); });
      k.detail(() => band(k, shade(BRICK, 0.82), P(R), 0.39, 1.26, 1.42, 0.01));
      const lw = len * 0.68, sag = R - Math.sqrt(R * R - (lw / 2) ** 2), lf = mid[1] - 0.2 - sag;
      k.box(BRICK, -lw / 2 - 0.05, 0.36, lf, lw / 2 + 0.05, 1.42, mid[1] + 0.05, 0.01, 'btk');
      k.cbox(LIME, 0, -0.3, (lf + mid[1]) / 2, lw + 0.2, 0.66, sag + 0.6, 0.04);
      k.cbox(LIME, 0, 1.42, (lf + mid[1]) / 2, lw + 0.2, 0.2, sag + 0.56, 0.02, ' ');
      k.label({ text: 'UNIVERSITY of ILLINOIS', ...white }, 0, 1.07, lf - 0.01, lw, 0.5);
      k.label({ text: 'FOUNDED 1867', ...white }, 0, 0.69, lf - 0.01, lw * 0.55, 0.34);
      for (const s of [-1, 1]) {
        const a = s * (half - 0.75 / R), p = at(a, R - 0.2);
        k.at(p[0], 0, p[1], a, () => { k.cbox(solid(0x1d3a8a, { rough: 0.35 }), 0, 0.82, 0, 0.3, 0.36, 0.04, 0.01, ' '); blockI(k, 0, 1.0, -0.04, 0.27, CREAM); });
        const e = at(s * half, R);
        k.at(e[0], 0, e[1], s * half * 0.8, () => {
          pier(k, 0, 0, 0.95, 1.85);
          k.cbox(s < 0 ? solid(0x4d6a66, { metal: 0.6, rough: 0.5 }) : BRONZE, 0, 0.85, -0.49, 0.5, 0.72, 0.03, 0.01, ' ');
          k.detail(() => { for (let i = 0; i < 7; i++) k.cbox(shade(BRONZE, 1.5), 0, 0.97 + i * 0.07, -0.508, i === 6 ? 0.26 : 0.36, 0.018, 0.008, 0, 'k'); });
        });
        for (let i = 0; i < 3; i++) { const q = at((s * (1.1 + i * 1.15 * sc)) / R, R + 1.0 + (i % 2) * 0.3); bush(k, q[0], 0, q[1], 0.65 + (i % 2) * 0.15, 1.3 + i * 0.2, i === 1 ? pal.accent : pal.green); }
      }
      bush(k, 0, 0, cz + R + 1.1, 0.8, 1.5, pal.green);
      band(k, SOIL, P(R - 0.7), 0.95, -0.2, 0.2, 0.08);
      const m = Math.round(len / 0.42);
      for (let i = 0; i <= m; i++) {
        const a = -half + 0.1 + ((2 * half - 0.2) * i) / m, f = at(a, R - 0.86 + (i % 2) * 0.1), b = at(a, R - 0.45);
        flowers(k, f[0], 0.18, f[1], 0.26 + ((i * 7) % 4) * 0.015, pal.bloom[Math.floor(i / 5) % pal.bloom.length]);
        if (i % 2 === 0 && k.near) k.tuft(b[0], 0.18, b[1], 0.34, 0.24, 0x55783a);
      }
    },
  };
}

export function monument(title: string, sub: string, pal: Palette, o: { panel?: number; mark?: boolean; w?: number } = {}): Piece {
  const w = o.w ?? 3.4, panel = o.panel ?? 0x13294b, ink = 0xf4f1e8, d = 2.4;
  return {
    w: w + 2.2, d, collide: [{ w: w + 1.2, d: 0.7, h: 1.8 }], lamps: [{ at: [0, 0.8, -1.4], power: 4, range: 7 }],
    draw(k) {
      bed(k, w + 2.2, d, pal, 'formal', { tall: 0.7 });
      k.cbox(LIME, 0, -0.3, 0, w + 0.1, 0.75, 0.6, 0.03);
      k.cbox(BRICK, 0, 0.45, 0, w, 1.25, 0.46, 0.01, 'bt');
      coping(k, LIME, w, 1.7, 0.16, 0.6);
      for (const s of [-1, 1]) pier(k, s * (w / 2 + 0.28), 0, 0.62, 2.0, { cap: 'ball' });
      for (const back of [false, true]) k.at(0, 0, 0, back ? Math.PI : 0, () => {
        k.cbox(LIME, 0, 0.66, -0.23, w - 0.3, 0.9, 0.05, 0.015, 'k');
        k.cbox(solid(panel, { rough: 0.45 }), 0, 0.73, -0.255, w - 0.44, 0.76, 0.02, 0, 'k');
        const off = o.mark ? 0.3 : 0, tw = w - 0.7 - off * 2;
        if (o.mark) blockI(k, w / 2 - 0.6, 1.11, -0.29, 0.52, ORANGE);
        k.label({ text: title, fg: ink, font: 'serif', glow: 0.6 }, -off, 1.22, -0.272, tw, 0.38);
        k.label({ text: sub, fg: ink, font: 'sans', glow: 0.5 }, -off, 0.93, -0.272, tw, 0.2);
      });
    },
  };
}

export function wayfinder(head: string, rows: string): Piece {
  return {
    w: 1.1, d: 0.5, collide: [{ w: 0.9, d: 0.35, h: 2.4 }],
    draw(k) {
      k.cbox(PRECAST, 0, -0.2, 0, 1.1, 0.32, 0.5, 0.02);
      k.cbox(BRICK, 0, 0.12, 0, 0.95, 0.55, 0.36, 0.01, 'b');
      k.cbox(LIME, 0, 0.67, 0, 1.02, 0.08, 0.42, 0.015, ' ');
      k.cbox(NAVY, 0, 0.75, 0, 0.86, 1.75, 0.2, 0.02, 'b');
      k.cbox(ORANGE, 0, 2.5, 0, 0.9, 0.08, 0.24, 0.015, ' ');
      for (const b of [false, true]) {
        const z = b ? 0.105 : -0.105;
        k.label({ text: head, fg: 0xffffff, bg: 0x13294b, font: 'bold', glow: 0.5 }, 0, 2.28, z, 0.76, 0.2, b);
        k.label({ text: rows, fg: 0xffffff, bg: 0x13294b, font: 'sans', glow: 0.4 }, 0, 1.6, z, 0.76, 1.0, b);
        k.cbox(ORANGE, 0, 2.14, b ? 0.1 : -0.1, 0.7, 0.02, 0.015, 0, ' ');
      }
    },
  };
}

export function poleBanner(k: Kit, art: Picture, y: number, h: number, twin = false) {
  const w = (h * 200) / 480;
  for (const s of twin ? [1, -1] : [1]) {
    const c = s * (0.16 + w / 2);
    for (const v of [y, y + h]) k.rod(IRON, [0, v, 0], [s * (w + 0.24), v, 0], 0.016, 6);
    k.picture(art, c, y + h / 2, -0.004, w, h - 0.03);
    k.picture(art, c, y + h / 2, 0.004, w, h - 0.03, true);
    if (k.near) for (const v of [y, y + h]) k.ball(IRON, s * (w + 0.24), v, 0, 0.028, 6);
  }
  k.detail(() => { for (const v of [y, y + h]) k.cyl(IRON, 0, v - 0.04, 0, 0.11, 0.08, { seg: 10, caps: true }); });
}

export function standard(art: Picture, pal: Palette): Piece {
  return {
    w: 1.3, d: 1.3, collide: [{ w: 1.1, d: 1.1, h: 1, round: true }],
    draw(k) {
      k.lathe(PRECAST, 0, -0.2, 0, [[0.6, 0], [0.65, 0.65], [0.7, 0.67], [0.7, 0.75], [0.58, 0.75], [0.56, 0.7]], 20);
      k.cyl(SOIL, 0, 0.48, 0, 0.57, 0.04, { seg: 16 });
      for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; flowers(k, Math.cos(a) * 0.36, 0.5, Math.sin(a) * 0.36, 0.2, pal.bloom[i % 2]); }
      k.lathe(IRON, 0, 0.5, 0, [[0.13, 0], [0.12, 0.5], [0.07, 0.7], [0.055, 4.6], [0, 4.65]], 12);
      k.ball(solid(0xc8a040, { metal: 0.8, rough: 0.35 }), 0, 5.22, 0, 0.09, 10);
      poleBanner(k, art, 3.2, 1.6, true);
    },
  };
}

export function rings(color: number): Piece {
  const S = solid(color, { rough: 0.35, metal: 0.4 });
  const hoop = (k: Kit, s: Surf, r: number, t: number) => {
    const n = k.pick(40, 14);
    k.tube(s, Array.from({ length: n + 1 }, (_, i): V3 => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r, 0]), t, { seg: 10, caps: false });
  };
  return {
    w: 3.6, d: 3.6, collide: [{ w: 2.8, d: 2.8, h: 3, round: true }], lamps: [{ at: [0.8, 0.9, -2], power: 4, range: 8 }],
    draw(k) {
      k.lathe(PRECAST, 0, -0.3, 0, [[1.75, 0], [1.75, 0.7], [1.7, 0.75], [1.4, 0.75], [1.38, 0.7]], 28);
      k.cyl(SOIL, 0, 0.36, 0, 1.39, 0.03, { seg: 24 });
      k.lathe(PRECAST_DARK, 0, 0.3, 0, [[0.6, 0], [0.5, 0.7], [0, 0.7]], 20);
      k.rot(0, 2.35, 0, 0.12, 0.3, 0, () => hoop(k, S, 1.4, 0.13));
      k.rot(0, 2.35, 0, -0.5, 1.7, 0, () => hoop(k, STEEL, 1.05, 0.1));
      k.rot(0, 2.35, 0, 1.1, 0.6, 0, () => hoop(k, S, 0.75, 0.08));
      k.cyl(STEEL, 0, 0.9, 0, 0.05, 1.3, { seg: 8 });
      k.ball(solid(0xd8b25a, { rough: 0.25, metal: 1 }), 0, 2.35, 0, 0.3, 16);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        if (i % 2) k.tuft(Math.cos(a) * 1.05, 0.38, Math.sin(a) * 1.05, 0.45, 0.25, 0x62843c); else flowers(k, Math.cos(a) * 1.05, 0.38, Math.sin(a) * 1.05, 0.2, 0xeeeae0);
      }
    },
  };
}

export function fins(): Piece {
  const tones = [0x7a3f22, 0xb5652a, 0x8a4a2a, 0xc98a3a];
  return {
    w: 4, d: 1.6, collide: [{ w: 3.6, d: 0.8, h: 2.5 }],
    draw(k) {
      k.cbox(PRECAST, 0, -0.25, 0, 4, 0.5, 1.2, 0.04);
      for (let i = 0; i < 11; i++) {
        const x = -1.7 + i * 0.34, h = 1.4 + 1.8 * Math.sin((i / 10) * Math.PI) + (i % 3) * 0.15;
        k.rot(x, 0.25, Math.sin(i * 0.7) * 0.2, 0, i * 0.28, 0, () => k.cbox(solid(tones[i % 4], { rough: 0.7, metal: 0.4 }), 0, 0, 0, 0.07, h, 0.5, 0.015));
      }
      for (let i = 0; i < 9; i++) grass(k, -1.8 + i * 0.45, 0, i % 2 ? 0.75 : -0.75, 0.6 + (i % 3) * 0.15, 0x6e8a42);
    },
  };
}

export function lounge(w: number, d: number, pal: Palette, seat: number): Piece {
  const X = w / 2 - 0.3, Z = d / 2 - 0.3, H = 3.6, n = Math.max(1, Math.floor((w - 1) / 2.6));
  const lamps: Lamp[] = [{ at: [0, H - 0.4, 0], power: 6, range: 10 }];
  const collide: Collider[] = [{ w, d: 0.8, z: Z - 0.1, h: 0.8 }];
  for (let i = 0; i < n; i++) collide.push({ w: 0.9, d: 0.9, h: 0.8, x: (i - (n - 1) / 2) * 2.6, z: -0.2, round: true });
  return {
    w, d, collide, lamps, link: true, sway: X - 1.8,
    draw(k, gy, link, at = 0) {
      if (link) linkWalk(k, at, -d / 2 + 0.2, 2.6, link + 0.2, gy, PAVE_GREY);
      rectPad(k, w, d, gy, PAVE_GREY);
      const corners: P2[] = [[-X, -Z], [X, -Z], [X, Z], [-X, Z]];
      corners.forEach(([x, z], i) => {
        lightPost(k, x, z, H);
        const [a, b] = corners[(i + 1) % 4];
        festoon(k, [x, H - 0.1, z], [a, H - 0.1, b], 0.35);
      });
      festoon(k, [-X, H - 0.1, -Z], [X, H - 0.1, Z], 0.5); festoon(k, [X, H - 0.1, -Z], [-X, H - 0.1, Z], 0.5);
      for (const s of [-1, 1]) k.at((s * w) / 4, 0.05, Z - 0.15, 0, () => trough(k, w / 2 - 1, 0.65, 0.55, pal, 'prairie'));
      for (let i = 0; i < n; i++) {
        const x = (i - (n - 1) / 2) * 2.6;
        k.at(x, gy(x, -0.2) + 0.08, -0.2, i, () => cafeSet(k, seat));
      }
      for (const s of [-1, 1]) urn(k, s * (X - 0.55), gy(s * X, -Z) + 0.08, -Z + 0.5, 0.28, pal.bloom[0]);
    },
  };
}

export function nook(r: number, pal: Palette, brick: Surf = BRICK): Piece {
  const c = -0.6, A = 1.25, P = (q: number, g = 0) => arcPath(q, c, -A - g, A + g, 14);
  return {
    w: r * 2 + 1.4, d: 2 * r + 1.0, link: true,
    collide: [-0.8, 0, 0.8].map((a) => ({ x: Math.sin(a) * r, z: c + Math.cos(a) * r, w: r * 0.8, d: 1, h: 0.5 })),
    draw(k, gy, link) {
      linkWalk(k, 0, -1.1 + 0.3, 2.4, link ? r + 0.5 - 1.1 + link + 0.3 : 0, gy);
      const disc = (rad: number, o: number) => (u: number, v: number): P2 => { const a = u * Math.PI * 2, q = 0.02 + v * rad; return [Math.sin(a) * q, c + o + Math.cos(a) * q]; };
      pad(k, disc(r, 0), 28, 3, gy, PAVE, 0.095);
      pad(k, disc(1.1, 0.3), 16, 2, gy, LIME, 0.11);
      band(k, brick, P(r), 0.4, -0.3, 0.38);
      band(k, LIME, P(r), 0.52, 0.38, 0.48);
      band(k, SOIL, P(r + 0.75, 0.05), 1.05, -0.25, 0.2, 0.1);
      for (const s of [-1, 1]) pier(k, Math.sin(s * A) * r, c + Math.cos(s * A) * r, 0.6, 0.9, { cap: 'lantern', brick });
      const m = Math.round(r * 3.2);
      for (let i = 0; i <= m; i++) {
        const a = -A + (2 * A * i) / m, q = (o: number): P2 => [Math.sin(a) * o, c + Math.cos(a) * o], [x, z] = q(r + 0.85), [u, v] = q(r + 0.48);
        if (i % 3 === 1) grass(k, x, 0.18, z, 0.8, pal.grass); else bush(k, x, 0.15, z, 0.42, 0.85, i % 4 ? pal.green : pal.accent);
        if (k.near) flowers(k, u, 0.2, v, 0.16, pal.bloom[(i >> 2) % pal.bloom.length]);
      }
    },
    lamps: [{ at: [0, 1.8, c + r * 0.6], power: 3, range: 7 }],
  };
}

export function treeSeat(r: number, pal: Palette): Piece {
  return {
    w: r * 1.6, d: r * 1.6, collide: [{ w: r * 2, d: r * 2, h: 0.5, round: true }],
    draw(k) {
      k.lathe(BRICK, 0, -0.25, 0, [[r - 0.06, 0], [r - 0.06, 0.62]], 28);
      k.lathe(LIME, 0, 0.36, 0, [[r - 0.06, 0], [r + 0.03, 0.01], [r + 0.03, 0.1], [r, 0.12], [r - 0.45, 0.12], [r - 0.47, 0.1], [r - 0.47, 0.04]], 28);
      k.cyl(SOIL, 0, 0.39, 0, r - 0.46, 0.04, { seg: 24 });
      const n = Math.round(r * 7);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, q = r - 0.68;
        if (i % 4 === 0) grass(k, Math.sin(a) * (q - 0.12), 0.4, Math.cos(a) * (q - 0.12), 0.55, pal.grass);
        else flowers(k, Math.sin(a) * q, 0.4, Math.cos(a) * q, 0.2, pal.bloom[(i >> 2) % pal.bloom.length]);
      }
    },
  };
}

export function promenade(len: number, pal: Palette): Piece {
  return {
    w: len + 0.7, d: 2.4, link: true,
    collide: [{ w: len + 0.6, d: 0.6, z: -0.4, h: 0.5 }], lamps: [{ at: [0, 1.8, -0.6], power: 3, range: 8 }],
    draw(k, gy, link) {
      linkWalk(k, 0, -0.5, len - 2, link ? link + 0.7 : 0, gy);
      k.box(SOIL, -len / 2, -0.2, -0.3, len / 2, 0.28, 1.15, 0.1);
      k.at(0, 0, -0.4, 0, () => seatWall(k, len, 0.48, 0.55));
      for (const s of [-1, 1]) pier(k, (s * len) / 2, -0.4, 0.62, 1.0, { cap: 'lantern' });
      plant(k, len - 0.5, 1.3, 0.25, pal, 'mixed', 1.25, 0, 0.6);
    },
  };
}

export function outcrop(len: number, pal: Palette): Piece {
  const stone = lib('limestone', 0xb3a58c);
  return {
    w: len, d: 2.6, collide: [{ w: len * 0.8, d: 0.8, z: -0.3, h: 0.5 }],
    draw(k) {
      let x = -len / 2 + 0.3;
      while (x < len / 2 - 0.8) {
        const l = Math.min(0.9 + k.rng() * 0.9, len / 2 - x), bend = Math.pow((x / len) * 2.2, 2) * 0.4, h = 0.42 + k.rng() * 0.12;
        k.rot(x + l / 2, h / 2 - 0.15, -0.35 - bend, (k.rng() - 0.5) * 0.05, -x * 0.12 + (k.rng() - 0.5) * 0.15, (k.rng() - 0.5) * 0.04, () => k.cbox(shade(stone, 0.85 + k.rng() * 0.25), 0, -h / 2, 0, l - 0.05, h + 0.15, 0.75 + k.rng() * 0.2, 0.07));
        x += l;
      }
      k.at(0, 0, 0.65, 0, () => bed(k, len, 1.3, pal, 'prairie', { tall: 1.2 }));
      boulder(k, -len / 2 + 0.2, 0, 0.08, 0.55, stone); boulder(k, len / 2 - 0.1, 0, 0.2, 0.7, stone); boulder(k, len / 2 + 0.2, 0, -0.6, 0.3, stone);
    },
  };
}

export function screenBay(len: number, pal: Palette, end: boolean, i: number): Piece {
  return {
    w: len, d: 1.6, collide: [{ w: len, d: 0.45, z: -0.4, h: 1.2 }],
    draw(k) {
      k.at(0, 0, -0.4, 0, () => {
        k.cbox(BRICK, 0, -0.3, 0, len, 0.7, 0.34, 0.01, 'bt');
        coping(k, LIME, len, 0.4, 0.08, 0.44);
        pickets(k, -len / 2 + 0.3, len / 2 - (end ? 0.3 : 0.0), 0.48, 0.7, { spear: true });
        pier(k, -len / 2, 0, 0.55, 1.25);
        if (end) pier(k, len / 2, 0, 0.55, 1.25);
      });
      k.box(SOIL, -len / 2, -0.2, -0.2, len / 2, 0.08, 0.8, 0.04);
      plant(k, len - 0.1, 0.95, 0.08, pal, i % 3 === 1 ? 'mixed' : 'hedge', 1.05, 0, 0.32);
    },
  };
}

export const benchPad = (pal: Palette): Piece => ({
  w: 3.4, d: 1.6, link: true, collide: [{ w: 2.2, d: 0.55, z: 0.2, h: 0.5 }],
  draw(k, gy, link) {
    if (link) linkWalk(k, 0, -0.6, 2.4, link + 0.2, gy);
    rectPad(k, 3.4, 1.6, gy, PAVE);
    k.at(0, 0.08, 0.2, 0, () => blockBench(k));
    for (const s of [-1, 1]) { grass(k, s * 1.95, 0, 0.3, 0.7, pal.grass); perennial(k, s * 1.95, 0, -0.3, 0.45, pal.bloom[s > 0 ? 0 : 1]); }
  },
});

export const wallBed = (len: number, pal: Palette, brick: Surf): Piece => ({
  w: len, d: 1.6, collide: [{ w: len, d: 0.45, z: -0.55, h: 0.5 }],
  draw(k) {
    seatWall(k, len, 0.48, 0.45, brick, -0.55);
    k.box(SOIL, -len / 2 + 0.05, -0.25, -0.4, len / 2 - 0.05, 0.3, 0.75, 0.1);
    for (const s of [-1, 1]) k.at((s * (len - 0.3)) / 2, 0, 0.2, Math.PI / 2, () => k.cbox(brick, 0, -0.25, 0, 1.2, 0.6, 0.3, 0.01, 'b'));
    plant(k, len - 0.6, 1.1, 0.28, pal, 'mixed', 0.9, 0, 0.2);
  },
});

export const gardenFence = (len: number, pal: Palette, h = 1.2): Piece => ({
  w: len, d: 1.3, collide: [{ w: len, d: 0.2, z: -0.5, h }],
  draw(k) {
    k.at(0, 0, -0.5, 0, () => ironFence(k, len, h));
    k.box(SOIL, -len / 2, -0.2, -0.38, len / 2, 0.07, 0.65, 0.04);
    plant(k, len - 0.1, 0.95, 0.05, pal, 'formal', 1, 0, 0.14);
  },
});

export function arbor(pal: Palette): Piece {
  return {
    w: 6, d: 4.6, link: true, collide: [{ w: 2, d: 0.6, z: 1, h: 0.9 }, { w: 0.6, d: 0.6, x: -2.3, z: 1.5, h: 2.6 }, { w: 0.6, d: 0.6, x: 2.3, z: 1.5, h: 2.6 }],
    lamps: [{ at: [0, 2.5, 0], power: 4, range: 8 }],
    draw(k, gy, link) {
      if (link) linkWalk(k, 0, -2.1, 2.4, link + 0.2, gy);
      rectPad(k, 6, 4.6, gy, PAVE);
      pergola(k, 4.6, 3, 2.7, { stone: true });
      k.at(0, 0.08, 1, 0, () => bench(k, 2.2));
      festoon(k, [-2.3, 2.5, -1.5], [2.3, 2.5, 1.5], 0.3); festoon(k, [2.3, 2.5, -1.5], [-2.3, 2.5, 1.5], 0.3);
      for (const s of [-1, 1]) k.at(s * 2.3, 0, 0.08, Math.PI / 2, () => k.cbox(PRECAST, 0, -0.2, 0, 2.4, 0.6, 0.4, 0.03));
      plant(k, 4, 0.5, 0.05, pal, 'mixed', 0.8, 0, 1.95);
    },
  };
}

export const bikeRow = (n: number, covered: boolean, color = 0x24272a): Piece => ({
  w: n * 0.9 + 0.8, d: 2.6, link: true, collide: [{ w: n * 0.9, d: 0.9, h: 0.9 }],
  draw(k, gy, link) {
    if (link) linkWalk(k, 0, -1.1, n * 0.9, link + 0.2, gy, PAVE_GREY);
    rectPad(k, n * 0.9 + 0.8, 2.6, gy, PAVE_GREY);
    if (covered) bikeShelter(k, n); else corral(k, n, color);
  },
});

export const marker = (pal: Palette): Piece => ({
  w: 1.8, d: 1.8, collide: [{ w: 1, d: 1, h: 3 }], lamps: [{ at: [0, 3.6, 0], power: 3, range: 8 }],
  draw(k) {
    k.lathe(LIME, 0, -0.25, 0, [[1.05, 0], [1.05, 0.5], [1.02, 0.55], [0.85, 0.55], [0.85, 0.5]], 20);
    k.cyl(SOIL, 0, 0.2, 0, 0.86, 0.05, { seg: 20 });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; flowers(k, Math.cos(a) * 0.68, 0.25, Math.sin(a) * 0.68, 0.17, pal.bloom[i % 2]); }
    pier(k, 0, 0, 0.8, 2.75, { cap: 'lantern' });
    k.cbox(LIME, 0, 1.45, 0, 0.86, 0.08, 0.86, 0.01, ' ');
    for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * Math.PI) / 2, () => { k.cbox(NAVY, 0, 1.75, -0.4, 0.5, 0.72, 0.04, 0.01, ' '); blockI(k, 0, 2.11, -0.445, 0.52, ORANGE); });
  },
});
