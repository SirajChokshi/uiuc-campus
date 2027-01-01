import { makeRng } from '../../core/load.ts';
import { drawLounger } from './fix/gyms-pools.ts';
import type { Item } from './furnish.ts';
import { rgb, type Mat, type Mesher } from './mesher.ts';

type P3 = [number, number, number];
type P2 = [number, number];
const WHITE = 0xe8e8e4, STEEL = 0xb4b8bc, DARK = 0x2c2e32, NAVY = 0x13294b, ORANGE = 0xe84a27;
const HOLDS = [0xd8432e, 0xe8b030, 0x2f7fd0, 0x3aa05a, 0x9a4ab0, 0xf07a20, 0x202428];

export const lanesIn = (across: number) => Math.max(2, Math.min(8, Math.floor(across / 2.3)));
export const goalInset = (len: number) => Math.min(3.4, len * 0.09);
export const rinkCorner = (len: number, across: number) => Math.min(7, across * 0.28, len * 0.18);

function outline(L: number, A: number, r: number, n = 6): [number, number][] {
  const out: [number, number][] = [], hl = L / 2 - r, ha = A / 2 - r;
  for (let q = 0; q < 4; q++) for (let i = 0; i <= n; i++) {
    const a = ((q + i / n) * Math.PI) / 2;
    out.push([(q === 0 || q === 3 ? hl : -hl) + Math.cos(a) * r, (q < 2 ? ha : -ha) + Math.sin(a) * r]);
  }
  return out;
}

