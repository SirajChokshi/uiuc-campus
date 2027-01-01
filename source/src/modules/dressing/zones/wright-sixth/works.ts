import { paintOn, shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';
import { waymap } from './art.ts';
import { BRICK, CONC, IRON, MULCH, NAVY, PAVER, STONE, TANBRICK, WOOD, fence, festoon } from './pieces.ts';
import { UP, patch, skirt, type Heights } from './place.ts';
import { BLOOMS, annuals, spire } from './plants.ts';

const TAU = Math.PI * 2;
const WICKER = shade(WOOD, 1.3);

export function kneeWall(k: Kit, L: number, rise = 0) {
  const h = 0.62, t = 0.24;
  k.rot(0, 0, 0, 0, 0, Math.atan2(rise, L), () => {
    k.box(TANBRICK, -L / 2, -0.3, -t / 2, L / 2, h, t / 2, 0.01);
    const n = k.pick(Math.max(1, Math.round(L / 0.45)), 1);
    for (let i = 0; i < n; i++) { const a = -L / 2 - 0.02 + ((L + 0.04) * i) / n; k.box(shade(TANBRICK, k.near ? 0.95 + k.vary() * 0.2 : 1), a, h, -t / 2 - 0.025, a + (L + 0.04) / n - k.pick(0.005, 0), h + 0.09, t / 2 + 0.025, 0.012, 'b'); }
    fence(k, -L / 2 + 0.03, L / 2 - 0.03, h + 0.05, 0, 0.75);
  });
}

export function pier(k: Kit, wall: Surf = TANBRICK, h = 1.6, lit = true, half = 0.26) {
  k.box(wall, -half, -0.3, -half, half, h, half, 0.012);
  k.cbox(STONE, 0, h, 0, half * 2 + 0.1, 0.1, half * 2 + 0.1, 0.02);
  k.cbox(shade(STONE, 1.05), 0, h + 0.1, 0, half * 1.5, 0.06, half * 1.5, 0.025);
  if (!lit) return;
  const y = h + 0.16;
  k.cbox(IRON, 0, y, 0, 0.2, 0.05, 0.2, 0.01);
  k.cbox(solid(0xffd7a0, { glow: 3, rough: 0.2 }), 0, y + 0.05, 0, 0.15, 0.24, 0.15, 0, 'bt');
  k.detail(() => { for (const a of [-1, 1]) for (const b of [-1, 1]) k.cbox(IRON, a * 0.08, y + 0.05, b * 0.08, 0.02, 0.24, 0.02, 0); });
  k.cbox(IRON, 0, y + 0.29, 0, 0.26, 0.04, 0.26, 0.01);
  k.at(0, y + 0.33, 0, Math.PI / 4, () => k.cyl(IRON, 0, 0, 0, 0.16, 0.1, { top: 0.02, seg: 4 }));
}

export function gateway(k: Kit, text: string, sub: string) {
  k.at(-1.75, 0, 0, 0, () => pier(k, BRICK, 1.9, true, 0.38));
  k.box(BRICK, -1.38, -0.3, -0.22, 1.95, 1.15, 0.22, 0.012);
  k.box(shade(CONC, 0.8), -1.38, -0.3, -0.25, 1.98, 0.18, 0.25, 0.01);
  k.box(STONE, -1.38, 1.15, -0.28, 2.02, 1.25, 0.28, 0.02);
  k.box(shade(STONE, 1.2), -1.25, 0.35, -0.25, 1.8, 1.02, 0.25, 0.012, ' ');
  for (const [z, back] of [[-0.258, false], [0.258, true]] as const) {
    k.label({ text, fg: 0x1c2a44, font: 'serif' }, 0.275, 0.77, z, 2.9, 0.36, back);
    k.label({ text: sub, fg: 0xa8401a, font: 'sans' }, 0.275, 0.5, z, 2.25, 0.18, back);
  }
}

export function wayfinder(k: Kit) {
  k.cbox(CONC, 0, -0.2, 0, 1.3, 0.35, 0.6, 0.02);
  k.cbox(NAVY, 0, 0.15, 0, 1.06, 2.25, 0.16, 0.02);
  k.cbox(solid(0xd9541c, { rough: 0.4 }), 0, 2.4, 0, 1.12, 0.08, 0.22, 0.015);
  k.detail(() => { for (const s of [-1, 1]) k.cbox(IRON, s * 0.55, 0.15, 0, 0.05, 2.25, 0.2, 0.01); });
  k.label({ text: 'SIXTH & JOHN', fg: 0xffffff, font: 'bold', glow: 0.4 }, 0, 0.6, -0.085, 0.9, 0.15);
  k.label({ text: 'SIXTH & JOHN', fg: 0xffffff, font: 'bold', glow: 0.4 }, 0, 0.6, 0.085, 0.9, 0.15, true);
  k.picture(waymap, 0, 1.55, -0.086, 0.92, 1.38);
  k.picture(waymap, 0, 1.55, 0.086, 0.92, 1.38, true);
}

export function arcBed(k: Kit, r: number, dep: number, a0: number, a1: number, h: number, wall: Surf, cap: Surf, fill: (x: number, y: number, z: number, i: number, row: number) => void, seat = false) {
  const n = Math.max(4, Math.round(((a1 - a0) * r) / k.pick(0.5, 1.5)));
  const arc = (rad: number): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.cos(a) * rad, Math.sin(a) * rad]; });
  const t = 0.22, ri = r - dep / 2, ro = r + dep / 2;
  const band = (s: Surf, rad: number, half: number, y0: number, y1: number, ch = 0.015) =>
    k.sweep(s, arc(rad), ch && k.near ? [[half, y0], [half, y1 - ch], [half - ch, y1], [-half + ch, y1], [-half, y1 - ch], [-half, y0]] : [[half, y0], [half, y1], [-half, y1], [-half, y0]]);
  for (const rad of [ri + t / 2, ro - t / 2]) { band(wall, rad, t / 2, -0.3, h - 0.08, 0); band(cap, rad, t / 2 + 0.03, h - 0.08, h); }
  k.sweep(MULCH, arc(r), [[dep / 2 - t + 0.01, h - 0.07], [-(dep / 2 - t + 0.01), h - 0.07]], false);
  for (const [a, e] of [[a0, 1], [a1, -1]]) {
    k.at(Math.cos(a) * r - Math.sin(a) * e * 0.1, 0, Math.sin(a) * r + Math.cos(a) * e * 0.1, -a, () => { k.cbox(wall, 0, -0.3, 0, dep, h + 0.22, 0.24, 0.01); k.cbox(cap, 0, h - 0.08, 0, dep + 0.06, 0.085, 0.3, 0.015); });
  }
  if (seat) for (let i = 0; i < k.pick(3, 1); i++) {
    const m = k.pick(3, 1), rad = ri - 0.4 + ((i + 0.5) * 0.42) / m;
    band(shade(WOOD, 0.85 + i * 0.08), rad, 0.21 / m - 0.006, h - 0.06, h - 0.01, 0.006);
  }
  const rows = dep > 1.3 ? 2 : 1, m = Math.max(1, Math.round(((a1 - a0) * r) / k.pick(0.72, 1.0)));
  for (let j = 0; j < rows; j++) for (let i = 0; i < m; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5 + (k.vary() - 0.5) * 0.3)) / m, rad = r + (rows === 2 ? (j - 0.5) * dep * 0.38 : 0);
    fill(Math.cos(a) * rad, h - 0.08, Math.sin(a) * rad, i, j);
  }
}

