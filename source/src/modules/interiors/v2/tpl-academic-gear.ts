import type { Item } from '../furnish.ts';
import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';
import type { Bit } from './tpl-academic-fit.ts';

type V = [number, number, number];
const GEAR = {
  reagents: [1.5, 0.75, 0.28, 1.45],
  freezer: [0.9, 1.98, 0.9, 0],
  biosafety: [1.5, 2.25, 0.8, 0],
  cylinders: [0.9, 1.6, 0.35, 0],
  analyzer: [0.6, 0.5, 0.5, 'top'],
  soundbooth: [2.0, 2.3, 1.9, 0],
  foam: [1.2, 1.2, 0.12, 1.0],
  tunnel: [8, 2.4, 2.2, 0],
  chamber: [1.4, 2.1, 0.9, 0],
  column: [1.3, 2.1, 1.1, 0],
  magnet: [1.6, 2.4, 1.6, 0],
  optics: [2.4, 0.9, 1.2, 0],
  tray: [0.6, 0.1, 0.4, 'top'],
  tanks: [1.8, 1.8, 0.6, 0],
  tape: [3, 0.01, 2.4, 0],
  wedges: [1.2, 1.2, 0.45, 0.6],
  nozzle: [1.8, 1.6, 0.8, 0],
  furnace: [0.6, 0.6, 0.55, 'top'],
  polisher: [0.7, 0.4, 0.5, 'top'],
  kiln: [1.4, 1.9, 0.9, 0],
  robot: [0.5, 0.7, 0.5, 'top'],
  rover: [0.9, 0.8, 1.1, 0],
  beamline: [6, 2.0, 1.4, 0],
  sacks: [1.2, 0.82, 1.0, 0],
  seedrack: [1.8, 1.95, 0.5, 0],
  samples: [0.66, 0.2, 0.36, 'top'],
  balance: [0.24, 0.13, 0.3, 'top'],
  seedlings: [0.6, 0.22, 0.34, 'top'],
  dryer: [1.1, 1.7, 0.8, 0],
  grinder: [1.5, 1.97, 0.95, 0],
  silo: [1.2, 2.3, 1.2, 0],
  mixer: [2.0, 1.6, 0.85, 0],
  vat: [1.3, 1.7, 1.1, 0],
  trayrack: [0.6, 1.75, 0.75, 0],
  taste: [1.0, 1.7, 0.9, 0],
  vacuum: [1.5, 2.0, 1.0, 0],
  cores: [1.0, 0.11, 0.4, 'top'],
  paper: [1.2, 0.9, 0.02, 1.2],
  sketch: [2.4, 1.2, 0.04, 1.0],
  toploader: [1.1, 1.25, 1.0, 0],
  firebrick: [1.5, 1.9, 1.2, 0],
  ware: [0.8, 0.3, 0.4, 'top'],
  warerack: [1.6, 1.9, 0.5, 0],
  faceout: [1.6, 1.25, 0.4, 0],
  bookbin: [1.8, 1.1, 0.7, 0],
  storyrug: [5, 0.02, 5, 0],
  cushion: [0.55, 0.32, 0.55, 0],
  blocks: [1.2, 0.5, 1.0, 0],
  mural: [3.4, 1.5, 0.03, 1.5],
} satisfies Record<string, [number, number, number, number | 'top']>;
export type Gear = keyof typeof GEAR;
const MARK = 'labgear:';
export const isGear = (k: string): k is Gear => Object.hasOwn(GEAR, k);
export const drawnGear = (it: { src?: string }) => !!it.src?.startsWith(MARK);

export function gear(k: Gear, w?: number): Bit {
  const [w0, h, d, at] = GEAR[k] as [number, number, number, number | 'top'];
  return { kind: 'custom', src: MARK + k, w: w ?? w0, h, d, y: at === 'top' ? 0 : at, solid: at === 0 && h > 0.3, top: h };
}

const COVERS = [0xc85a48, 0xe0aa48, 0x4a84b4, 0x5c9a64, 0xd8804a, 0x8668a4, 0x4a9c98, 0xd48498], BIRCH = 0xd8b888;
const STEEL = 0xb4b8bc, DARK = 0x2a2c30, WHITE = 0xe4e5e2, CASE = 0xc9ccc8, EPOXY = 0x25272a, OAK = 0x8a6444;
const mix = (a: number, b: number) => Math.imul(a * 131 + b * 17 + 7, 0x9e3779b1) >>> 9;
const pick = (l: number[], i: number) => l[i % l.length];

function tube(M: Mesher, m: Mat, c: number, x0: number, x1: number, y: number, z: number, r0: number, r1 = r0, seg = 20, caps = true) {
  const b = M.buf(m), C = rgb(c), n0 = b.n, sl = (r0 - r1) / (x1 - x0 || 1), l = Math.hypot(1, sl);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    M.vert(b, x0, y + ca * r0, z + sa * r0, sl / l, ca / l, sa / l, x0, a * r0, C);
    M.vert(b, x1, y + ca * r1, z + sa * r1, sl / l, ca / l, sa / l, x1, a * r0, C);
    if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q - 1, q, q + 1); }
  }
  if (!caps) return;
  for (const [x, r, s] of [[x0, r0, -1], [x1, r1, 1]]) {
    const c0 = M.vert(b, x, y, z, s, 0, 0, 0, 0, C);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, u = Math.cos(a) * r, v = Math.sin(a) * r;
      M.vert(b, x, y + u, z + v, s, 0, 0, u, v, C);
      if (i) { if (s > 0) b.idx.push(c0, c0 + i, c0 + i + 1); else b.idx.push(c0, c0 + i + 1, c0 + i); }
    }
  }
}

export function drawGear(M: Mesher, items: Item[], rooms: { has(i: number): boolean }, fine: boolean) {
  for (const it of items) {
    if (!drawnGear(it) || !rooms.has(it.room)) continue;
    const what = it.src!.slice(MARK.length);
    if (!isGear(what)) continue;
    M.place(it.x, it.y, it.z, it.yaw);
    draw(M, what, { ...it, tint: (it.tint + Math.round(it.x * 3 + it.z * 7)) & 1023 }, fine);
  }
  M.place();
}