export function sportModel(M: Mesher, it: Item, detail: boolean): boolean {
  const { w, h, d, tint } = it, hw = w / 2, hd = d / 2;
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => M.box(m, c, x, y, z, bw, bh, bd, y < 0.03 ? 'b' : '');
  const top = (m: Mat, c: number, x: number, y: number, z: number, lw: number, ld: number, k = 1, k2 = k) => M.quad(m, c, [x - lw / 2, y, z + ld / 2], [lw, 0, 0], [0, 0, -ld], undefined, k, k2);
  const F = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0]);
  const fill = (m: Mat, c: number, x: number, y: number, z: number, pts: [number, number][], open = false) => {
    const b = M.buf(m), col = rgb(c), o = M.vert(b, x, y, z, 0, 1, 0, x, z, col), s = b.n;
    for (const [u, v] of pts) M.vert(b, x + u, y, z + v, 0, 1, 0, x + u, z + v, col);
    pts.forEach((_, i) => { if (!open || i < pts.length - 1) b.idx.push(o, s + ((i + 1) % pts.length), s + i); });
  };
  const ring = (m: Mat, c: number, x: number, y: number, z: number, r: number, e: number) => {
    const n = r > 2 ? 40 : 20;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
      M.quad(m, c, [x + Math.cos(a) * r, y, z + Math.sin(a) * r], [(Math.cos(b) - Math.cos(a)) * r, 0, (Math.sin(b) - Math.sin(a)) * r], [Math.cos(a) * e, 0, Math.sin(a) * e]);
    }
  };
  const rim = (m: Mat, c: number, y: number, e: number, rh: number) => {
    for (const s of [-1, 1]) { B(m, c, 0, y, s * (hd - e / 2), w, rh, e); B(m, c, s * (hw - e / 2), y, 0, e, rh, d - 2 * e); }
  };
  switch (it.kind) {
    case 'pool_basin': {
      const e = 0.35, L = w - 2 * e, A = d - 2 * e, lanes = tint === 1, wy = h * 0.5;
      rim('paint', 0xd8d2c4, 0, e, h);
      for (const s of [-1, 1]) { top('paint', 0x24508a, 0, h + 0.003, s * (A / 2 + 0.05), L + 0.2, 0.1); top('paint', 0x24508a, s * (L / 2 + 0.05), h + 0.003, 0, 0.1, A); }
      top('gloss', 0x2f9fc8, 0, wy, 0, L, A, 1.1, 0.85);
      const g = Math.min(1.2, A * 0.15);
      for (const s of [-1, 1]) { top('gloss', 0x4cb4d6, 0, wy + 0.004, s * (A / 2 - g / 4), L, g / 2); top('gloss', 0x4cb4d6, s * (L / 2 - g / 4), wy + 0.005, 0, g / 2, A); }
      if (tint === 2) { top('gloss', 0x3a7a78, 0, wy + 0.008, 0, L, A); return true; }
      const n = lanes ? lanesIn(d) : L > 8 ? Math.max(1, Math.floor(A / 3)) : 0, step = A / (n || 1);
      for (let i = 0; i < n; i++) {
        const z = -A / 2 + (i + 0.5) * step, run = L - Math.min(4, L * 0.3);
        top('gloss', 0x17508c, 0, wy + 0.008, z, run, 0.28);
        for (const s of [-1, 1]) top('gloss', 0x17508c, (s * run) / 2, wy + 0.008, z, 0.28, 1);
        if (lanes && i) {
          const segs = Math.max(2, Math.round(L / (detail ? 5 : 12))), sl = L / segs;
          for (let k = 0; k < segs; k++) top('paint', k === 0 || k === segs - 1 ? 0xc8402c : (i + k) % 2 ? 0x24508a : 0xf0a030, -L / 2 + (k + 0.5) * sl, wy + 0.03, z + step / 2, sl, 0.1);
        }
      }
      for (const s of [-1, 1]) for (const o of [-0.25, 0.25]) {
        const x = -L / 2 + 1.2 + o, z = s * (A / 2);
        M.rod('metal', STEEL, [x, 0, z + s * 0.25], [x, 0.85, z + s * 0.25], 0.045);
        M.rod('metal', STEEL, [x, 0.85, z + s * 0.25], [x, 0.9, z - s * 0.1], 0.045);
        M.rod('metal', STEEL, [x, 0.9, z - s * 0.1], [x, wy, z - s * 0.3], 0.045);
      }
      return true;
    }
    case 'hot_tub':
      rim('floor_tile', 0xc8d4da, 0, 0.25, h);
      rim('paint', 0xe0dacc, h, 0.3, 0.04);
      top('gloss', 0x48b8d8, 0, h - 0.1, 0, w - 0.5, d - 0.5);
      return true;
    case 'starting_block':
      for (const s of [-1, 1]) { B('paint', WHITE, s * 0.2, 0, 0.05, 0.06, h - 0.1, 0.3); B('metal', STEEL, s * 0.24, 0.32, 0, 0.03, 0.03, d * 0.8); }
      B('paint', 0x5a5e64, 0, h - 0.1, 0, w, 0.06, d);
      F('paint', WHITE, 0, h - 0.3, -hd + 0.05, w, 0.2);
      return true;
    case 'lifeguard_chair': {
      const seat = h - 0.6, k = hw - 0.08;
      for (const s of [-1, 1]) {
        M.rod('paint', WHITE, [s * k, 0, -hd], [s * 0.32, seat, -0.2], 0.08); M.rod('paint', WHITE, [s * k, 0, hd - 0.05], [s * 0.32, h, 0.28], 0.08);
        M.rod('paint', WHITE, [s * 0.36, seat + 0.25, -0.2], [s * 0.36, seat + 0.25, 0.28], 0.05);
        M.rod('paint', WHITE, [s * (k - 0.06), seat * 0.5, -hd * 0.6], [s * (k - 0.06), seat * 0.5, hd * 0.75], 0.06);
      }
      for (let i = 1; i < 5; i++) { const t = i / 5; B('paint', 0xc8ccd0, 0, seat * t, -hd + (hd - 0.2) * t, 2 * (k + (0.32 - k) * t), 0.04, 0.14); }
      B('paint', 0x24508a, 0, seat, 0.03, 0.75, 0.06, 0.55); B('paint', 0x24508a, 0, seat + 0.25, 0.3, 0.65, 0.3, 0.04);
      B('gloss', 0xd83a2a, k, seat * 0.55, 0.05, 0.12, 0.8, 0.2);
      return true;
    }
    case 'lounger': drawLounger(M, it, detail); return true;
    case 'climbing_wall': {
      const R = makeRng(tint, `climb${h.toFixed(1)}`), n = Math.max(1, Math.round(w / 1.3)), pw = w / n, pal = [[0x9a948c, 0x7d8794, 0xb0a48e], [0x6f8aa6, 0xc8c4bc, 0xd08a50], [0x8a847c, 0x9c9488, 0x77726c]][tint % 3];
      B('paint', 0x55585c, 0, 0, hd - 0.1, w, h, 0.2);
      for (let i = 0; i < n; i++) {
        const x0 = -hw + i * pw, mid = h * (0.35 + R() * 0.3), z0 = hd - 0.3, z1 = hd - d * (0.55 + R() * 0.4), z2 = R() < 0.5 ? hd - d * 0.5 : hd - d + 0.08, c = pal[i % 3];
        const face = (ya: number, za: number, yb: number, zb: number, col: number) => {
          M.quad('paint', col, [x0 + pw, ya, za], [-pw, 0, 0], [0, yb - ya, zb - za]);
          for (const s of [0, 1]) {
            const x = x0 + s * pw, b = M.buf('paint'), C = rgb(c), q: P3[] = [[x, ya, za], [x, yb, zb], [x, yb, hd - 0.2], [x, ya, hd - 0.2]];
            const v = q.map((p) => M.vert(b, p[0], p[1], p[2], s ? 1 : -1, 0, 0, p[2], p[1], C, 0.8));
            b.idx.push(...(s ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((j) => v[j]));
          }
          const count = Math.round(((yb - ya) * pw) / (detail ? 0.4 : 1.2));
          for (let j = 0; j < count; j++) {
            const t = 0.08 + R() * 0.84, x = x0 + 0.12 + R() * (pw - 0.24), y = ya + (yb - ya) * t, z = za + (zb - za) * t, r = 0.05 + R() * 0.06, hc = HOLDS[(j + i + Math.floor(R() * 3)) % HOLDS.length];
            if (j % 9 === 0) M.ball('paint', hc, x, y, z, r * 2.2, r * 2, 0.12, 5); else M.ball('paint', hc, x, y, z, r, r * 0.8, 0.07, 5);
          }
        };
        face(0, z0, mid, z1, c); face(mid, z1, h, z2, pal[(i + 1) % 3]);
        top('paint', 0x55585c, x0 + pw / 2, h, (z2 + hd - 0.2) / 2, pw, hd - 0.2 - z2);
        if (h > 5.5) M.box('fabric', 0xc83a30, x0 + pw / 2, 1.2, -hd + 0.02, 0.02, h - 1.4, 0.02, 'tb');
      }
      return true;
    }
    case 'crash_pad': {
      M.soft('fabric', 0x3c4454, 0, 0, 0, w, h, d, 0.04);
      top('fabric', [0x34507a, 0x6a3438, 0x50565e][tint % 3], 0, h + 0.004, 0, w - 0.1, d - 0.1);
      return true;
    }
    case 'ice_surface': {
      const r = rinkCorner(w, d), pts = outline(w, d, r), red = 0xc83030, blue = 0x2450b0, y = 0.012, y2 = 0.02;
      fill('gloss', 0xdfe9f0, 0, y, 0, pts);
      for (let i = 0; i < pts.length; i++) if (i % 7 !== 6) {
        const [u, v] = pts[i], [u2, v2] = pts[i + 1], b = M.buf('paint'), C = rgb(0x5c6066), cx = Math.sign(u + u2) * hw, cz = Math.sign(v + v2) * hd;
        const k = M.vert(b, cx, y, cz, 0, 1, 0, 0, 0, C); M.vert(b, u, y, v, 0, 1, 0, 0, 0, C); M.vert(b, u2, y, v2, 0, 1, 0, 0, 0, C); b.idx.push(k, k + 1, k + 2);
      }
      top('gloss', red, 0, y2, 0, 0.3, d);
      ring('gloss', blue, 0, y2, 0, Math.min(4.5, w * 0.1), -0.06);
      for (const s of [-1, 1]) {
        const gl = s * (hw - goalInset(w)), off = Math.max(0, r - goalInset(w)), half = off ? hd - r + Math.sqrt(r * r - off * off) : hd;
        top('gloss', red, gl, y2, 0, 0.06, half * 2);
        top('gloss', blue, s * w * 0.125, y2, 0, 0.3, d);
        fill('gloss', 0x8cc0e8, gl, y2 - 0.003, 0, Array.from({ length: 13 }, (_, i): [number, number] => { const a = (i / 12) * Math.PI - Math.PI / 2; return [-s * Math.cos(a) * 1.8, -s * Math.sin(a) * 1.8]; }));
        for (const t of [-1, 1]) { ring('gloss', red, s * w * 0.34, y2, t * d * 0.26, Math.min(4.5, w * 0.075), -0.06); fill('gloss', red, s * w * 0.34, y2, t * d * 0.26, outline(0.5, 0.5, 0.25, 3)); }
      }
      return true;
    }
    case 'dasher_boards':
      B('paint', WHITE, 0, 0, 0, w + 0.06, h, d); B('paint', 0xe0b030, 0, 0, 0, w + 0.06, 0.2, d + 0.02); B('paint', 0x24508a, 0, h, 0, w + 0.06, 0.04, d + 0.06);
      B('glass', 0xffffff, 0, h, 0, w + 0.04, 2, 0.03);
      B('metal', STEEL, hw, h, 0, 0.04, 2, 0.05);
      if (w > 3 && tint % 2) { B('paint', tint % 4 === 1 ? NAVY : ORANGE, 0, 0.35, 0, w * 0.6, 0.55, d + 0.02); B('paint', WHITE, 0, 0.56, 0, w * 0.4, 0.1, d + 0.03); }
      return true;
    case 'hockey_goal': {
      const red = 0xc8302a, f = -hd + 0.04, net = 0xdcdcd8;
      for (const s of [-1, 1]) {
        M.rod('gloss', red, [s * (hw - 0.04), 0, f], [s * (hw - 0.04), h, f], 0.06);
        M.rod('paint', net, [s * (hw - 0.04), 0.08, f], [s * (hw - 0.3), 0.08, hd - 0.04], 0.08);
        M.rod('paint', net, [s * (hw - 0.04), h, f], [s * (hw - 0.4), h * 0.85, 0.1], 0.03);
      }
      M.rod('gloss', red, [-hw, h, f], [hw, h, f], 0.06); M.rod('paint', net, [-hw + 0.3, 0.08, hd - 0.04], [hw - 0.3, 0.08, hd - 0.04], 0.08);
      for (let i = 0; i <= 12; i++) { const x = -hw + 0.05 + (i / 12) * (w - 0.1); M.rod('fabric', net, [x, h, f], [x * 0.75, 0.1, hd - 0.04], 0.012); }
      for (let j = 1; j < 8; j++) { const t = j / 8, x = hw * (1 - 0.25 * t); M.rod('fabric', net, [-x, h * (1 - t), f + (d - 0.08) * t], [x, h * (1 - t), f + (d - 0.08) * t], 0.012); }
      return true;
    }
    case 'track_surface': {
      const r = hd, band = Math.min(d * 0.2, 7.2), y = 0.01, tint0 = 0xb04a34;
      if (tint === 1) {
        top('paint', tint0, 0, y, 0, w, d);
        for (let z = -hd; z <= hd + 0.01; z += 1.22) top('paint', WHITE, 0, y + 0.008, z, w, 0.05);
        return true;
      }
      fill('paint', tint0, 0, y, 0, outline(w, d, r, 14));
      const lanes = Math.max(2, Math.round(band / 1.2));
      for (let i = 0; i <= lanes; i++) {
        const o = (i / lanes) * band, pts = outline(w - 2 * o, d - 2 * o, r - o, 14), pts2 = outline(w - 2 * o - 0.12, d - 2 * o - 0.12, r - o - 0.06, 14);
        pts.forEach((p, k) => {
          const q = pts[(k + 1) % pts.length], p2 = pts2[k], q2 = pts2[(k + 1) % pts.length], b = M.buf('paint'), C = rgb(WHITE);
          const v = [p, q, q2, p2].map(([u, s]) => M.vert(b, u, y + 0.008, s, 0, 1, 0, 0, 0, C));
          b.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
        });
      }
      fill('paint', 0x4a5058, 0, y + 0.008, 0, outline(w - 2 * band - 0.12, d - 2 * band - 0.12, r - band - 0.06, 14));
      return true;
    }
    case 'wrestling_mat': {
      const c = tint === 1 ? 0x243e78 : 0x3a5a8c;
      B('paint', c, 0, 0, 0, w, h, d);
      const r = Math.min(hw, hd) * 0.75;
      top('paint', 0x8a93a0, 0, h + 0.006, 0, w - 0.5, d - 0.5); top('paint', c, 0, h + 0.012, 0, w - 0.6, d - 0.6);
      if (tint === 1) { ring('paint', ORANGE, 0, h + 0.018, 0, r, -0.5); for (const s of [-1, 1]) top('paint', WHITE, s * 0.3, h + 0.018, 0, 0.06, 0.9); }
      else for (let x = -hw + 1.8; x < hw - 0.5; x += 1.8) top('paint', 0x2c4874, x, h + 0.018, 0, 0.02, d - 0.6);
      return true;
    }
    case 'yoga_mat':
      B('paint', [0x6a4a8c, 0x2f7a80, 0x3a6aa0, 0xb05a40, 0x5a8a50][tint % 5], 0, 0, 0, w, Math.max(h, 0.012), d);
      return true;
    case 'ballet_barre': {
      const n = Math.max(1, Math.round(w / 1.8));
      for (let i = 0; i <= n; i++) { const x = -hw + 0.2 + (i / n) * (w - 0.4); M.rod('metal', STEEL, [x, h - 0.2, hd], [x, h - 0.02, -hd + 0.03], 0.025); }
      M.rod('wood', 0xb88a58, [-hw, h - 0.02, -hd + 0.03], [hw, h - 0.02, -hd + 0.03], 0.045);
      return true;
    }
    default:
      return fieldModel(M, it, detail, { B, top, F, fill, ring });
  }
}