export function roundel(k: Kit, r: number, at: Heights) {
  const n = k.pick(40, 16);
  const disc = (s: Surf, r0: number, r1: number, up: number, a0 = 0, a1 = TAU, m = n) => {
    for (let i = 0; i < m; i++) {
      const P = (q: number, a: number): V3 => { const x = Math.cos(a) * q, z = Math.sin(a) * q; return [x, at(x, z) + up, z]; };
      const a = a0 + ((a1 - a0) * i) / m, b = a0 + ((a1 - a0) * (i + 1)) / m;
      k.face(s, r0 > 0 ? [P(r0, a), P(r0, b), P(r1, b), P(r1, a)] : [P(0, a), P(r1, b), P(r1, a)], { toward: [0, 1, 0], soft: UP });
    }
  };
  const steps = 4;
  for (let i = 0; i < steps; i++) disc(PAVER, (r * 0.92 * i) / steps, (r * 0.92 * (i + 1)) / steps, 0);
  disc(shade(STONE, 0.78), r * 0.92, r, 0.004); disc(shade(PAVER, 0.55), r * 0.62, r * 0.67, 0.006); disc(CONC, 0, r * 0.3, 0.006);
  disc(shade(PAVER, 0.55), r * 0.3, r * 0.33, 0.006);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, L = i % 2 ? r * 0.19 : r * 0.28, w = r * 0.055;
    const P = (q: number, b: number): V3 => { const x = Math.cos(b) * q, z = Math.sin(b) * q; return [x, at(x, z) + 0.014 - (i % 2) * 0.004, z]; };
    k.face(paintOn(i % 2 ? 0x6a6f78 : 0x1f2c48), [P(0, a), P(w, a + 0.785), P(L, a)], { toward: [0, 1, 0] });
    k.face(paintOn(i % 2 ? 0x9a7a5a : 0xc0582a), [P(0, a), P(L, a), P(w, a - 0.785)], { toward: [0, 1, 0] });
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU, P = (q: number, dy: number, o: number): V3 => [Math.cos(q) * (r + o), at(Math.cos(q) * r, Math.sin(q) * r) + dy, Math.sin(q) * (r + o)];
    k.face(shade(STONE, 0.72), [P(a, -0.13, 0.3), P(b, -0.13, 0.3), P(b, 0.004, 0), P(a, 0.004, 0)], { toward: [Math.cos(a), 1, Math.sin(a)], soft: UP });
  }
}