function draw(M: Mesher, what: Gear, it: Item, fine: boolean) {
  const { w, h, d, tint: t } = it, hw = w / 2, hd = d / 2;
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, y < 0.01 ? 'b' : '');
  const S = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number, r = 0.03) => (fine ? M.soft(m, c, x, y, z, bw, bh, bd, r) : B(m, c, x, y, z, bw, bh, bd));
  const C = (m: Mat, c: number, x: number, y: number, z: number, r: number, ch: number, r1 = r, n = 12) => M.cyl(m, c, x, y, z, r, ch, r1, fine ? n : 6);
  const F = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0]);
  const T = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fd: number) => M.quad(m, c, [x - fw / 2, y, z + fd / 2], [fw, 0, 0], [0, 0, -fd]);
  const R = (m: Mat, c: number, a: V, b: V, th = 0.03) => M.rod(m, c, a, b, th);
  const legs = (lh: number, th = 0.05, c = DARK, ins = 0.05) => { for (const i of [-1, 1]) for (const j of [-1, 1]) B('metal', c, i * (hw - ins - th / 2), 0, j * (hd - ins - th / 2), th, lh, th); };
  const doors = (y0: number, y1: number, z: number, c: number, n: number, drawers = false) => {
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      const x = -hw + (i + 0.5) * cw;
      if (drawers && i === 0) for (let k = 0; k < 4; k++) {
        const dh = (y1 - y0) / 4;
        B('paint', c, x, y0 + k * dh + 0.008, z, cw - 0.016, dh - 0.016, 0.02);
        if (fine) B('metal', STEEL, x, y0 + (k + 0.6) * dh, z - 0.02, 0.14, 0.015, 0.02);
      } else {
        B('paint', c, x, y0 + 0.008, z, cw - 0.016, y1 - y0 - 0.016, 0.02);
        if (fine) B('metal', STEEL, x + (i % 2 ? -1 : 1) * (cw / 2 - 0.06), y1 - 0.2, z - 0.02, 0.015, 0.13, 0.02);
      }
    }
  };
  const bottles = (y: number, z: number, span: number, k: number) => {
    const n = Math.floor(span / (fine ? 0.13 : 0.4));
    for (let i = 0; i < n; i++) {
      const q = mix(t + k, i), x = -span / 2 + ((i + 0.5) / n) * span;
      if (q % 7 === 0) continue;
      const c = pick([0x7a4a1c, 0x7a4a1c, 0xdfe3e0, 0x9fb8c4, 0xc8b070, 0x5a7a9a], q >> 3), bh = 0.13 + ((q >> 6) % 4) * 0.03, r = 0.035 + ((q >> 9) % 3) * 0.008;
      C('gloss', c, x, y, z, r, bh, r, 8); C('gloss', c, x, y + bh, z, r, 0.03, r * 0.5, 8); C('paint', pick([0x2a4a8a, 0xe0e0e0, 0x202020], q >> 4), x, y + bh + 0.03, z, r * 0.55, 0.025, r * 0.55, 6);
      if (fine) F('paint', 0xf0eee6, x, y + 0.03, z - r - 0.002, r * 1.3, bh * 0.5);
    }
  };

  switch (what) {
    case 'reagents':
      for (const s of [-1, 1]) B('metal', 0x8a8e92, s * (hw - 0.1), 0, hd - 0.015, 0.03, h, 0.03);
      for (let k = 0; k < 2; k++) { B('paint', WHITE, 0, k * 0.4, 0, w, 0.025, d); bottles(k * 0.4 + 0.025, 0, w - 0.1, k + 5); }
      break;
    case 'freezer':
      S('paint', WHITE, 0, 0.08, 0.03, w, h - 0.08, d - 0.06);
      S('paint', 0xd6d8d6, 0, 0.4, -hd + 0.05, w - 0.04, h - 0.62, 0.08, 0.02);
      F('paint', DARK, 0, 0.12, -hd + 0.055, w - 0.16, 0.22);
      if (fine) for (let i = 0; i < 6; i++) F('metal', 0x777b80, 0, 0.14 + i * 0.035, -hd + 0.05, w - 0.2, 0.012);
      F('gloss', 0x3a5a80, 0, h - 0.2, -hd + 0.055, w - 0.1, 0.14);
      F('glow', 0x3aa860, -0.15, h - 0.16, -hd + 0.05, 0.16, 0.06);
      B('metal', STEEL, hw - 0.1, 1.0, -hd - 0.02, 0.04, 0.4, 0.06);
      F('paint', 0xf4f2ea, -0.1, 1.2, -hd + 0.005, 0.22, 0.28);
      B('paint', 0x3a5a80, 0, h - 0.2, 0.03, w + 0.008, 0.14, d - 0.14);
      for (const s of [-1, 1]) for (let i = 0; i < (fine ? 6 : 1); i++) B('paint', 0x55585c, s * hw, 0.2 + i * 0.05, 0.03, 0.008, fine ? 0.02 : 0.25, d - 0.4);
      break;
    case 'biosafety': {
      legs(0.75, 0.06, 0x6a6e74);
      B('metal', STEEL, 0, 0.75, 0, w, 0.06, d);
      B('paint', WHITE, 0, 0.81, hd - 0.06, w, 0.75, 0.12);
      F('metal', 0xc8ccd0, 0, 0.82, hd - 0.125, w - 0.16, 0.72);
      for (const s of [-1, 1]) B('paint', WHITE, s * (hw - 0.04), 0.81, 0, 0.08, 0.75, d);
      S('paint', WHITE, 0, 1.56, 0, w, h - 1.56, d);
      F('paint', 0x3d6a9a, 0, 1.6, -hd - 0.004, w - 0.1, 0.16);
      F('glow', 0x50b080, hw - 0.3, 1.64, -hd - 0.008, 0.14, 0.07);
      F('glass', 0xc0d0d8, 0, 1.05, -hd + 0.03, w - 0.16, 0.51);
      B('metal', STEEL, 0, 1.03, -hd + 0.03, w - 0.16, 0.03, 0.03);
      M.quad('glow', 0x9a9c9c, [-hw + 0.15, 1.555, -0.1], [w - 0.3, 0, 0], [0, 0, 0.08]);
      if (fine) { C('gloss', 0xc86a6a, -0.3, 0.81, 0.1, 0.05, 0.16); B('gloss', 0x4a78b8, 0.3, 0.81, 0.05, 0.14, 0.08, 0.1); B('gloss', WHITE, 0.05, 0.81, 0.15, 0.2, 0.25, 0.08); }
      break;
    }
    case 'cylinders':
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.3, c = pick([0x3a6a48, 0x6a6e74, 0x8a3a2a, 0x2f4f7a, 0xb08a30], t + i), top = h - (i % 2) * 0.1;
        C('gloss', c, x, 0, 0, 0.12, top - 0.3); M.ball('gloss', c, x, top - 0.3, 0, 0.12, 0.1, 0.12, 10);
        C('metal', 0xb09a50, x, top - 0.22, 0, 0.025, 0.14, 0.025, 6); C('metal', STEEL, x + 0.06, top - 0.14, 0, 0.04, 0.03, 0.04, 8);
      }
      B('metal', DARK, 0, 1.0, hd - 0.02, w, 0.06, 0.03); B('metal', 0x777777, 0, 1.02, -0.13, w, 0.02, 0.01);
      break;
    case 'analyzer':
      for (let i = 0; i < 3; i++) {
        S('gloss', i % 2 ? 0xd8dad8 : WHITE, 0, i * 0.12, 0, w, 0.115, d, 0.015);
        F('gloss', 0x3a4a5a, -w * 0.1, i * 0.12 + 0.02, -hd - 0.003, w * 0.6, 0.075);
        F('glow', 0x40a070, w * 0.35, i * 0.12 + 0.05, -hd - 0.003, 0.03, 0.02);
      }
      for (let i = 0; i < 3; i++) { C('gloss', i ? 0xc8d4d8 : 0x7a4a1c, (i - 1) * 0.15, 0.36, 0.05, 0.055, 0.16); C('paint', 0x2a4a8a, (i - 1) * 0.15, 0.52, 0.05, 0.03, 0.03, 0.03, 6); }
      break;
    case 'soundbooth': {
      const c = 0xc4c0b4;
      B('paint', 0x55585c, 0, 0, 0, w, 0.1, d);
      B('paint', c, 0, 0.1, 0, w - 0.02, h - 0.18, d - 0.02);
      B('paint', 0x8a8c8c, 0, h - 0.08, 0, w, 0.08, d);
      const z = -hd + 0.005;
      B('paint', 0x8a8c8c, -hw + 0.55, 0.1, z, 0.92, 2.0, 0.03);
      B('paint', shade(c, 0.92), -hw + 0.55, 0.14, z - 0.02, 0.82, 1.92, 0.03);
      F('gloss', 0x1e2428, -hw + 0.55, 1.25, z - 0.04, 0.4, 0.45);
      B('metal', STEEL, -hw + 0.88, 1.0, z - 0.06, 0.12, 0.03, 0.05);
      B('paint', 0x55585c, hw - 0.5, 1.0, z, 0.75, 0.75, 0.03);
      F('gloss', 0x1e2428, hw - 0.5, 1.06, z - 0.02, 0.63, 0.63);
      if (fine) for (const s of [-1, 1]) for (let i = 1; i < 3; i++) B('paint', shade(c, 0.8), s * (hw - 0.005), 0.1, -hd + (i * d) / 3, 0.02, h - 0.18, 0.03);
      B('metal', 0x9a9ea2, 0.3, h, 0.3, 0.6, 0.15, 0.4);
      break;
    }
    case 'wedges':
    case 'foam': {
      const deep = what === 'wedges', c = deep ? 0x8a8c90 : pick([0x4a4c52, 0x565a64, 0x5e5248, 0x46566a], t), z = hd - 0.03, o = d - 0.03;
      B('fabric', shade(c, 0.8), 0, 0, hd - 0.015, w, h, 0.03);
      const nx = Math.max(1, Math.round(w / 0.6)), ny = Math.max(1, Math.round(h / 0.6)), tw = w / nx, th = h / ny, n = deep ? 3 : fine ? 5 : 3;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) for (let k = 0; k < n; k++) {
        const x1 = -hw + (i + 1) * tw, y0 = j * th;
        if ((i + j) % 2) {
          const e = tw / n / 2, x = x1 - k * 2 * e;
          M.quad('fabric', c, [x, y0, z], [-e, 0, -o], [0, th, 0]); M.quad('fabric', shade(c, 0.85), [x - e, y0, z - o], [-e, 0, o], [0, th, 0]);
        } else {
          const e = th / n / 2, y = y0 + k * 2 * e;
          M.quad('fabric', c, [x1, y, z], [-tw, 0, 0], [0, e, -o], undefined, 0.75, 1); M.quad('fabric', c, [x1, y + e, z - o], [-tw, 0, 0], [0, e, o], undefined, 1, 0.75);
        }
      }
      break;
    }
    case 'tunnel': {
      const r = Math.min(hd, h * 0.36), y = h - r, seg = fine ? 28 : 12, body = t % 2 ? 0x4a6a8a : 0x8a9096, q = r * 0.42;
      const X = (f: number) => -hw + f * w;
      const stand = (f: number, top: number, span: number) => {
        for (const s of [-1, 1]) B('metal', 0x3a3e44, X(f), 0, s * span, 0.1, top, 0.1);
        B('metal', 0x3a3e44, X(f), top - 0.1, 0, 0.1, 0.1, span * 2 + 0.1); B('metal', 0x3a3e44, X(f), 0.3, 0, 0.08, 0.08, span * 2);
        if (fine) R('metal', 0x3a3e44, [X(f), 0.35, -span], [X(f), top - 0.1, span], 0.05);
      };
      tube(M, 'paint', body, X(0), X(0.2), y, 0, r, r, seg);
      tube(M, 'paint', shade(body, 0.6), X(0) - 0.005, X(0) + 0.01, y, 0, r * 0.92, r * 0.92, seg);
      tube(M, 'paint', shade(body, 1.08), X(0.2), X(0.36), y, 0, r, q * 1.15, seg, false);
      for (const f of [0.01, 0.1, 0.2]) tube(M, 'metal', STEEL, X(f), X(f) + 0.08, y, 0, r + 0.04, r + 0.04, seg);
      const tx = X(0.44), tl = 0.16 * w;
      B('wood', OAK, tx, y - q - 0.06, 0, tl, 0.06, q * 2 + 0.1); B('wood', OAK, tx, y + q, 0, tl, 0.06, q * 2 + 0.1);
      B('glass', 0xc0d0d8, tx, y - q, 0, tl, q * 2, q * 2);
      for (const i of [0, 0.5, 1]) for (const s of [-1, 1]) B('metal', DARK, X(0.36) + i * tl, y - q, s * q, 0.05, q * 2, 0.05);
      C('metal', STEEL, tx, y - q, 0, 0.02, q, 0.02, 6);
      M.ball('gloss', 0xd8d8d0, tx, y, 0, q * 0.8, q * 0.12, q * 0.12, 8); B('gloss', 0xc86a2a, tx, y, 0, q * 0.35, 0.02, q * 1.5);
      tube(M, 'paint', shade(body, 1.08), X(0.52), X(0.86), y, 0, q * 1.15, r * 0.85, seg, false);
      tube(M, 'paint', 0x3e4a58, X(0.86), X(1), y, 0, r * 0.85, r * 0.85, seg);
      tube(M, 'paint', 0x15171a, X(1) - 0.01, X(1) + 0.005, y, 0, r * 0.78, r * 0.78, seg);
      for (const f of [0.63, 0.75, 0.86]) { const rr = q * 1.15 + ((r * 0.85 - q * 1.15) * (f - 0.52)) / 0.34; tube(M, 'metal', STEEL, X(f), X(f) + 0.08, y, 0, rr + 0.04, rr + 0.04, seg); }
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; R('metal', STEEL, [X(1) + 0.02, y, 0], [X(1) + 0.02, y + Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75], 0.08); }
      stand(0.04, y - r * 0.75, r * 0.65); stand(0.17, y - r * 0.75, r * 0.65); stand(0.44, y - q - 0.06, q); stand(0.7, y - r * 0.5, r * 0.45); stand(0.93, y - r * 0.65, r * 0.55);
      S('paint', 0x2f4f7a, X(0.93), 0, 0, 0.7, 0.5, 0.5);
      break;
    }
    case 'chamber':
      S('paint', WHITE, 0, 0.1, 0, w, h - 0.1, d);
      B('paint', DARK, 0, 0, 0, w - 0.1, 0.1, d - 0.1);
      F('paint', 0x55585c, -0.1, 0.3, -hd - 0.004, w - 0.4, h - 0.65);
      F('glow', 0x6a3a70, -0.1, 0.36, -hd - 0.008, w - 0.52, h - 0.77);
      for (let k = 0; k < 3; k++) {
        const y = 0.45 + k * 0.45; F('metal', STEEL, -0.1, y, -hd - 0.012, w - 0.52, 0.03);
        for (let i = 0; i < 6; i++) F('paint', pick([0x3f7a3a, 0x5a8a40, 0x2f6a3a], i + k + t), -0.1 - (w - 0.6) / 2 + (i + 0.5) * ((w - 0.6) / 6), y + 0.03, -hd - 0.012, 0.1, 0.12 + (mix(i, k + t) % 5) * 0.03);
      }
      F('glow', 0x40a070, hw - 0.15, 1.5, -hd - 0.004, 0.14, 0.1);
      B('metal', STEEL, hw - 0.36, 0.9, -hd - 0.03, 0.03, 0.4, 0.05);
      break;
    case 'column':
      B('paint', DARK, 0, 0, 0, w - 0.1, 0.1, d - 0.1);
      S('paint', 0xd8dadc, 0, 0.1, 0, w, 0.72, d);
      B('paint', 0x4a5a6a, 0, 0.8, 0, w + 0.04, 0.05, d + 0.04);
      for (const s of [-1, 1]) {
        B('paint', 0x4a5a6a, 0, 0.2, s * hd, w - 0.3, 0.5, 0.012); B('paint', 0x4a5a6a, s * hw, 0.2, 0, 0.012, 0.5, d - 0.3);
        if (fine) for (let i = 0; i < 6; i++) { B('paint', DARK, 0, 0.28 + i * 0.06, s * (hd + 0.008), w - 0.5, 0.02, 0.006); B('paint', DARK, s * (hw + 0.008), 0.28 + i * 0.06, 0, 0.006, 0.02, d - 0.5); }
      }
      C('gloss', WHITE, 0, 0.85, 0.1, 0.3, 0.35, 0.3, 18);
      C('metal', STEEL, 0, 1.2, 0.1, 0.2, 0.15, 0.2, 18);
      C('gloss', WHITE, 0, 1.35, 0.1, 0.17, h - 1.6, 0.15, 18);
      for (let i = 0; i < 3; i++) C('gloss', 0x4a5a6a, 0, 1.4 + i * 0.15, 0.1, 0.19, 0.04, 0.19, 18);
      C('metal', STEEL, 0, h - 0.25, 0.1, 0.12, 0.25, 0.1, 14);
      tube(M, 'metal', STEEL, 0.25, hw - 0.05, 1.05, 0.1, 0.08, 0.08, 10);
      C('gloss', 0xd8dadc, hw - 0.2, 1.05, 0.1, 0.14, 0.4);
      break;
    case 'magnet':
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; R('metal', 0x55585c, [Math.cos(a) * 0.75, 0, Math.sin(a) * 0.75], [Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5], 0.1); }
      C('metal', 0xc8ccd0, 0, 0.6, 0, 0.6, h - 1.0, 0.6, 28);
      C('gloss', 0x2f4f7a, 0, 1.2, 0, 0.605, 0.2, 0.605, 28);
      C('metal', STEEL, 0, h - 0.4, 0, 0.6, 0.1, 0.4, 28);
      for (let i = 0; i < 4; i++) { const a = i * 1.57; C('metal', STEEL, Math.cos(a) * 0.3, h - 0.35, Math.sin(a) * 0.3, 0.06, 0.35, 0.06, 8); }
      break;
    case 'optics': {
      for (const i of [-1, 1]) for (const j of [-1, 1]) C('paint', 0x2f4a6a, i * (hw - 0.35), 0, j * (hd - 0.3), 0.14, h - 0.25);
      B('metal', 0x9a9ea2, 0, h - 0.25, 0, w, 0.25, d);
      const y = h + 0.13, c = t % 2 ? 0x30a040 : 0xb02020, z0 = hd - 0.25;
      S('gloss', DARK, -hw + 0.4, h, z0, 0.6, 0.2, 0.22);
      const P = [[-hw + 0.7, z0], [hw - 0.3, z0], [hw - 0.3, 0], [-hw + 0.4, 0], [-hw + 0.4, -hd + 0.25], [0.3, -hd + 0.25]];
      const post = (x: number, z: number, k: number) => { C('metal', DARK, x, h, z, 0.018, 0.07, 0.018, 6); C('metal', STEEL, x, h + 0.07, z, 0.007, 0.04, 0.007, 4); if (k % 2) B('metal', DARK, x, h + 0.1, z, 0.05, 0.06, 0.02); else B('metal', DARK, x, h + 0.1, z, 0.02, 0.06, 0.05); };
      for (let i = 1; i < P.length; i++) {
        const [x0, a0] = P[i - 1], [x1, a1] = P[i];
        B('glow', c, (x0 + x1) / 2, y, (a0 + a1) / 2, Math.max(0.006, Math.abs(x1 - x0)), 0.006, Math.max(0.006, Math.abs(a1 - a0)));
        post(x1, a1, i);
        if (fine) for (const f of [0.3, 0.65]) post(x0 + (x1 - x0) * f, a0 + (a1 - a0) * f, i);
      }
      S('gloss', 0x4a5058, 0.42, h, -hd + 0.25, 0.2, 0.18, 0.16);
      break;
    }
    case 'tray':
      B('wood', 0xb89a70, 0, 0, 0, w, 0.02, d);
      for (const s of [-1, 1]) { B('wood', 0xb89a70, 0, 0, s * hd, w, 0.05, 0.015); B('wood', 0xb89a70, s * hw, 0, 0, 0.015, 0.05, d); }
      for (let i = 0; i < 8; i++) {
        const q = mix(t, i), x = -hw + 0.09 + (i % 4) * ((w - 0.18) / 3), z = (i < 4 ? -1 : 1) * d * 0.22, r = 0.035 + (q % 4) * 0.008;
        M.ball('stone', pick([0x8a8478, 0xa88a6a, 0x5a5650, 0xc8bca8, 0x8a5a44], q >> 3), x, 0.02 + r * 0.6, z, r * 1.2, r * 0.7, r, 6);
      }
      break;
    case 'tanks':
      legs(h, 0.04, 0x55585c, 0);
      for (let k = 0; k < 3; k++) {
        const y = 0.3 + k * 0.55; B('metal', 0x55585c, 0, y, 0, w, 0.03, d);
        for (let i = 0; i < 3; i++) { const x = (i - 1) * (w / 3); B('gloss', 0x4f8a90, x, y + 0.03, 0, w / 3 - 0.08, 0.3, d - 0.12); B('glow', 0x30484a, x, y + 0.33, 0, w / 3 - 0.1, 0.02, d - 0.2); F('paint', 0xb8a888, x, y + 0.03, -(d - 0.12) / 2 - 0.003, w / 3 - 0.08, 0.05); }
      }
      break;
    case 'tape':
      for (const s of [-1, 1]) { T('paint', 0xd8b020, 0, 0.012, s * (hd - 0.04), w, 0.08); T('paint', 0xd8b020, s * (hw - 0.04), 0.012, 0, 0.08, d - 0.16); }
      break;
    case 'nozzle': {
      const y = h - 0.3;
      for (const x of [-0.6, 0.3]) { B('metal', DARK, x, 0, 0, 0.08, y - 0.2, 0.08); B('metal', DARK, x, 0, 0, 0.1, 0.06, d); }
      tube(M, 'metal', STEEL, -hw, 0.2, y, 0, 0.25, 0.25, 20); tube(M, 'metal', 0xc8ccd0, 0.2, hw - 0.1, y, 0, 0.25, 0.06, 20); tube(M, 'paint', 0x111111, hw - 0.11, hw - 0.09, y, 0, 0.05, 0.05, 12);
      for (const x of [-0.7, -0.3, 0.15]) tube(M, 'metal', 0x8a8e92, x, x + 0.05, y, 0, 0.29, 0.29, 20);
      C('metal', STEEL, -0.8, 0, 0.25, 0.05, y, 0.05, 10); R('metal', STEEL, [-0.8, y, 0.25], [-0.8, y, 0], 0.08);
      C('gloss', 0xb02a2a, -0.8, 0.7, 0.25, 0.1, 0.03);
      break;
    }
    case 'furnace':
      S('paint', 0xcfd0c8, 0, 0, 0, w, h, d, 0.02); B('metal', STEEL, 0, 0.2, -hd, 0.42, 0.34, 0.05);
      F('glow', 0xe06020, 0, 0.34, -hd - 0.028, 0.08, 0.06); B('paint', DARK, 0.16, 0.28, -hd - 0.05, 0.03, 0.16, 0.04);
      F('paint', DARK, 0, 0.04, -hd - 0.003, w - 0.1, 0.12); F('glow', 0xd03020, -0.1, 0.075, -hd - 0.006, 0.14, 0.05); F('glow', 0x40a070, 0.12, 0.08, -hd - 0.006, 0.05, 0.04);
      C('metal', STEEL, 0, h, 0.1, 0.04, 0.15, 0.04, 8);
      break;
    case 'polisher':
      S('paint', 0x3d5a78, 0, 0, 0, w, 0.2, d, 0.03);
      for (const x of [-0.17, 0.17]) { C('metal', STEEL, x, 0.2, -0.04, 0.14, 0.03, 0.14, 16); C('paint', x < 0 ? 0x55585c : 0x8a5a4a, x, 0.23, -0.04, 0.12, 0.005, 0.12, 16); }
      C('paint', 0xd8dad8, 0.17, 0.2, 0.18, 0.04, 0.22); B('paint', 0xd8dad8, 0.17, 0.36, 0.08, 0.14, 0.07, 0.3); C('metal', STEEL, 0.17, 0.29, 0, 0.07, 0.07);
      F('glow', 0x3070b0, -0.2, 0.07, -hd - 0.003, 0.14, 0.07);
      break;
    case 'kiln':
      S('paint', CASE, 0, 0, 0, w, 0.85, d); doors(0.05, 0.8, -hd, CASE, 2, true);
      B('paint', 0x8a8e92, 0, 0.85, 0, 0.8, 0.2, 0.5); tube(M, 'metal', STEEL, -0.4, 0.4, 1.3, 0, 0.28, 0.28, 18);
      tube(M, 'glass', 0xd8e4e8, -hw, hw, 1.3, 0, 0.06, 0.06, 10);
      for (const s of [-1, 1]) { tube(M, 'glow', 0xd05018, s * 0.4 - 0.005, s * 0.4 + 0.005, 1.3, 0, 0.09, 0.09, 12); tube(M, 'metal', DARK, s * (hw - 0.05) - 0.03, s * (hw - 0.05) + 0.03, 1.3, 0, 0.09, 0.09, 10); }
      B('paint', 0x3a4a5a, 0, 0.85, hd - 0.1, 0.9, 1.05, 0.15); F('glow', 0xd03020, 0, 1.7, hd - 0.18, 0.3, 0.1);
      break;
    case 'robot': {
      const c = t % 2 ? 0xe07a20 : 0xe4e4e0;
      C('paint', DARK, 0, 0, 0.1, 0.15, 0.05); C('gloss', c, 0, 0.05, 0.1, 0.1, 0.15);
      R('gloss', c, [0, 0.2, 0.1], [0.1, 0.62, 0.15], 0.1); M.ball('paint', DARK, 0.1, 0.62, 0.15, 0.08, 0.08, 0.08, 8); M.ball('paint', DARK, 0, 0.22, 0.1, 0.08, 0.08, 0.08, 8);
      R('gloss', c, [0.1, 0.62, 0.15], [-0.08, 0.48, -0.18], 0.08); M.ball('paint', DARK, -0.08, 0.48, -0.18, 0.06, 0.06, 0.06, 8);
      for (const s of [-1, 1]) B('metal', STEEL, -0.08 + s * 0.04, 0.34, -0.18, 0.015, 0.12, 0.03);
      B('gloss', 0x3a78c0, -0.08, 0, -0.18, 0.1, 0.1, 0.1);
      break;
    }
    case 'rover':
      S('paint', 0xd8d8d4, 0, 0.15, 0, 0.6, 0.3, d - 0.2, 0.05); B('paint', 0xd8742a, 0, 0.45, 0, 0.5, 0.06, 0.6);
      for (const s of [-1, 1]) for (const z of [-0.32, 0.32]) tube(M, 'paint', 0x18181a, s * 0.36 - 0.06, s * 0.36 + 0.06, 0.16, z, 0.16, 0.16, 14);
      C('metal', STEEL, 0, 0.5, 0.1, 0.03, 0.2, 0.03, 6); C('gloss', DARK, 0, 0.7, 0.1, 0.08, 0.1); F('glow', 0x3080c0, 0, 0.3, -(hd - 0.1) - 0.004, 0.3, 0.05);
      break;
    case 'beamline': {
      const y = 1.25, X = (f: number) => -hw + f * w;
      tube(M, 'paint', 0x4a6a8a, X(0), X(0.32), y, 0, 0.65, 0.65, 24); tube(M, 'paint', 0x4a6a8a, X(0.32), X(0.4), y, 0, 0.65, 0.15, 24);
      for (const f of [0.02, 0.16, 0.3]) tube(M, 'metal', STEEL, X(f), X(f) + 0.08, y, 0, 0.69, 0.69, 24);
      tube(M, 'metal', STEEL, X(0.4), hw - 0.6, y, 0, 0.06, 0.06, 10);
      for (const f of [0.08, 0.26]) B('metal', DARK, X(f), 0, 0, 0.15, 0.8, 1.0);
      for (const f of [0.52, 0.68]) { B('metal', DARK, X(f), 0, 0, 0.4, 0.95, 0.5); B('paint', 0xa83a32, X(f), 0.95, 0, 0.4, 0.6, 0.6); tube(M, 'metal', 0xb06a30, X(f) - 0.26, X(f) + 0.26, y, 0, 0.22, 0.22, 14); }
      B('metal', DARK, hw - 0.45, 0, 0, 0.6, 0.9, 0.6); C('metal', STEEL, hw - 0.45, 0.9, 0, 0.4, 0.7, 0.4, 18); C('paint', DARK, hw - 0.45, 1.6, 0, 0.15, 0.4);
      break;
    }
    case 'sacks': {
      for (const x of [-0.5, 0, 0.5]) B('wood', 0x9a7a54, x, 0, 0, 0.1, 0.1, d);
      for (let i = 0; i < 6; i++) B('wood', 0xb09068, 0, 0.1, -hd + 0.08 + i * ((d - 0.16) / 5), w, 0.025, 0.13);
      const c = pick([0xe6dfcc, 0xc4a67a, 0xd8ccb0], t), band = pick([0x3f6a3a, 0x9a3a2a, 0x2f4f7a], t >> 1);
      for (let k = 0; k < 4; k++) for (let i = 0; i < 3; i++) {
        const y = 0.13 + k * 0.17, o = (i - 1) * 0.36, q = ((mix(t, k * 3 + i) % 5) - 2) * 0.01;
        if (k === 3 && i === 2 && t % 2) continue;
        if (k % 2) { S('fabric', shade(c, 0.94 + (i % 2) * 0.06), o + q, y, 0, 0.35, 0.17, 0.8, 0.07); F('paint', band, o + q, y + 0.05, -0.403, 0.16, 0.06); }
        else { S('fabric', shade(c, 0.94 + (i % 2) * 0.06), q, y, o * 0.85, 0.9, 0.17, 0.3, 0.07); if (i === 0) F('paint', band, q, y + 0.05, o * 0.85 - 0.153, 0.4, 0.06); }
      }
      break;
    }
    case 'seedrack':
      legs(h, 0.04, 0x6a7076, 0);
      for (let k = 0; k < 4; k++) {
        const y = 0.15 + k * 0.5; B('wood', 0xa88a64, 0, y, 0, w, 0.03, d);
        const mode = (k + t) % 3;
        if (mode === 0) for (let i = 0; i < 3; i++) { const x = (i - 1) * 0.56, c = pick([0x5a6e80, 0x6a7460, 0xa89878, 0x8a8c8c], t + i + k); S('gloss', c, x, y + 0.03, 0, 0.5, 0.28, d - 0.08, 0.03); F('paint', 0xf2f0e8, x, y + 0.13, -(d - 0.08) / 2 - 0.003, 0.18, 0.09); }
        else if (mode === 1) for (let i = 0; i < (fine ? 9 : 4); i++) { const n = fine ? 9 : 4, x = ((i + 0.5) / n - 0.5) * (w - 0.1), q = mix(t + k, i); S('fabric', pick([0xb8946a, 0xc8a878, 0xa88458], q), x, y + 0.03, -0.05, 0.15, 0.24 + (q % 3) * 0.03, 0.12, 0.02); F('paint', 0xf2f0e8, x, y + 0.1, -0.113, 0.09, 0.07); }
        else for (let i = 0; i < (fine ? 10 : 4); i++) { const n = fine ? 10 : 4, x = ((i + 0.5) / n - 0.5) * (w - 0.1), q = mix(t + k, i); C('gloss', pick([0xd8b860, 0xc8a050, 0x8a6a40, 0xe0c880, 0x6a5038], q), x, y + 0.03, -0.08, 0.065, 0.2, 0.065, 8); C('metal', STEEL, x, y + 0.23, -0.08, 0.06, 0.03, 0.06, 8); }
      }
      break;
    case 'samples':
      B('metal', STEEL, -0.12, 0, 0, 0.42, 0.03, 0.32);
      T('fabric', pick([0xd8b860, 0xc8a050, 0x9a7a50], t), -0.12, 0.033, 0, 0.38, 0.28);
      for (let i = 0; i < (fine ? 10 : 0); i++) { const q = mix(t, i); M.ball('paint', 0xb89448, -0.28 + (q % 32) / 100, 0.035, -0.12 + ((q >> 5) % 24) / 100, 0.015, 0.01, 0.015, 4); }
      for (let i = 0; i < 2; i++) S('fabric', 0xb8946a, 0.22, 0, (i - 0.5) * 0.17, 0.14, 0.2 - i * 0.04, 0.1, 0.02);
      break;
    case 'balance':
      S('gloss', WHITE, 0, 0, 0, 0.24, 0.07, 0.3, 0.02); C('metal', STEEL, 0, 0.07, 0.03, 0.09, 0.015, 0.09, 12);
      F('glow', 0x2a6a50, 0, 0.02, -0.153, 0.1, 0.03);
      C('gloss', 0xc8a050, 0, 0.085, 0.03, 0.05, 0.04, 0.07, 10);
      break;
    case 'seedlings':
      B('paint', 0x24262a, 0, 0, 0, w, 0.06, d); T('fabric', 0x4a3626, 0, 0.062, 0, w - 0.04, d - 0.04);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
        if (!fine && (i + j) % 2) continue;
        const q = mix(t, i * 3 + j), x = ((i + 0.5) / 6 - 0.5) * (w - 0.06), z = ((j + 0.5) / 3 - 0.5) * (d - 0.06), e = 0.08 + (q % 5) * 0.02;
        M.ball('paint', pick([0x4a8a3a, 0x5c9a40, 0x3c7a38], q >> 3), x, 0.06 + e, z, 0.045, 0.03, 0.045, 5);
        if (fine) B('paint', 0x6a9a48, x, 0.06, z, 0.01, e, 0.01);
      }
      break;
    case 'dryer':
      legs(0.6, 0.05, 0x5a6066, 0.04); B('metal', 0x5a6066, 0, 0.2, 0, w - 0.1, 0.03, d - 0.1);
      S('paint', 0xd8d6cc, 0, 0.6, 0, w, h - 0.6, d);
      B('metal', STEEL, -0.1, 0.7, -hd, w - 0.36, h - 0.8, 0.05); F('gloss', 0x2a2420, -0.1, 0.95, -hd - 0.028, w - 0.6, 0.4);
      B('paint', DARK, 0.2, 1.0, -hd - 0.05, 0.03, 0.25, 0.04);
      F('paint', DARK, hw - 0.13, 1.1, -hd - 0.003, 0.18, 0.4); F('glow', 0xd04020, hw - 0.13, 1.36, -hd - 0.006, 0.12, 0.06); F('glow', 0x40a070, hw - 0.13, 1.2, -hd - 0.006, 0.05, 0.05);
      C('metal', STEEL, -0.2, h, 0.1, 0.08, 0.25);
      break;
    case 'grinder': {
      const x = -0.15, c = 0xc4c8cc;
      for (const i of [-1, 1]) for (const j of [-1, 1]) B('metal', STEEL, x + i * 0.42, 0, j * 0.32, 0.06, 0.85, 0.06);
      B('metal', 0x8a8e92, x, 0.22, 0, 0.9, 0.04, 0.7);
      tube(M, 'paint', 0x3d5a78, x - 0.3, x + 0.2, 0.45, 0, 0.18, 0.18, 16);
      if (fine) for (let k = 0; k < 5; k++) tube(M, 'paint', 0x334e6a, x - 0.25 + k * 0.09, x - 0.22 + k * 0.09, 0.45, 0, 0.195, 0.195, 16);
      B('paint', 0x3d5a78, x, 0.82, 0, 1.0, 0.06, 0.8);
      S('metal', c, x, 0.88, 0, 0.96, 0.5, 0.74, 0.08);
      B('metal', 0x8a8e92, x, 1.36, 0, 0.9, 0.05, 0.7);
      for (const s of [-1, 1]) {
        for (const o of [-0.2, 0.2]) { B('metal', 0x8a8e92, x + o, 1.0, s * 0.375, 0.28, 0.24, 0.03); B('gloss', 0x3a3028, x + o, 1.05, s * 0.392, 0.2, 0.14, 0.01); }
        B('metal', 0x8a8e92, x + s * 0.485, 0.98, 0, 0.03, 0.3, 0.44);
        tube(M, 'paint', DARK, x + s * 0.52 - 0.02, x + s * 0.52 + 0.02, 1.13, 0, 0.09, 0.09, 12);
      }
      C('metal', STEEL, x, 1.41, 0, 0.16, 0.12, 0.16, 16); C('metal', c, x, 1.53, 0, 0.16, 0.4, 0.44, 20);
      C('metal', 0x8a8e92, x, 1.93, 0, 0.46, 0.04, 0.46, 20); C('fabric', 0xc8a860, x, 1.97, 0, 0.41, 0.005, 0.41, 20);
      R('metal', STEEL, [x + 0.3, 0.85, 0], [0.5, 0.62, 0], 0.14);
      C('gloss', 0xe8e8e4, 0.5, 0, 0, 0.17, 0.5, 0.2, 14); C('fabric', 0xc8a860, 0.5, 0.5, 0, 0.18, 0.005, 0.18, 14);
      B('paint', 0x8a8e92, x - 0.3, 0.5, -0.38, 0.24, 0.28, 0.1); F('glow', 0x40a070, x - 0.35, 0.66, -0.433, 0.06, 0.06); F('gloss', 0xc02020, x - 0.25, 0.66, -0.433, 0.06, 0.06);
      break;
    }
    case 'silo':
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; C('metal', STEEL, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5, 0.04, 1.1, 0.04, 8); }
      C('metal', STEEL, 0, 0.6, 0, 0.08, 0.5, 0.55, 22); C('metal', 0xc4c8cc, 0, 1.1, 0, 0.55, h - 1.3, 0.55, 22); C('metal', STEEL, 0, h - 0.2, 0, 0.55, 0.2, 0.15, 22);
      for (const y of [1.1, h - 0.25]) C('metal', 0x8a8e92, 0, y, 0, 0.57, 0.05, 0.57, 22);
      C('gloss', 0xb02a2a, 0, 0.52, 0, 0.1, 0.08); F('gloss', 0x2a3036, 0, 1.35, -0.555, 0.08, 0.4);
      break;
    case 'mixer':
      legs(0.7, 0.07, STEEL, 0.1);
      tube(M, 'metal', 0xc4c8cc, -hw + 0.4, hw - 0.1, 1.0, 0, 0.3, 0.3, 20);
      for (const x of [-hw + 0.4, 0, hw - 0.15]) tube(M, 'metal', 0x8a8e92, x, x + 0.05, 1.0, 0, 0.33, 0.33, 20);
      C('metal', STEEL, hw - 0.5, 1.25, 0, 0.12, 0.35, 0.3, 16);
      S('paint', 0x3d5a78, -hw + 0.2, 0.8, 0, 0.4, 0.4, 0.45); B('metal', STEEL, 0, 0.66, 0, w - 0.1, 0.05, d - 0.15);
      B('metal', STEEL, 0.1, 0.9, -hd + 0.03, 0.4, 0.45, 0.08); F('glow', 0x2a6a90, 0.1, 1.15, -hd - 0.013, 0.22, 0.12); F('gloss', 0xc02020, 0.1, 0.98, -hd - 0.013, 0.07, 0.07);
      break;
    case 'vat':
      for (let i = 0; i < 3; i++) { const a = i * 2.094; C('metal', STEEL, Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45, 0.04, 0.7, 0.04, 8); }
      M.ball('metal', STEEL, 0, 0.65, 0, 0.5, 0.25, 0.5, 16); C('metal', 0xc4c8cc, 0, 0.65, 0, 0.5, 0.6, 0.5, 22); C('metal', STEEL, 0, 1.25, 0, 0.52, 0.1, 0.2, 22);
      C('paint', 0x3d5a78, 0, 1.35, 0, 0.12, h - 1.35); R('metal', STEEL, [0.45, 1.0, 0], [0.6, 1.0, 0], 0.05); C('metal', STEEL, 0.6, 0, 0, 0.03, 1.0, 0.03, 8);
      C('gloss', 0xb02a2a, 0.6, 0.6, 0, 0.08, 0.03);
      break;
    case 'trayrack':
      legs(h, 0.03, STEEL, 0);
      for (let k = 0; k < (fine ? 10 : 5); k++) { const y = 0.25 + k * ((h - 0.35) / (fine ? 10 : 5)); B('metal', 0xc4c8cc, 0, y, 0, w - 0.06, 0.015, d - 0.06); if ((k + t) % 3) T('fabric', pick([0xc8a060, 0xb08050, 0xd8c090], k), 0, y + 0.018, 0, w - 0.12, d - 0.12); }
      B('metal', STEEL, 0, h - 0.03, 0, w, 0.03, d);
      break;
    case 'taste':
      B('paint', 0xe8e8e4, 0, 0, hd - 0.02, w, h, 0.04);
      for (const s of [-1, 1]) B('paint', 0xdcdcd8, s * (hw - 0.02), 0, 0, 0.04, h, d);
      B('gloss', 0xf0f0ec, 0, 0.72, 0.1, w - 0.08, 0.04, d - 0.24);
      F('metal', STEEL, 0, 0.8, hd - 0.043, 0.4, 0.3); F('glow', 0xa03020, 0.3, 1.3, hd - 0.043, 0.06, 0.06);
      M.quad('glow', 0x9a9a90, [-0.3, h - 0.1, 0.2], [0.6, 0, 0], [0, 0, 0.1]);
      B('paint', 0x6a7a8a, 0, 0.76, 0.1, 0.4, 0.015, 0.28);
      for (let i = 0; i < 3; i++) C('gloss', WHITE, (i - 1) * 0.12, 0.775, 0.1, 0.03, 0.06, 0.04, 8);
      break;
    case 'vacuum':
      S('paint', 0xc8ccd0, 0, 0, 0, w, 0.8, d); doors(0.05, 0.75, -hd, 0xc8ccd0, 2, true);
      C('metal', 0xc4c8cc, -0.15, 0.8, 0, 0.4, 0.7, 0.4, 22); C('metal', 0x8a8e92, -0.15, 1.5, 0, 0.44, 0.06, 0.44, 22); C('metal', STEEL, -0.15, 1.56, 0, 0.4, 0.15, 0.15, 22);
      C('metal', DARK, -0.15, 1.71, 0, 0.1, h - 1.71);
      B('metal', STEEL, -0.15, 1.02, -0.42, 0.24, 0.24, 0.1); F('glow', t % 2 ? 0x8a40c0 : 0x4080d0, -0.15, 1.07, -0.473, 0.14, 0.14);
      tube(M, 'metal', STEEL, 0.2, 0.5, 1.15, 0, 0.1, 0.1, 12);
      B('paint', 0x3a3e44, hw - 0.2, 0.8, 0.15, 0.36, 0.9, 0.4); F('glow', 0x2a8a60, hw - 0.2, 1.45, -0.053, 0.24, 0.14); F('glow', 0xc06020, hw - 0.2, 1.25, -0.053, 0.2, 0.05);
      break;
    case 'cores':
      B('wood', 0xc0a078, 0, 0, 0, w, 0.03, d);
      for (let i = 0; i < 4; i++) { const z = ((i + 0.5) / 4 - 0.5) * d, c = pick([0x9a9488, 0xb0a088, 0x7a746c, 0xa88a70], t + i); tube(M, 'stone', c, -hw + 0.03, hw - 0.03 - (i % 2) * 0.1, 0.07, z, 0.04, 0.04, 8); B('wood', 0xc0a078, 0, 0, z - d / 8, w, 0.08, 0.012); }
      break;
    case 'paper': {
      const c = pick([0x1f3a6a, 0x8a3a24, 0x2f5a48, 0x5a3a6a], t), z = -hd;
      B('paint', 0xf2f0ea, 0, 0, 0, w, h, d);
      F('paint', c, 0, h - 0.16, z - 0.003, w, 0.16); F('paint', 0xf2f0ea, 0, h - 0.1, z - 0.006, w * 0.7, 0.04);
      const cw = (w - 0.1) / 3;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
        const x = -hw + 0.05 + (i + 0.5) * cw, y = 0.06 + j * ((h - 0.26) / 2), ch = (h - 0.26) / 2 - 0.04, q = mix(t, i * 2 + j);
        if (q % 3 === 0) { F('paint', 0xdde4ea, x, y, z - 0.003, cw - 0.05, ch); for (let k = 0; k < 5; k++) F('paint', k % 2 ? c : 0xd8742a, x - (cw - 0.1) / 2 + (k + 0.5) * ((cw - 0.1) / 5), y + 0.03, z - 0.006, 0.035, ch * (0.2 + (mix(q, k) % 7) * 0.1)); }
        else if (q % 3 === 1) { F('paint', 0xe8e4dc, x, y, z - 0.003, cw - 0.05, ch); for (let k = 0; k < 8; k++) F('paint', c, x + (3.5 - k) * 0.036, y + 0.05 + k * 0.022 + (mix(q, k) % 4) * 0.012, z - 0.006, 0.022, 0.022); }
        else for (let k = 0; k < (fine ? 9 : 3); k++) F('paint', 0x8a8a88, x, y + k * (ch / (fine ? 9 : 3)), z - 0.003, (cw - 0.06) * (k % 4 === 0 ? 0.7 : 1), 0.012);
      }
      break;
    }
    case 'faceout': {
      const c = pick(COVERS, t);
      B('wood', BIRCH, 0, 0, hd - 0.02, w, h, 0.04);
      for (const s of [-1, 1]) B('paint', c, s * (hw - 0.025), 0, 0, 0.05, h, d);
      B('paint', c, 0, 0, 0, w - 0.1, 0.1, d);
      for (let k = 0; k < 3; k++) {
        const y = 0.12 + k * 0.37, z = -hd + 0.08 + k * 0.08;
        B('wood', BIRCH, 0, y, (z + hd) / 2, w - 0.1, 0.03, hd - z);
        B('wood', shade(BIRCH, 0.9), 0, y + 0.03, z + 0.01, w - 0.1, 0.07, 0.02);
        for (let i = 0; i < 5; i++) {
          const q = mix(t + k * 7, i), x = ((i + 0.5) / 5 - 0.5) * (w - 0.16), bh = 0.24 + (q % 3) * 0.03, col = pick(COVERS, q >> 2);
          B('paint', col, x, y + 0.03, z + 0.06, 0.25, bh, 0.025);
          if (fine) { F('paint', pick(COVERS, (q >> 2) + 3), x + 0.02, y + 0.13, z + 0.045, 0.11, 0.1); F('paint', 0xf6f2e6, x, y + bh - 0.03, z + 0.045, 0.17, 0.03); }
        }
      }
      break;
    }
    case 'bookbin': {
      const c = pick(COVERS, t);
      for (const s of [-1, 1]) { B('wood', BIRCH, s * (hw - 0.03), 0, 0, 0.06, h, d); B('paint', c, s * (hw + 0.002), 0.25, 0, 0.01, 0.6, d - 0.2); }
      B('wood', BIRCH, 0, 0, 0, w - 0.12, 0.1, d - 0.04); B('wood', BIRCH, 0, h - 0.04, 0, w - 0.12, 0.04, d); B('wood', BIRCH, 0, 0.55, 0, w - 0.12, 0.03, d - 0.04);
      B('wood', shade(BIRCH, 0.8), 0, 0.1, 0, w - 0.12, h - 0.14, 0.03);
      for (let k = 0; k < 2; k++) for (const s of [-1, 1]) {
        const y = k ? 0.58 : 0.1, n = fine ? 22 : 8, bw = (w - 0.16) / n;
        for (let i = 0; i < n; i++) {
          const q = mix(t + k * 31 + s, i);
          if (q % 11 === 0) continue;
          B('paint', pick(COVERS, q >> 3), -hw + 0.08 + (i + 0.5) * bw, y, s * 0.16, bw - 0.006, 0.26 + (q % 5) * 0.03, 0.26);
        }
      }
      for (let i = 0; i < 3; i++) B('paint', pick(COVERS, t + i + 2), -0.5 + i * 0.5, h, 0, 0.28, 0.06 + i * 0.02, 0.22);
      break;
    }
    case 'storyrug':
      [0x3c6a98, 0x5c9a64, 0xe0b858, 0xd8804a, 0xc85a48].forEach((c, i) => { const r = hw * (1 - i * 0.18); C('fabric', c, 0, 0, 0, r, 0.008 + i * 0.003, r, 40); });
      break;
    case 'cushion': {
      const c = pick(COVERS, t);
      C('fabric', c, 0, 0, 0, hw, h - 0.06, hw, 14); M.ball('fabric', c, 0, h - 0.06, 0, hw, 0.07, hw, 12);
      break;
    }
    case 'blocks':
      for (let i = 0; i < 7; i++) {
        const q = mix(t, i), c = pick(COVERS, t + i), x = ((i % 4) - 1.5) * 0.28, z = i < 4 ? -0.25 : 0.22, e = 0.24;
        if (i % 3 === 2) C('fabric', c, x, 0, z, 0.12, 0.4, 0.12, 12); else S('fabric', c, x, 0, z + ((q % 3) - 1) * 0.04, e, e, e, 0.03);
      }
      S('fabric', pick(COVERS, t + 5), -0.28, 0.24, -0.25, 0.5, 0.2, 0.24, 0.03);
      break;
    case 'mural': {
      const z = -hd - 0.004, cx = hw * 0.35;
      B('paint', 0xbfe0f0, 0, 0, 0, w, h, d);
      [0xd8483a, 0xf0a030, 0xf0d040, 0x4aa860, 0x3a8ac8].forEach((c, i) => {
        const r = Math.min(1.35, h * 0.85) - i * 0.13, n = 20;
        for (let k = 0; k < n; k++) {
          const a0 = (k / n) * Math.PI, a1 = ((k + 1.05) / n) * Math.PI, o = z;
          const p = (a: number, e: number): V => [cx + Math.cos(a) * e, 0.2 + Math.sin(a) * e, o];
          const A = p(a0, r), Bq = p(a1, r), Cq = p(a0, r - 0.14);
          M.quad('paint', c, A, [Cq[0] - A[0], Cq[1] - A[1], 0], [Bq[0] - A[0], Bq[1] - A[1], 0]);
        }
      });
      M.ball('paint', 0xf6c830, -hw * 0.6, h * 0.72, z, 0.26, 0.26, 0.01, 16);
      for (const [x, y] of [[-0.1, 0.8], [-hw * 0.85, 0.5]]) for (let i = 0; i < 3; i++) M.ball('paint', 0xffffff, x + i * 0.2, h * y + (i % 2) * 0.06, z - 0.03, 0.16, 0.11, 0.01, 10);
      F('paint', 0x6aa858, 0, 0, z - 0.04, w, 0.3);
      for (let i = 0; i < 2; i++) { const x = -hw * (0.7 - i * 0.4); F('paint', 0x8a6040, x, 0.25, z - 0.045, 0.1, 0.4); M.ball('paint', 0x3c8a48, x, 0.78, z - 0.05, 0.28, 0.28, 0.01, 14); }
      break;
    }
    case 'sketch':
      B('metal', STEEL, 0, 0, 0, w, h, d); B('paint', 0xf4f5f3, 0, 0.04, -hd, w - 0.08, h - 0.08, 0.002);
      B('metal', STEEL, 0, -0.02, -hd - 0.03, w, 0.02, 0.07);
      for (let i = 0; i < 3; i++) B('gloss', [0x1f3f8a, 0xb02a2a, 0x222222][i], -0.4 + i * 0.2, 0, -hd - 0.035, 0.13, 0.02, 0.02);
      break;
    case 'toploader':
      for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; B('metal', DARK, Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32, 0.05, 0.3, 0.05); }
      C('metal', 0xc0c4c8, 0, 0.3, 0, 0.45, 0.75, 0.45, 8);
      for (const y of [0.55, 0.8]) C('metal', 0x8a8e92, 0, y, 0, 0.455, 0.02, 0.455, 8);
      C('metal', 0xd0d4d8, 0, 1.05, 0, 0.46, 0.1, 0.46, 8); C('paint', 0xd8ccb4, 0, 1.15, 0, 0.4, 0.01, 0.4, 8);
      B('metal', DARK, 0, 1.08, -0.47, 0.2, 0.03, 0.08);
      B('paint', 0x3a3e44, 0.5, 0.6, 0, 0.12, 0.35, 0.3); B('glow', 0xd04020, 0.562, 0.82, 0, 0.006, 0.06, 0.14);
      B('paint', 0xd8ccb4, 0, 0.65, -0.418, 0.07, 0.07, 0.02); F('glow', 0xe06020, 0, 0.665, -0.431, 0.04, 0.04);
      break;
    case 'firebrick':
      B('metal', DARK, 0, 0, 0, w, 0.35, d);
      B('stone', 0xb08a68, 0, 0.35, 0, w - 0.06, h - 0.4, d - 0.06);
      for (const i of [-1, 1]) for (const j of [-1, 1]) B('metal', 0x4a4e54, i * (hw - 0.04), 0.35, j * (hd - 0.04), 0.08, h - 0.35, 0.08);
      for (const y of [0.35, h - 0.08]) B('metal', 0x4a4e54, 0, y, 0, w, 0.08, d);
      B('metal', 0x4a4e54, -0.1, 0.6, -hd, 0.95, 1.05, 0.06); B('stone', 0xc8a888, -0.1, 0.66, -hd - 0.03, 0.83, 0.93, 0.02);
      if (fine) for (let i = 1; i < 7; i++) F('paint', 0x9a7a60, -0.1, 0.66 + i * 0.13, -hd - 0.043, 0.83, 0.012);
      F('paint', DARK, -0.1, 1.05, -hd - 0.046, 0.14, 0.12); F('glow', 0xf07020, -0.1, 1.07, -hd - 0.049, 0.1, 0.08);
      B('metal', DARK, 0.3, 0.95, -hd - 0.07, 0.04, 0.3, 0.05);
      B('paint', 0x8a8e92, hw - 0.2, 1.0, -hd - 0.04, 0.22, 0.4, 0.08); F('glow', 0xd04020, hw - 0.2, 1.25, -hd - 0.083, 0.14, 0.07);
      C('metal', STEEL, 0.3, h, 0.2, 0.12, 0.5);
      break;
    case 'ware':
      B('wood', 0xb89a70, 0, 0, 0, w, 0.02, d);
      for (let i = 0; i < 4; i++) {
        const q = mix(t, i), x = ((i + 0.5) / 4 - 0.5) * w, c = q % 3 ? 0xb07050 : pick([0x3a6a8a, 0xd8d0c0, 0x5a7a5a], q >> 2), e = 0.1 + (q % 4) * 0.05;
        C('stone', c, x, 0.02, 0, 0.05, e * 0.6, 0.085, 10); C('stone', c, x, 0.02 + e * 0.6, 0, 0.085, e * 0.4, 0.05, 10); C('paint', 0x3a2a20, x, 0.02 + e, 0, 0.04, 0.003, 0.04, 8);
      }
      break;
    case 'warerack':
      legs(h, 0.04, 0x6a7076, 0);
      for (let k = 0; k < 4; k++) {
        const y = 0.15 + k * 0.45; B('wood', 0xb89a70, 0, y, 0, w, 0.03, d);
        for (let i = 0; i < 6; i++) {
          const q = mix(t + k * 13, i), x = ((i + 0.5) / 6 - 0.5) * (w - 0.1), c = k % 2 ? pick([0xb07050, 0xa86848, 0xc8b8a0], q) : pick([0x3a6a8a, 0xd8d0c0, 0x5a7a5a, 0x8a4a3a], q), e = 0.14 + (q % 4) * 0.04;
          C('stone', c, x, y + 0.03, -0.05, 0.06, e * 0.6, 0.1, 10); C('stone', c, x, y + 0.03 + e * 0.6, -0.05, 0.1, e * 0.4, 0.06, 10);
        }
      }
      break;
    default: { const never: never = what; return never; }
  }
}