interface Pen {
  B: (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number) => void;
  top: (m: Mat, c: number, x: number, y: number, z: number, lw: number, ld: number, k?: number, k2?: number) => void;
  F: (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number) => void;
  fill: (m: Mat, c: number, x: number, y: number, z: number, pts: P2[], open?: boolean) => void;
  ring: (m: Mat, c: number, x: number, y: number, z: number, r: number, e: number) => void;
}
const LINE = 0xf2f2ec, TURF = 0x3f7a3a, TURF2 = 0x4a8742, CLAY = 0xb07a50, MESH = 0x24262a;

function fieldModel(M: Mesher, it: Item, detail: boolean, { B, top, F, fill, ring }: Pen): boolean {
  const { w, h, d, tint } = it, hw = w / 2, hd = d / 2, Y = 0.015, Y2 = 0.04;
  const gx = (x: number, len: number, z = 0, e = 0.06, c = LINE) => top('paint', c, x, Y2, z, e, len);
  const gz = (z: number, len: number, x = 0, e = 0.06, c = LINE) => top('paint', c, x, Y2, z, len, e);
  const frame = (e: number, c = LINE) => { gx(-hw, d, 0, e, c); gx(hw, d, 0, e, c); gz(-hd, w, 0, e, c); gz(hd, w, 0, e, c); };
  const oval = (rx: number, rz: number, n = 28): P2[] => Array.from({ length: n }, (_, i): P2 => [Math.cos((i / n) * Math.PI * 2) * rx, Math.sin((i / n) * Math.PI * 2) * rz]);
  const quadBoth = (m: Mat, c: number, p: P3, e1: P3, e2: P3) => { M.quad(m, c, p, e1, e2); M.quad(m, c, p, e2, e1); };
  const netXY = (x0: number, y0: number, z: number, nw: number, nh: number, gap: number, tk = 0.012, col = MESH) => {
    const nu = Math.max(1, Math.round(nw / gap)), nv = Math.max(1, Math.round(nh / gap));
    for (let i = 0; i <= nu; i++) quadBoth('paint', col, [x0 + (i / nu) * nw - 0.006, y0, z], [tk, 0, 0], [0, nh, 0]);
    for (let j = 0; j <= nv; j++) quadBoth('paint', col, [x0, y0 + (j / nv) * nh, z], [nw, 0, 0], [0, tk, 0]);
  };
  const netZY = (x: number, y0: number, z0: number, nd: number, nh: number, gap: number, tk = gap > 0.5 ? 0.03 : 0.016) => {
    const nu = Math.max(1, Math.round(nd / gap)), nv = Math.max(1, Math.round(nh / gap));
    for (let i = 0; i <= nu; i++) quadBoth('paint', MESH, [x, y0, z0 + (i / nu) * nd - 0.006], [0, 0, tk], [0, nh, 0]);
    for (let j = 0; j <= nv; j++) quadBoth('paint', MESH, [x, y0 + (j / nv) * nh, z0], [0, 0, nd], [0, tk, 0]);
  };
  switch (it.kind) {
    case 'net_court': {
      const sx = w / [23.77, 18, 13.4, 13.41][tint % 4];
      const fl = [0x2c5c94, 0xd08a48, 0, 0x2c5c94][tint % 4];
      if (tint % 4 === 0 || tint % 4 === 3) { top('paint', 0x3f6e58, 0, Y - 0.005, 0, w + 5 * sx, d + 3.6 * sx); top('paint', fl, 0, Y + 0.004, 0, w, d); }
      else if (fl) top('paint', fl, 0, Y, 0, w, d);
      frame(tint % 4 === 1 ? 0.07 : 0.06);
      if (tint % 4 === 1) { for (const x of [-w / 6, 0, w / 6]) gx(x, d, 0, 0.07); return true; }
      const single = tint % 4 === 0 ? hd * 0.75 : tint % 4 === 2 ? hd * 0.85 : hd, back = tint % 4 === 2 ? hw - 0.76 * sx : hw, near = tint % 4 === 0 ? 6.4 * sx : 2 * sx;
      for (const s of [-1, 1]) {
        if (single < hd) gz(s * single, w);
        gx(s * near, single * 2);
        const a = tint % 4 === 0 ? 0 : near;
        gz(0, back - a, (s * (back + a)) / 2);
        if (back < hw) gx(s * back, d);
      }
      return true;
    }
    case 'sport_net': {
      const nh = tint === 0 ? h - 0.04 : tint === 1 ? 1 : 0.76;
      for (const s of [-1, 1]) {
        B('paint', tint === 0 ? 0x23402e : DARK, s * (hw - 0.05), 0, 0, 0.09, h + 0.03, 0.09);
        if (tint === 1) { B('fabric', NAVY, s * (hw - 0.05), 0.05, 0, 0.24, 1.8, 0.24); B('glow', 0xe8e8e0, s * (hw - 0.5), h - 1, 0, 0.02, 1.8, 0.02); }
      }
      if (tint === 0) netXY(-hw + 0.1, 0.05, 0, w - 0.2, nh - 0.05, 0.08, 0.04, 0x30343a);
      else netXY(-hw + 0.1, h - nh, 0, w - 0.2, nh, detail ? 0.18 : 0.4);
      B('paint', LINE, 0, h - 0.07, 0, w - 0.1, 0.07, 0.04);
      if (tint === 1) B('paint', LINE, 0, h - nh, 0, w - 0.2, 0.05, 0.03);
      return true;
    }
    case 'wall_court': {
      const red = 0xc0302a, at = tint === 1 ? 0.06 : -hd + d * 0.44, e = 0.05;
      gz(at, w, 0, e, red);
      if (tint === 1) gx(0, hd - at, (at + hd) / 2, e, red);
      else {
        gz(at + d * 0.125, w, 0, e, red); gz(at + d * 0.375, w, 0, e, red);
        for (const s of [-1, 1]) gx(s * (hw - 0.5), d * 0.125, at + d * 0.0625, e, red);
      }
      return true;
    }
    case 'wall_court_front': {
      const red = 0xc0302a;
      F('paint', 0xf0eee8, 0, 0, -0.012, w, h);
      F('paint', red, 0, 0.46, -0.018, w, 0.05); if (tint === 1) F('paint', 0xd8d6d0, 0, 0, -0.018, w, 0.46);
      F('paint', red, 0, h - 0.25, -0.018, w, 0.05);
      if (tint === 1) F('paint', red, 0, Math.min(1.78, h * 0.45), -0.018, w, 0.05);
      return true;
    }
    case 'pitch': {
      if (tint !== 2) { const n = tint === 0 ? 24 : Math.max(4, Math.min(16, Math.round(w / 6))); for (let i = 0; i < n; i++) top('paint', i % 2 ? TURF : TURF2, -hw + ((i + 0.5) * w) / n, Y, 0, w / n, d); }
      if (tint === 3) return true;
      const e = tint === 0 ? 0.12 : 0.08;
      frame(e);
      if (tint === 0) {
        const yd = w / 120;
        for (let i = 2; i <= 22; i++) gx(-hw + i * 5 * yd, d, 0, i === 12 ? 0.2 : i === 2 || i === 22 ? 0.22 : e);
        for (const s of [-1, 1]) {
          top('paint', s < 0 ? ORANGE : NAVY, s * (hw - 5 * yd), Y + 0.005, 0, 10 * yd, d);
          for (let i = 11; i < 110; i++) if (detail && i % 5) { gx(-hw + i * yd, 0.6, s * d * 0.17, 0.1); gx(-hw + i * yd, 0.6, s * (hd - 0.6), 0.1); }
        }
        top('paint', ORANGE, 0, Y2 + 0.006, 0, w * 0.035, d * 0.16); top('paint', ORANGE, 0, Y2 + 0.006, -d * 0.08, w * 0.055, d * 0.03); top('paint', ORANGE, 0, Y2 + 0.006, d * 0.08, w * 0.055, d * 0.03);
      } else {
        gx(0, d, 0, e, tint === 2 ? 0x24508a : LINE); ring('paint', tint === 2 ? 0x24508a : LINE, 0, Y2, 0, d * 0.16, -e);
        for (const s of [-1, 1]) { const l = w * 0.12; gx(s * (hw - l), d * 0.5, 0, e); for (const t of [-1, 1]) gz(t * d * 0.25, l, s * (hw - l / 2), e); }
      }
      return true;
    }
    case 'goalposts': {
      const bar = Math.min(3.05, h * 0.5), gold = 0xf0c020, z = -hd + 0.08;
      M.rod('gloss', gold, [0, 0, hd - 0.1], [0, bar - 0.6, hd - 0.1], 0.18); M.rod('gloss', gold, [0, bar - 0.6, hd - 0.1], [0, bar, z + 0.4], 0.16); M.rod('gloss', gold, [0, bar, z + 0.4], [0, bar, z], 0.16);
      M.rod('gloss', gold, [-hw, bar, z], [hw, bar, z], 0.13);
      for (const s of [-1, 1]) M.rod('gloss', gold, [s * (hw - 0.06), bar, z], [s * (hw - 0.06), h, z], 0.12);
      M.cyl('fabric', NAVY, 0, 0, hd - 0.1, 0.25, 1.8);
      return true;
    }
    case 'play_goal': {
      for (const s of [-1, 1]) {
        B('paint', LINE, s * (hw - 0.05), 0, -hd + 0.05, 0.1, h, 0.1);
        M.rod('paint', LINE, [s * (hw - 0.05), h, -hd + 0.05], [s * (hw - 0.05), h, 0], 0.05); M.rod('paint', LINE, [s * (hw - 0.05), h, 0], [s * (hw - 0.05), 0, hd - 0.03], 0.05);
        netZY(s * (hw - 0.05), 0, -hd + 0.05, hd, h, 0.25);
        B('paint', LINE, s * (hw - 0.05), 0, 0, 0.05, 0.05, d);
      }
      B('paint', LINE, 0, h - 0.1, -hd + 0.05, w, 0.1, 0.1);
      const n = Math.round(w / 0.25);
      for (let i = 0; i <= n; i++) M.rod('fabric', 0xd8d8d4, [-hw + 0.05 + (i / n) * (w - 0.1), h, 0], [-hw + 0.05 + (i / n) * (w - 0.1), 0.02, hd - 0.03], 0.015);
      for (let j = 1; j < 7; j++) M.rod('fabric', 0xd8d8d4, [-hw + 0.05, (h * j) / 7, (hd - 0.03) * (1 - j / 7)], [hw - 0.05, (h * j) / 7, (hd - 0.03) * (1 - j / 7)], 0.015);
      return true;
    }
    case 'infield': {
      top('paint', TURF, 0, Y, 0, w, d);
      const home = 2.5 - hw, run = Math.min(w - 3, hd - 0.3), r = Math.min(run / 2.25, 19.4), cx = home + r, k = r / 19.4;
      fill('paint', CLAY, home, Y + 0.008, 0, Array.from({ length: 25 }, (_, i): P2 => { const a = -Math.PI / 4 + (i / 24) * (Math.PI / 2); return [Math.cos(a) * r * 2.25, Math.sin(a) * r * 2.25]; }), true);
      fill('paint', TURF2, cx, Y + 0.016, 0, [[r * 0.78, 0], [0, r * 0.78], [-r * 0.78, 0], [0, -r * 0.78]]);
      fill('paint', CLAY, cx - r * 0.05, Y2, 0, oval(2.7 * k + 0.2, 2.7 * k + 0.2, 18));
      for (const [x, z] of [[home, 0], [cx, r], [cx + r, 0], [cx, -r]]) B('paint', LINE, x, 0, z, 0.4, 0.06, 0.4);
      M.quad('paint', LINE, [home, Y2, 0], [run, 0, run], [0.12, 0, -0.12]);
      M.quad('paint', LINE, [home, Y2, 0], [0.12, 0, 0.12], [run, 0, -run]);
      return true;
    }
    case 'cage_tunnel': {
      const gap = detail ? 0.7 : 1.2;
      for (const s of [-1, 1]) { netZY(s * hw, 0, -hd, d, h, gap); for (let z = -hd; z <= hd + 0.01; z += d / Math.max(1, Math.round(d / 5))) B('metal', STEEL, s * hw, 0, z, 0.05, h, 0.05); B('metal', STEEL, s * hw, h, 0, 0.05, 0.05, d); }
      netXY(-hw, 0, hd, w, h, gap);
      quadBoth('fabric', 0x4a5a50, [-hw, 0, hd - 0.05], [w, 0, 0], [0, h, 0]);
      for (let z = -hd; z <= hd; z += gap * 1.5) quadBoth('paint', MESH, [-hw, h, z], [w, 0, 0], [0, 0, 0.03]);
      for (let x = -hw; x <= hw; x += gap * 1.5) quadBoth('paint', MESH, [x, h, -hd], [0.03, 0, 0], [0, 0, d]);
      top('paint', TURF2, 0, Y + 0.008, 0, w, d);
      B('paint', LINE, 0, 0, hd - 2, 0.43, 0.03, 0.43); top('paint', LINE, 0, 0.03, -hd + Math.min(3, d * 0.2), 0.6, 0.15);
      return true;
    }
    case 'backstop':
      for (let x = -hw; x <= hw + 0.01; x += w / Math.max(1, Math.round(w / 4))) B('metal', STEEL, x, 0, 0, 0.07, h, 0.07);
      B('metal', STEEL, 0, h, 0, w, 0.06, 0.06);
      netXY(-hw, 0, 0, w, h, detail ? 0.4 : 0.8);
      B('fabric', NAVY, 0, 0, 0, w, 1.2, 0.1);
      return true;
    case 'putting_green':
      fill('paint', 0x5e9a48, 0, Y + 0.008, 0, oval(hw, hd, 32)); fill('paint', 0x74b458, 0, Y + 0.018, 0, oval(hw * 0.9, hd * 0.88, 32));
      if (tint === 1) fill('paint', 0xd8c8a0, hw * 0.1, Y + 0.008, hd * 1.32, oval(hw * 0.45, hd * 0.28));
      return true;
    case 'golf_flag':
      fill('paint', 0x101010, 0, 0.05, 0, oval(0.08, 0.08, 10));
      M.rod('paint', LINE, [0, 0, 0], [0, h, 0], 0.02);
      quadBoth('fabric', tint % 2 ? 0xd83a2a : 0xf0c020, [0, h - 0.3, 0], [0.42, 0, 0], [0, 0.28, 0]);
      return true;
    case 'range_bay': {
      top('paint', TURF, 0, Y + 0.006, 0, 1.6, 1.6); fill('paint', LINE, 0, 0.04, 0, oval(0.03, 0.03, 6));
      for (const s of [-1, 1]) { if (tint === 1) B('fabric', 0x1c1e22, s * (hw - 0.05), 0, 0, 0.1, h, d); else { B('paint', DARK, s * (hw - 0.03), 0, 0.6, 0.05, 1.8, 1.4); } }
      if (tint === 1) { B('fabric', 0x1c1e22, 0, 0, hd - 0.05, w, h, 0.1); B('fabric', 0x1c1e22, 0, h - 0.1, 0, w, 0.1, d); F('glow', 0x6aa0d8, 0, 0.9, hd - 0.11, w - 0.3, h - 1.1); F('glow', 0x4a8a3a, 0, 0.1, hd - 0.11, w - 0.3, 0.8); }
      else B('glow', 0x34506a, hw - 0.5, 0.9, 1.2, 0.5, 0.35, 0.05);
      return true;
    }
    case 'ring_floor':
      fill('paint', 0xa88a64, 0, Y, 0, outline(w, d, Math.min(3, hd * 0.3)));
      return true;
    case 'ring_fence':
      B('wood', 0xe4e0d6, 0, 0, 0, w, 0.7, 0.06); B('wood', 0x2e5a40, 0, 0.7, 0, w, 0.04, d);
      B('wood', 0xe4e0d6, 0, h - 0.1, 0, w, 0.1, 0.05); B('wood', 0xe4e0d6, 0, (h + 0.6) / 2, 0, w, 0.1, 0.04);
      for (const s of [-1, 0, 1]) B('wood', 0xe4e0d6, s * (hw - 0.05), 0, 0, 0.1, h, d);
      return true;
    case 'parallel_bars':
      for (const s of [-1, 1]) { M.rod('wood', 0xc8a070, [s * 0.28, h, -hd], [s * 0.28, h, hd], 0.04); for (const t of [-1, 1]) B('metal', STEEL, s * 0.28, 0, t * (hd - 0.4), 0.04, h, 0.04); }
      return true;
    case 'beam':
      B('fabric', 0xc8b090, 0, h - 0.14, 0, 0.11, 0.14, d);
      for (const t of [-1, 1]) { B('metal', STEEL, 0, 0, t * (hd - 0.8), 0.07, h - 0.14, 0.07); B('metal', STEEL, 0, 0, t * (hd - 0.8), 0.8, 0.06, 0.1); }
      return true;
    case 'vault':
      B('metal', STEEL, 0, 0, 0, 0.25, h - 0.3, 0.35); M.soft('fabric', 0xc8b090, 0, h - 0.35, 0, w, 0.35, d, 0.12); B('paint', 0x2c4c90, 0, 0, -hd - 0.8, 0.6, 0.2, 1.2);
      return true;
    case 'bowling_pair': {
      const n = tint === 1 ? 1 : 2, lw = w / n, ap = Math.min(4, d * 0.22);
      for (let i = 0; i < n; i++) {
        const x = -hw + (i + 0.5) * lw;
        B('gloss', 0xd8b080, x, 0, 0, lw - 0.45, 0.04, d);
        for (const s of [-1, 1]) top('gloss', 0x4a4c50, x + s * (lw / 2 - 0.13), 0.02, ap / 2, 0.22, d - ap);
        top('gloss', 0xd8b080, x, 0.041, -hd + ap / 2, lw, ap);
        top('paint', 0x802020, x, 0.045, -hd + ap, lw - 0.45, 0.03);
        for (let a = -2; a <= 2; a++) top('paint', 0x6a4020, x + a * 0.17, 0.045, -hd + ap + d * 0.2 - Math.abs(a) * 0.2, 0.05, 0.3);
        for (let row = 0; row < 4; row++) for (let j = 0; j <= row; j++) M.cyl('gloss', 0xf4f4f0, x + (j - row / 2) * 0.26, 0.04, hd - 1.5 + row * 0.24, 0.06, 0.38, 0.03, 6);
        B('paint', 0x101012, x, 0, hd - 0.2, lw, 1, 0.4);
      }
      B('paint', NAVY, 0, 0.75, hd - 1.9, w, h - 0.75, 0.08); F('paint', ORANGE, 0, (h + 0.5) / 2, hd - 1.95, w * 0.8, 0.25);
      for (const s of [-1, 1]) B('paint', 0x30343a, s * (hw - 0.03), 0, hd - 1, 0.06, 1, 2);
      B('gloss', 0x30343a, 0, 0, -hd + 0.9, 0.5, 0.6, 1.1);
      for (let i = 0; i < 3; i++) M.ball('gloss', [0xa02a40, 0x2a60b0, 0x3a8a50][i], 0, 0.7, -hd + 0.6 + i * 0.26, 0.11);
      M.box('glow', 0x3a6aa8, 0, h - 0.8, -hd + ap * 0.6, Math.min(1.2, w), 0.5, 0.06);
      return true;
    }
    case 'engine_truck': return true;
    case 'hay_stack':
      for (const s of [-1, 1]) B('fabric', 0xc8a858, s * hw / 2, 0, 0, hw - 0.02, h / 2, d);
      B('fabric', 0xb89848, 0, h / 2, 0, hw, h / 2, d);
      return true;
    case 'backdrop':
      F('paint', tint === 1 ? 0x2fae48 : 0xdadad6, 0, 0, hd, w, h); top('paint', tint === 1 ? 0x2fae48 : 0xdadad6, 0, 0.015, 0, w, d);
      return true;
    case 'prayer_rows':
      top('fabric', 0x2e5e48, 0, 0.008, 0, w, d);
      for (let z = -hd + 1.2; z < hd - 0.3; z += 1.3) gz(z, w, 0, 0.06, 0xc8a860);
      return true;
    case 'torah_cabinet':
      B('wood', 0x6a4428, 0, 0, 0, w, h * 0.9, d); B('wood', 0x4a2e1a, 0, h * 0.9, 0, w + 0.16, h * 0.08, d + 0.08);
      F('fabric', 0x24346a, 0, h * 0.2, -hd - 0.01, w * 0.75, h * 0.62); F('fabric', 0xc8a040, 0, h * 0.72, -hd - 0.015, w * 0.6, 0.05);
      return true;
    case 'minbar_steps':
      for (let i = 0; i < 4; i++) B('wood', 0x7a5030, 0, 0, hd - ((4 - i) * d) / 8, w, 0.22 * (i + 1), ((4 - i) * d) / 4);
      for (const s of [-1, 1]) { B('wood', 0x5a3820, s * (hw - 0.04), 0, hd - 0.05, 0.08, h, 0.08); B('wood', 0x5a3820, s * (hw - 0.04), 0, hd - d / 4, 0.08, h, 0.08); }
      B('wood', 0x7a5030, 0, h - 0.15, hd - d / 8, w + 0.06, 0.15, d / 4 + 0.1);
      return true;
    default:
      return false;
  }
}