export function terrace(k: Kit, w: number, d: number, at: Heights, o: { field?: Surf; band?: number; border?: Surf } = {}) {
  const f = o.field ?? PAVER, b = 0.2, bo = o.border ?? shade(STONE, 0.75), x = w / 2, z = d / 2;
  patch(k, bo, at, -x, -z, x, -z + b); patch(k, bo, at, -x, z - b, x, z);
  patch(k, bo, at, -x, -z + b, -x + b, z - b); patch(k, bo, at, x - b, -z + b, x, z - b);
  const n = Math.max(1, Math.round((w - 2 * b) / (o.band ?? 4))), L = (w - 2 * b) / n;
  for (let i = 0; i < n; i++) {
    const a = -x + b + i * L, e = i < n - 1 ? 0.22 : 0;
    patch(k, f, at, a, -z + b, a + L - e, z - b);
    if (e) patch(k, shade(f, 0.6), at, a + L - e, -z + b, a + L, z - b);
  }
  skirt(k, bo, at, w, d);
}

export function groundBed(k: Kit, rx: number, rz: number, at: Heights, fill: (x: number, y: number, z: number, edge: number) => void, spacing = 0.7) {
  const n = k.pick(20, 10), ph = rx * 3.1;
  const R = (a: number) => 1 + 0.1 * Math.sin(a * 3 + ph) + 0.06 * Math.sin(a * 5 + 1);
  const P = (a: number, f: number, up: number): V3 => { const x = Math.cos(a) * rx * f * R(a), z = -Math.sin(a) * rz * f * R(a); return [x, at(x, z) + up, z]; };
  const ring: [number, number][] = [[1.08, -0.1], [0.96, 0.04], [0.75, 0.1], [0.4, 0.12], [0, 0.12]];
  const g = ring.map(([f, u]) => Array.from({ length: n + 1 }, (_, i) => P((i / n) * TAU, f, u)));
  k.grid(MULCH, g);
  const sp = spacing * k.pick(1, 1.6);
  for (let x = -rx; x <= rx; x += sp) for (let z = -rz; z <= rz; z += sp) {
    const px = x + (k.vary() - 0.5) * sp * 0.6 + ((Math.round(z / sp) % 2) * sp) / 2, pz = z + (k.vary() - 0.5) * sp * 0.6, e = Math.hypot(px / rx, pz / rz);
    if (e < 0.85) fill(px, at(px, pz) + 0.07, pz, e);
  }
}

export function pergola(k: Kit, w: number, d: number, h = 3.0) {
  const zs = [-d / 2 + 0.3, d / 2 - 0.3], mids = w > 5 ? [-w / 2 + 0.3, 0, w / 2 - 0.3] : [-w / 2 + 0.3, w / 2 - 0.3];
  for (const x of mids) for (const z of zs) {
    k.cbox(CONC, x, -0.3, z, 0.36, 0.5, 0.36, 0.02);
    k.cbox(shade(WOOD, 0.8), x, 0.2, z, 0.16, h - 0.2, 0.16, 0.015);
    k.detail(() => { const s = x > 0.1 ? -1 : 1; k.beam(shade(WOOD, 0.8), [x, h - 0.6, z], [x + s * 0.6, h, z], 0.08, 0.08, 0.005); });
  }
  for (const z of zs) k.box(shade(WOOD, 0.8), -w / 2 - 0.2, h, z - 0.07, w / 2 + 0.2, h + 0.24, z + 0.07, 0.015);
  const n = Math.round(w / k.pick(0.45, 1.35));
  for (let i = 0; i <= n; i++) { const x = -w / 2 + (w * i) / n; k.box(shade(WOOD, 0.85 + k.vary() * 0.25), x - 0.03, h + 0.24, -d / 2 - 0.25, x + 0.03, h + 0.4, d / 2 + 0.25, 0.008); }
  if (k.near) for (let i = 0; i < 7; i++) { const z = -d / 2 + (d * i) / 6; k.box(shade(WOOD, 0.75), -w / 2 - 0.15, h + 0.4, z - 0.025, w / 2 + 0.15, h + 0.44, z + 0.025, 0); }
  for (let i = 0; i < 3; i++) { const z = -d / 3 + (i * d) / 3; festoon(k, [-w / 2 + 0.3, h - 0.02, z], [w / 2 - 0.3, h - 0.02, z + 0.3], 0.35, 0.7); }
}

function scooter(k: Kit, color: number) {
  const c = solid(color, { rough: 0.35, metal: 0.2 }), tyre = solid(0x1a1a1a, { rough: 0.9 });
  for (const z of [-0.45, 0.42]) {
    if (k.near) k.rod(tyre, [-0.035, 0.12, z], [0.035, 0.12, z], 0.12, 12);
  }
  k.box(c, -0.09, 0.13, -0.32, 0.09, 0.19, 0.38, 0.02, ' ');
  k.detail(() => k.box(tyre, -0.075, 0.19, -0.28, 0.075, 0.195, 0.34, 0, 'b'));
  k.beam(c, [0, 0.15, -0.38], [0, 1.15, -0.24], 0.05, 0.06, 0.01);
  k.beam(IRON, [0, 0.15, -0.3], [0, 0.13, -0.45], 0.05, 0.05, 0);
  k.box(tyre, -0.27, 1.14, -0.26, 0.27, 1.175, -0.22, 0.005, ' ');
  k.detail(() => { k.cbox(tyre, 0, 0.95, -0.33, 0.16, 0.12, 0.1, 0.01); k.rod(IRON, [0.05, 0.13, 0.0], [0.14, 0, 0.05], 0.008, 4); });
}

export function corral(k: Kit, w: number, d: number, at: Heights, n: number) {
  terrace(k, w, d, at, { field: CONC, border: shade(CONC, 0.7), band: 9 });
  const W2 = paintOn(0xe8e6de), m = 0.45, t = 0.08, x = w / 2 - m, z = d / 2 - m;
  patch(k, W2, at, -x, -z, x, -z + t, 0.01); patch(k, W2, at, -x, z - t, x, z, 0.01);
  patch(k, W2, at, -x, -z + t, -x + t, z - t, 0.01); patch(k, W2, at, x - t, -z + t, x, z - t, 0.01);
  const cols = [0x2f9e63, 0x2f9e63, 0xe8e4dc, 0x3a3d42, 0xd8642a];
  for (let i = 0; i < n; i++) {
    const px = -x + 0.4 + ((2 * x - 0.8) * i) / Math.max(1, n - 1) + (k.rng() - 0.5) * 0.2, pz = (k.rng() - 0.5) * 0.3, yaw = (k.rng() - 0.5) * 0.5, c = cols[Math.floor(k.rng() * cols.length)];
    if (k.rng() < 0.18 && i) continue;
    k.rot(px, at(px, pz), pz, 0, yaw, -0.07, () => scooter(k, c));
  }
  const sx = x + 0.2, sz = z + 0.2, sy = at(sx, sz);
  k.rod(IRON, [sx, sy - 0.1, sz], [sx, sy + 2.1, sz], 0.03, 6);
  k.cbox(NAVY, sx, sy + 1.75, sz, 0.6, 0.45, 0.07, 0.01);
  for (const b of [false, true]) k.label({ text: 'SCOOTER\nPARKING', fg: 0xffffff, font: 'bold' }, sx, sy + 1.975, sz + (b ? 0.04 : -0.04), 0.54, 0.3, b);
}

export function oldBike(k: Kit) {
  const frame = solid(0x2f6f68, { rough: 0.35, metal: 0.3 });
  const wheel = (x: number, r: number) => {
    const n = k.pick(20, 8), pts: V3[] = Array.from({ length: n + 1 }, (_, i) => [x + Math.cos((i / n) * TAU) * r, r + 0.02 + Math.sin((i / n) * TAU) * r, 0]);
    k.tube(solid(0x222222, { rough: 0.8 }), pts, 0.022, { seg: 5, caps: false });
    if (k.near) for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; k.rod(solid(0xb8b8b0, { metal: 0.8, rough: 0.3 }), [x, r + 0.02, 0], [x + Math.cos(a) * r, r + 0.02 + Math.sin(a) * r, 0], 0.004, 3); }
  };
  wheel(-0.55, 0.33); wheel(0.55, 0.33);
  const A: V3 = [-0.55, 0.35, 0], B: V3 = [-0.1, 0.32, 0], C: V3 = [-0.25, 0.82, 0], D: V3 = [0.38, 0.85, 0], F: V3 = [0.55, 0.35, 0];
  for (const [p, q] of [[A, B], [A, C], [B, C], [C, D], [B, D], [D, F], [D, [0.34, 1.02, 0]]] as [V3, V3][]) k.rod(frame, p, q, 0.02, 6);
  k.rod(IRON, [0.3, 1.02, -0.28], [0.3, 1.02, 0.28], 0.014, 5);
  k.cbox(solid(0x5a3420), -0.27, 0.88, 0, 0.24, 0.05, 0.16, 0.02);
  k.cbox(WICKER, 0.58, 0.82, 0, 0.3, 0.24, 0.38, 0.02);
  annuals(k, 0.58, 1.02, -0.08, 0.14, BLOOMS[3]); annuals(k, 0.6, 1.03, 0.1, 0.13, BLOOMS[1]);
  spire(k, 0.55, 1.0, 0, 0.4, 0.08, 0x56883a);
}
