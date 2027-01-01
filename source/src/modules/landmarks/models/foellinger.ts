import type { XZ } from '../../../core/data.ts';
import { Edge, M, area, circle, edgesOf, mat, offset, rect, sides, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const brick = mat('brick', 0x8a5140);
const brickDark = mat('brick', 0x744232);
const brickArch = mat('brick', 0x7a4535);
const lime = mat('stone', 0xd8d2c4);
const trim = mat('plain', 0xd6d0c2, { r: 0.8 });
const trimShade = mat('plain', 0xbab3a5, { r: 0.8 });
const groove = mat('plain', 0x9f988b, { r: 0.8 });
const field = mat('plain', 0xc4bdad, { r: 0.8, glow: 0.12 });
const shaft = mat('plain', 0xd9d4c8, { r: 0.75 });
const base = mat('stone', 0xbdb8ad);
const stair = mat('concrete', 0xbcb8ae);
const apron = mat('concrete', 0xb4b0a6);
const verd = mat('plain', 0x63a08a, { r: 0.6, m: 0.15 });
const verdDark = mat('plain', 0x4a7c6c, { r: 0.6, m: 0.15 });
const domeM = mat('metal', 0x66727c, { r: 0.65, m: 0.15 });
const rib = mat('plain', 0x7c878e, { r: 0.65, m: 0.15 });
const domeDark = mat('plain', 0x3a3f44, { r: 0.6, m: 0.2 });
const paleRoof = mat('metal', 0xa3aab2, { r: 0.55, m: 0.2 });
const flatRoof = mat('concrete', 0x6c6666);
const oak = mat('plain', 0xa88662, { r: 0.55 });
const sash = mat('plain', 0xd8cdb2, { r: 0.5 });
const glass = mat('glass', 0x55544c, { glow: 0.8, r: 0.25, m: 0.35 });
const lobby = mat('glass', 0x3e464c, { glow: 1.1 });
const fan = mat('glass', 0x4a5056, { glow: 1.6 });
const inlayDark = mat('plain', 0x5a4c44, { r: 0.5 });
const inlay = mat('plain', 0xd9d2bc, { r: 0.5 });
const inlayGold = mat('plain', 0xc9b584, { r: 0.5 });
const post = mat('plain', 0x5f7062, { r: 0.5, m: 0.3 });
const bulb = mat('plain', 0xc8bca4, { glow: 3 });
const globe = mat('plain', 0xf0ece2, { glow: 3 });
const finial = mat('plain', 0x7d918a, { r: 0.5, m: 0.2 });
const oculus = mat('plain', 0xa9aeb0, { glow: 1 });
const litRing = mat('plain', 0x4a4e52, { r: 0.6, glow: 0.8 });
const lit = mat('plain', 0x7c878e, { r: 0.6, glow: 1.6 });

const CX = 1.7, CZ = 173.8, R = 18.45, FZ = 147.6;
const HALF = 14.8, LOG = 9.5, BAY = 6.25, PAIR = 3.125;
const COLS = [-8.6, -3.9, -2.35, 2.35, 3.9, 8.6];
const BACK = FZ + 2.7, SOUTH = 161.5;
const WZ0 = 148.9, WZ1 = 159.7, WC = (WZ0 + WZ1) / 2;
const RZ0 = 183.5, RZ1 = 199;
const TAU = Math.PI * 2;

type Keep = (x: number, z: number) => boolean;
function sweep(k: Kit, m: Mat, ring: XZ[], prof: P2[], smooth = false, keep?: Keep) {
  const r = area(ring) > 0 ? [...ring].reverse() : ring;
  const rows = prof.map(([d, y]) => offset(r, d).map(([x, z]): V3 => [x, y, z]));
  for (let j = 0; j < rows.length - 1; j++) {
    const a = rows[j], b = rows[j + 1];
    if (smooth && !k.lo) k.grid(m, [[...a, a[0]], [...b, b[0]]], { wrap: true });
    else for (let i = 0; i < r.length; i++) {
      const n = (i + 1) % r.length;
      if (!keep || keep((r[i][0] + r[n][0]) / 2, (r[i][1] + r[n][1]) / 2)) k.quad(m, a[i], a[n], b[n], b[i]);
    }
  }
}

const oval = (cx: number, cy: number, rx: number, ry: number, z: number, n: number): V3[] =>
  Array.from({ length: n }, (_, i): V3 => [cx + Math.cos((i / n) * TAU) * rx, cy + Math.sin((i / n) * TAU) * ry, z]);

function disc(k: Kit, m: Mat, cx: number, cy: number, r: number, z0: number, z1: number, n = k.pick(14, 8, 4), side = m) {
  const a = oval(cx, cy, r, r, z0, n), b = oval(cx, cy, r, r, z1, n);
  k.poly(m, b);
  if (k.hi && z1 - z0 > 0.01) for (let i = 0; i < n; i++) { const j = (i + 1) % n; k.quad(side, a[i], a[j], b[j], b[i]); }
}

function ring2(k: Kit, m: Mat, cx: number, cy: number, r0: number, r1: number, z: number, d = 0.05, n = k.pick(18, 10, 6)) {
  const i0 = oval(cx, cy, r0, r0, z + d, n), o1 = oval(cx, cy, r1, r1, z + d, n), o0 = oval(cx, cy, r1, r1, z, n), ib = oval(cx, cy, r0, r0, z, n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    k.quad(m, i0[i], o1[i], o1[j], i0[j]);
    if (k.hi && d > 0) { k.quad(m, o0[i], o0[j], o1[j], o1[i]); k.quad(m, i0[i], i0[j], ib[j], ib[i]); }
  }
}

const lozenge = (k: Kit, m: Mat, cx: number, cy: number, rx: number, ry: number, z: number) => k.poly(m, [[cx + rx, cy, z], [cx, cy + ry, z], [cx - rx, cy, z], [cx, cy - ry, z]]);

function bar(k: Kit, m: Mat, a: P2, b: P2, w: number, z: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, ox = (-dy / l) * w / 2, oy = (dx / l) * w / 2;
  k.quad(m, [a[0] - ox, a[1] - oy, z], [b[0] - ox, b[1] - oy, z], [b[0] + ox, b[1] + oy, z], [a[0] + ox, a[1] + oy, z]);
}

function tilePanel(k: Kit, cx: number, cy: number, w: number, h: number, z = 0) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2;
  if (k.lo) { k.panel(inlay, x0, y0, x1, y1, z + 0.08); return; }
  const f = z + 0.06;
  if (k.hi) k.box(tint(brickArch, 1.15), x0 - 0.14, y0 - 0.14, z, x1 + 0.14, y1 + 0.14, f, 'n');
  k.panel(inlayDark, x0, y0, x1, y1, f + 0.03);
  const b = h * 0.14;
  k.panel(inlay, x0 + b, y0 + b, x1 - b, y1 - b, f + 0.06);
  if (!k.hi) return;
  const r = h * 0.36, n = Math.max(1, Math.floor((w / 2 - r) / (h * 0.55)));
  for (const s of [-1, 1]) for (let i = 0; i < Math.min(n, 2); i++) {
    const x = cx + s * (r + h * 0.12 + (i + 0.5) * ((w / 2 - b - r - h * 0.12) / Math.min(n, 2)));
    lozenge(k, inlayDark, x, cy, h * 0.34, h * 0.36, f + 0.09);
    lozenge(k, inlayGold, x, cy, h * 0.22, h * 0.24, f + 0.12);
  }
  disc(k, inlayDark, cx, cy, r + 0.05, f + 0.09, f + 0.09, 12);
  disc(k, inlayGold, cx, cy, r - 0.03, f + 0.12, f + 0.12, 12);
}

function stonePanel(k: Kit, cx: number, y: number, w: number, h: number, kind: 'ring' | 'lozenge') {
  const x0 = cx - w / 2, x1 = cx + w / 2, cy = y + h / 2;
  if (k.lo) { k.panel(field, x0, y, x1, y + h, 0.08); return; }
  k.relief(field, x0, y, x1, y + h, 0.1);
  k.relief(trim, x0 - 0.18, y - 0.2, x1 + 0.18, y, 0.26);
  for (const [inset, t, d] of k.hi ? [[0, 0.26, 0.17], [0.42, 0.08, 0.14]] : [[0, 0.26, 0.17]]) {
    const a = x0 + inset, b = x1 - inset, c = y + inset, e = y + h - inset;
    k.relief(trim, a, c, a + t, e, d - 0.1, 0.1); k.relief(trim, b - t, c, b, e, d - 0.1, 0.1);
    k.relief(trim, a + t, c, b - t, c + t, d - 0.1, 0.1); k.relief(trim, a + t, e - t, b - t, e, d - 0.1, 0.1);
  }
  const r = Math.min(w, h) * 0.27;
  if (kind === 'ring') { ring2(k, groove, cx, cy, r - 0.03, r, 0.13, 0); ring2(k, trim, cx, cy, r, r + 0.1, 0.1, k.hi ? 0.07 : 0.05); }
  else { lozenge(k, groove, cx, cy, r * 1.25, r * 1.15, 0.13); lozenge(k, trim, cx, cy, r, r * 0.9, 0.16); }
}

function sashWindow(k: Kit, cx: number, y: number, w: number, h: number, d: number) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h;
  k.panel(glass, x0, y, x1, y1, 0.04);
  if (k.lo) return;
  k.relief(trim, x0 - 0.16, y - 0.2, x1 + 0.16, y, d + 0.14);
  k.panel(sash, x0, y + h * 0.5 - 0.05, x1, y + h * 0.5 + 0.05, 0.08);
  if (!k.hi) return;
  const f = 0.1;
  k.relief(sash, x0, y, x0 + f, y1, 0.1); k.relief(sash, x1 - f, y, x1, y1, 0.1);
  k.relief(sash, x0 + f, y, x1 - f, y + f, 0.1); k.relief(sash, x0 + f, y1 - f, x1 - f, y1, 0.1);
}

function skin(k: Kit, m: Mat, x0: number, x1: number, y0: number, y1: number, holes: [number, number, number, number][], d: number) {
  if (k.lo) return;
  let y = y0;
  for (const [a, b, c, e] of holes) {
    if (b > y + 0.01) k.box(m, x0, y, 0, x1, b, d, y === y0 ? 'bn' : 'n');
    k.box(m, x0, b, 0, a, e, d, 'bnt'); k.box(m, c, b, 0, x1, e, d, 'bnt');
    y = e;
  }
  if (y1 > y + 0.01) k.box(m, x0, y, 0, x1, y1, d, 'n');
}

function dentils(k: Kit, x0: number, x1: number, y: number, h: number, z: number, pitch = 0.26) {
  if (!k.hi) return;
  k.panel(tint(trimShade, 0.8), x0, y, x1, y + h, z + 0.02);
  const n = Math.round((x1 - x0) / pitch), p = (x1 - x0) / n, w = p * 0.3, zz = z + h * 0.7;
  for (let i = 0; i < n; i++) {
    const c = x0 + (i + 0.5) * p;
    k.panel(trim, c - w, y, c + w, y + h, zz);
    k.quad(trim, [c + w, y, zz], [c + w, y, z], [c + w, y + h, z], [c + w, y + h, zz]);
    k.quad(trim, [c - w, y, z], [c - w, y, zz], [c - w, y + h, zz], [c - w, y + h, z]);
  }
}

function entablature(k: Kit, ring: XZ[], y: number, s: number, attic: boolean, smooth = false, keep?: Keep) {
  const E = (m: Mat, p: P2[]) => sweep(k, m, ring, p.map(([d, h]): P2 => [d * s, y + h * s]), smooth, keep);
  const top = 2.65 * s + y;
  if (k.lo) {
    E(lime, attic ? [[0.12, 0], [0.15, 1.9], [0.7, 2.3], [0.06, 2.65 + 0.65 / s]] : [[0.12, 0], [0.15, 1.9], [0.7, 2.4], [0, 2.7]]);
    return top;
  }
  if (k.hi) {
    E(trim, [[-0.1, 0], [0.04, 0], [0.04, 0.22], [0.08, 0.22], [0.08, 0.44], [0.12, 0.46], [0.12, 0.66], [0.2, 0.74], [0.2, 0.82], [0.1, 0.82]]);
    E(lime, [[0.1, 0.82], [0.1, 1.72], [0.18, 1.8]]);
    E(trim, [[0.18, 2.02], [0.3, 2.1], [0.72, 2.14], [0.72, 2.4], [0.78, 2.44], [0.9, 2.56], [0.9, 2.65], [-0.1, 2.68]]);
    E(trimShade, [[0.18, 1.8], [0.18, 2.02]]);
  } else {
    E(trim, [[-0.05, 0], [0.2, 0], [0.2, 0.82], [0.1, 0.84]]);
    E(lime, [[0.1, 0.84], [0.1, 1.78], [0.18, 1.8]]);
    E(trimShade, [[0.18, 1.8], [0.18, 2.05]]);
    E(trim, [[0.18, 2.05], [0.75, 2.14], [0.9, 2.65], [-0.1, 2.68]]);
  }
  if (attic) sweep(k, lime, ring, [[0.1, top - 0.02], [0.1, top + 0.58], [0.0, top + 0.66]], smooth);
  return top;
}

function copperCornice(k: Kit, ring: XZ[], y: number, smooth = false, keep?: Keep) {
  if (k.lo) { sweep(k, verd, ring, [[0.2, y - 0.05], [0.55, y + 0.65], [0, y + 0.7]], smooth, keep); return; }
  sweep(k, verdDark, ring, [[-0.05, y], [0.12, y + 0.02], [0.14, y + 0.12]], smooth, keep);
  sweep(k, verd, ring, k.hi ? [[0.14, y + 0.12], [0.42, y + 0.18], [0.44, y + 0.36], [0.52, y + 0.42], [0.56, y + 0.58], [0.5, y + 0.65], [0.1, y + 0.68]] : [[0.14, y + 0.12], [0.44, y + 0.2], [0.56, y + 0.6], [0.1, y + 0.68]], smooth, keep);
  sweep(k, verd, ring, k.hi ? [[0.1, y + 0.68], [0.0, y + 0.85], [-0.5, y + 0.85], [-0.5, y - 0.4]] : [[0.1, y + 0.68], [-0.5, y + 0.85], [-0.5, y - 0.4]], smooth, keep);
}

function foundation(k: Kit, ring: XZ[], y: number, smooth = false, keep?: Keep) {
  if (k.lo) { sweep(k, base, ring, [[0.2, -3], [0.2, y]], smooth, keep); return; }
  sweep(k, base, ring, [[0.12, -3], [0.12, y - 0.42]], smooth, keep);
  sweep(k, trim, ring, k.hi ? [[0.12, y - 0.42], [0.24, y - 0.36], [0.24, y - 0.12], [0.14, y], [-0.05, y + 0.06]] : [[0.22, y - 0.45], [0.22, y - 0.05], [-0.05, y + 0.06]], smooth, keep);
}

function recess(k: Kit, cx: number, hw: number, y0: number, y1: number) {
  if (k.lo) { k.panel(brickDark, cx - hw, y0, cx + hw, y1, 0.1); return; }
  k.panel(brickDark, cx - hw, y0, cx + hw, y1, k.hi ? 0.04 : 0.07);
  if (!k.hi) return;
  const t = 0.3, d = 0.16;
  k.box(brick, cx - hw - t, y0, -0.05, cx - hw, y1, d, 'bntw'); k.box(brick, cx + hw, y0, -0.05, cx + hw + t, y1, d, 'bnte');
  k.box(brick, cx - hw - t, y1, -0.05, cx + hw + t, y1 + t, d, 'new'); k.box(brick, cx - hw - t, y0 - t, -0.05, cx + hw + t, y0, d, 'bnew');
  k.panel(tint(brickDark, 0.8), cx - hw, y1 - 0.22, cx + hw, y1, 0.08);
}

function blindBay(k: Kit, cx: number, w: number, y0: number, y1: number, lower: boolean) {
  const mid = y0 + (y1 - y0) * 0.6, hw = w * 0.28, z = k.pick(0.1, 0.11, 0.12);
  if (lower) {
    recess(k, cx, hw, y0 + 0.9, mid - 0.75);
    k.relief(trim, cx - hw - 0.2, mid - 0.4, cx + hw + 0.2, mid - 0.12, 0.2);
  }
  recess(k, cx, hw, mid + 0.7, y1 - 1.6);
  k.panel(trim, cx - hw - 0.15, y1 - 1.0, cx + hw + 0.15, y1 - 0.62, z);
}

function lyre(k: Kit, x: number, y: number, z: number, s = 1) {
  const P = (a: number, b: number): P2 => [x + a * s, y + b * s];
  const half: P2[] = [[1.0, 0], [1.02, 0.2], [0.9, 0.3], [0.62, 0.3], [0.46, 0.45], [0.36, 0.7], [0.36, 0.9], [0.5, 0.98], [0.5, 1.12], [0.38, 1.2], [0.24, 1.12], [0.12, 1.18], [0.06, 1.38]];
  const out = [...half.map(([a, b]) => P(a, b)), ...[...half].reverse().map(([a, b]) => P(-a, b))];
  if (!k.hi) { k.extrude(verd, [P(0.9, 0), P(0.4, 0.55), P(0.3, 1.25), P(-0.3, 1.25), P(-0.4, 0.55), P(-0.9, 0)], z - 0.15, z + 0.15); return; }
  k.extrude(verd, out, z - 0.15, z + 0.15, [], true);
  k.panel(verdDark, x - 0.16 * s, y + 0.4 * s, x + 0.16 * s, y + 0.98 * s, z + 0.18);
  for (const b of [-0.07, 0.07]) k.panel(verd, x + (b - 0.025) * s, y + 0.42 * s, x + (b + 0.025) * s, y + 0.96 * s, z + 0.21);
  for (const g of [-1, 1]) { disc(k, verdDark, x + g * 0.62 * s, y + 0.15 * s, 0.11 * s, z + 0.18, z + 0.18, 8); disc(k, verdDark, x + g * 0.36 * s, y + 1.07 * s, 0.07 * s, z + 0.18, z + 0.18, 6); }
}

function column(k: Kit, x: number, y: number, z: number, h: number) {
  const r = 0.6;
  if (k.lo) { k.lathe(shaft, x, y, z, [[r, 0], [r * 0.86, h]], 14); return; }
  k.cbox(shaft, x, y, z, 1.5, 0.25, 1.5);
  const cap = y + h;
  if (k.hi) {
    k.lathe(shaft, x, y, z, [[0.73, 0.25], [0.75, 0.33], [0.68, 0.42], [0.64, 0.47], [0.67, 0.54], [r, 0.6]], 18);
    k.lathe(shaft, x, y, z, [[r, 0.6], [r, h * 0.3], [r * 0.95, h * 0.65], [0.49, h - 0.62]], 18);
    k.lathe(shaft, x, 0, z, [[0.49, cap - 0.62], [0.55, cap - 0.56], [0.52, cap - 0.5], [0.6, cap - 0.36]], 18);
  } else k.lathe(shaft, x, y, z, [[0.74, 0.25], [r, 0.58], [0.49, h - 0.5]], 18);
  k.cbox(shaft, x, cap - 0.14, z, 1.5, 0.14, 1.5, 't');
  k.cbox(shaft, x, cap - 0.42, z, 1.0, 0.28, 1.0, 't');
  k.face(x, z, 0, -1, () => {
    for (const g of [-1, 1]) {
      const vx = g * 0.54, vy = cap - 0.38;
      if (k.hi) {
        k.tube(shaft, [[vx, vy, -0.5], [vx, vy, 0.52]], 0.22, 12);
        ring2(k, trimShade, vx, vy, 0.13, 0.17, 0.55, 0, 10);
        ring2(k, trimShade, vx + g * 0.01, vy, 0.06, 0.1, 0.55, 0, 8);
        k.panel(trimShade, -0.36, cap - 0.24, 0.36, cap - 0.2, 0.53);
      } else k.panel(shaft, vx - 0.21, vy - 0.2, vx + 0.21, vy + 0.24, 0.54);
    }
  });
}

export default {
  key: 'foellinger',
  name: 'Foellinger Auditorium',
  ref: [-20.5, 141.6, 24.5, 200.5],
  match: /^(the )?((helene )?foellinger( auditorium)?)$/,
  alias: ['foellinger_auditorium'],
  height: 16,
  ownCollision: true,
  view: [0, -1],
  doors: [{ at: [CX, 141.6], main: true }],
  doorStyle: { leaf: oak, trim },
  build(k, s) {
    const SW = 19.4, LAND = 2.2;
    let g = -Infinity;
    for (let i = -1; i <= 1; i += 0.5) g = Math.max(g, k.terrain(CX + i * SW / 2, FZ - LAND - 3.5));
    g = Math.min(Math.max(g, -2.5), 4);
    const FL = Math.max(g + 1.4, Math.min(g + 1.7, 1.0));
    const LIFT = Math.max(0, FL - 1.5);
    const CAP = 10.6 + LIFT, COR = CAP + 2.65, ATT = COR + 0.65, EAVE = ATT + 1.9;
    const rise = CAP - FL;
    const L = (f: number) => FL + (f / 9.6) * rise;

    const WOUT = 21.6, BOWX = 12.9, BOWR = WOUT - BOWX;
    const bowA = Math.asin(((WZ1 - WZ0) / 2) / BOWR);
    const drumN = 32, step = TAU / drumN;
    const rear = sides(CX - HALF, RZ0, CX + HALF, RZ1);
    const hosts = [rear.S, rear.E.sub(3.5, rear.E.len), rear.W.sub(0, rear.W.len - 3.5)];
    const tangent = (cx: number, cz: number, nx: number, nz: number, r: number, hw: number) => {
      const tx = cx + nx * r, tz = cz + nz * r;
      return new Edge([tx - nz * hw, tz + nx * hw], [tx + nz * hw, tz - nx * hw]);
    };
    const seat = (d: Door, e: Edge, u: number) => { d.home.doors = d.home.doors.filter((q) => q !== d); d.edge = e; d.u = u; e.doors.push(d); };
    const wingDoors = new Map<number, Edge>(), drumDoors = new Map<number, Door>();
    const apo = (R - 0.2) * Math.cos(step / 2);
    for (const d of s.doors) {
      const [x, z] = d.raw ?? d.at;
      if (z < 151 && Math.abs(x - CX) < 16) { d.done = true; continue; }
      const sg = x < CX ? -1 : 1;
      if (z < WZ1 + 2 && Math.abs(x - CX) > 12) {
        const prev = wingDoors.get(sg);
        if (prev) { d.done = true; continue; }
        const e = tangent(CX + sg * BOWX, WC, sg, 0, BOWR + 0.35, 1.6);
        wingDoors.set(sg, e); seat(d, e, 1.6);
        continue;
      }
      let best: Edge | null = null, bd = Infinity;
      for (const e of hosts) { const q = e.at(Math.min(Math.max(e.u(x, z), 2), e.len - 2)), dd = Math.hypot(q[0] - x, q[1] - z); if (dd < bd) { bd = dd; best = e; } }
      let rel = Math.atan2(z - CZ, Math.abs(x - CX));
      rel = Math.min(Math.max(rel, -0.5), 0.4);
      const fi = Math.floor(rel / step), a = (fi + 0.5) * step, id = sg * (fi + 10);
      const tx = CX + sg * Math.cos(a) * R, tz = CZ + Math.sin(a) * R;
      if (Math.hypot(tx - x, tz - z) < bd) {
        if (drumDoors.has(id)) { d.done = true; continue; }
        drumDoors.set(id, d); seat(d, tangent(CX, CZ, sg * Math.cos(a), Math.sin(a), apo + 0.05, 1.6), 1.6);
      } else if (best) {
        const u = Math.min(Math.max(best.u(x, z), 2), best.len - 2);
        if (!best.clear(u, 2, 1)) d.done = true; else seat(d, best, u);
      }
    }
    const stoop = (d: Door, h: number, w = 1.8) => {
      const [gx, gz] = d.edge.at(d.u, 2.5), y = Math.min(Math.max(k.terrain(gx, gz), -2.5), 5) + h;
      k.on(d.edge, () => {
        k.box(base, d.u - w / 2 - 0.5, -3, -0.5, d.u + w / 2 + 0.5, y - 0.03, 0.01, 'b');
        k.solid(d.u - w / 2 - 0.5, -3, -0.5, d.u + w / 2 + 0.5, y, 0.01);
        k.steps(stair, d.u, w + 1, y, 1.0, 0.33);
      });
      k.door(d, { w, h: 2.5, y, leaf: oak, trim });
      return y;
    };

    const drum = circle(CX, CZ, R, drumN), core = circle(CX, CZ, R - 0.2, drumN);
    const dRing = k.lo ? circle(CX, CZ, R, 16) : drum;
    const dCore = k.lo ? dRing : core;
    const seen: Keep = (_, z) => z > 158;
    sweep(k, brick, dCore, [[0, FL - 0.2], [0, EAVE]], true);
    const BASE = Math.max(FL, Math.min(FL + 0.6, 1.8), Math.min(k.terrain(CX - R, CZ) + 0.5, 2));
    foundation(k, dRing, BASE, true, seen);
    entablature(k, dRing, CAP, 1, true, true, seen);
    copperCornice(k, dRing, EAVE, true, seen);
    k.cap(flatRoof, dRing, EAVE - 0.1);
    k.solidPrism(circle(CX, CZ, R, 32), -3, EAVE);
    for (let i = 0; i < drumN; i++) {
      const a = (i + 0.5) * step, ca = Math.cos(a), sa = Math.sin(a), sg = ca < 0 ? -1 : 1;
      const z = CZ + sa * R;
      if (z < 162.5) continue;
      const low = !(sa > 0 && Math.abs(ca * R) < HALF + 1.2);
      const rel = Math.atan2(sa, Math.abs(ca)), door = drumDoors.get(sg * (Math.round(rel / step - 0.5) + 10));
      const rr = k.lo ? R : apo, hw = rr * Math.tan(step / 2);
      k.face(CX + ca * rr, CZ + sa * rr, ca, sa, () => {
        tilePanel(k, 0, (ATT + EAVE) / 2, 1.9, 0.8);
        if (!low) return;
        blindBay(k, 0, hw * 2, BASE, CAP, !door);
        if (k.mid) {
          k.box(brick, hw - 0.45, BASE, -0.1, hw + 0.45, CAP, 0.2, 'bnt');
          if (k.hi) k.panel(trim, hw - 0.18, CAP - 1.0, hw + 0.18, CAP - 0.65, 0.24);
        }
      });
      if (door) stoop(door, 0.5);
    }

    const Y = (y: number) => y + LIFT;
    const seg = k.pick(60, 56, 40);
    const skirt: P2[] = [[R - 0.5, Y(17.1)], [16.6, Y(18.1)]];
    const crownR = 6.4;
    const sph = 23.2, cyD = Y(26.0) - sph, domeY = (r: number) => cyD + Math.sqrt(sph * sph - r * r);
    const nst = k.pick(9, 5, 3);
    const prof: P2[] = Array.from({ length: nst + 1 }, (_, i) => {
      const t0 = Math.asin(16.2 / sph), t1 = Math.asin((crownR - 0.1) / sph), t = t0 + ((t1 - t0) * i) / nst, r = Math.sin(t) * sph;
      return [r, domeY(r)];
    });
    k.lathe(domeM, CX, 0, CZ, [[R - 0.3, EAVE - 0.3], [R - 0.5, Y(17.0)], skirt[1]], seg);
    k.lathe(litRing, CX, 0, CZ, [skirt[1], [16.25, prof[0][1]]], seg);
    k.lathe(domeM, CX, 0, CZ, prof, seg);
    const on = (a: number, r: number, y: number, o = 0): V3 => {
      const nx = r / sph, ny = (y - cyD) / sph;
      return [CX + Math.cos(a) * (r + nx * o), y + ny * o, CZ - Math.sin(a) * (r + nx * o)];
    };
    const lightDot = (p: V3, a: number, sz: number) => {
      const [x, y, z] = p, ca = Math.cos(a), sa = -Math.sin(a), q = (u: number, v: number, o: number): V3 => [x - sa * u * sz + ca * o * sz, y + v * sz, z + ca * u * sz - sa * o * sz];
      const T = q(0, 1, 0.3), B = q(0, -1, 0), Lf = q(-1, 0, 0), Rt = q(1, 0, 0), F = q(0, 0.3, 1);
      const c: V3 = [ca, 0.8, sa];
      if (k.hi) { k.polyTo(bulb, [Rt, T, F], c); k.polyTo(bulb, [T, Lf, F], c); k.polyTo(bulb, [F, B, Rt], [ca, -0.3, sa]); k.polyTo(bulb, [F, Lf, B], [ca, -0.3, sa]); }
      else k.polyTo(bulb, [B, Rt, T, Lf], c);
    };
    const NR = 24, ribProf = k.lo ? prof : prof.filter((_, i) => !k.hi || i % 2 === 0);
    for (let i = 0; i < NR; i++) {
      const a = (i / NR) * TAU + Math.PI / 2, spoke = i % 2 === 0;
      
      const w = k.pick(0.16, 0.24, 0.5), hgt = k.pick(0.2, 0.25, 0.3), m = spoke ? lit : rib;
      const row = ribProf.map(([r, y]) => {
        const c = on(a, r, y, hgt), b = on(a, r, y, k.lo ? 0.3 : 0.02), tx = Math.sin(a) * w, tz = Math.cos(a) * w;
        return [[b[0] - tx, b[1], b[2] - tz], c, [b[0] + tx, b[1], b[2] + tz]] as V3[];
      });
      for (let j = 0; j < row.length - 1; j++) {
        const A = row[j], B = row[j + 1], up: V3 = [Math.cos(a), 1, -Math.sin(a)];
        if (k.lo) { k.polyTo(m, [A[0], A[2], B[2], B[0]], up); continue; }
        k.polyTo(m, [A[0], A[1], B[1], B[0]], up); k.polyTo(m, [A[1], A[2], B[2], B[1]], up);
      }
      if (spoke && k.hi) for (let j = 0; j < 15; j++) {
        const t0 = Math.asin(16.0 / sph), t1 = Math.asin(7.0 / sph), r = Math.sin(t0 + ((t1 - t0) * j) / 14) * sph;
        lightDot(on(a, r, domeY(r), 0.26), a, 0.2);
      }
    }
    const CR0 = prof[nst][1] - 0.1, CR1 = CR0 + 1.05;
    const band = (n: number, r: number, y: number) => {
      k.lathe(litRing, CX, 0, CZ, k.hi ? [[r, y - 0.3], [r, y + 0.1], [r - 0.6, y + 0.2]] : [[r, y], [r - 0.6, y + 0.35]], seg);
      const cnt = k.hi ? n : 0;
      for (let i = 0; i < cnt; i++) { const a = (i / cnt) * TAU; lightDot([CX + Math.cos(a) * (r + 0.05), y + 0.2, CZ - Math.sin(a) * (r + 0.05)], a, 0.19); }
    };
    if (k.hi) band(144, 16.75, prof[0][1]);
    band(72, 7.4, domeY(7.4));
    if (k.hi) { const y = domeY(11.5); k.lathe(rib, CX, 0, CZ, [[11.7, domeY(11.7) + 0.02], [11.5, y + 0.12], [11.3, domeY(11.3) + 0.02]], seg); }
    k.lathe(domeDark, CX, 0, CZ, [[crownR, CR0 - 0.3], [crownR, CR1]], seg);
    for (let i = 0; i < NR; i++) {
      if (k.lo) break;
      const a = ((i + 0.5) / NR) * TAU + Math.PI / 2;
      k.face(CX + Math.cos(a) * crownR, CZ - Math.sin(a) * crownR, Math.cos(a), -Math.sin(a), () => {
        const c = CR0 + 0.5;
        disc(k, oculus, 0, c, 0.38, 0.06, 0.06, k.pick(12, 6, 4));
        k.panel(domeDark, 0.7, CR0, 0.95, CR1, 0.08);
        if (k.hi) { bar(k, domeDark, [-0.3, c - 0.3], [0.3, c + 0.3], 0.08, 0.1); bar(k, domeDark, [-0.3, c + 0.3], [0.3, c - 0.3], 0.08, 0.1); }
      });
    }
    if (k.mid) k.lathe(domeDark, CX, 0, CZ, [[crownR, CR1], [crownR + 0.4, CR1 + 0.3]], seg); else k.lathe(domeDark, CX, 0, CZ, [[crownR, CR1 - 0.2], [crownR + 0.4, CR1 + 0.3]], seg);
    k.lathe(domeM, CX, 0, CZ, k.mid ? [[crownR + 0.4, CR1 + 0.3], [4.5, CR1 + 0.6], [2.2, CR1 + 0.8], [0, CR1 + 0.88]] : [[crownR + 0.4, CR1 + 0.3], [0, CR1 + 1.0]], seg);
    const fin: P2[] = [[0.75, 0], [0.3, 0.2], [0.22, 0.4], [0.45, 0.55], [0.38, 0.65], [0.5, 0.95], [0.42, 1.25], [0.2, 1.42], [0.32, 1.6], [0, 1.85]];
    k.lathe(finial, CX, CR1 + 0.8, CZ, k.mid ? fin : [[0.5, 0], [0, 1.9]], 12);

    const rRing = rect(CX - HALF, RZ0, CX + HALF, RZ1);
    const rBase = Math.min(Math.max(BASE, Math.max(k.terrain(CX - 12, RZ1 + 1), k.terrain(CX, RZ1 + 1), k.terrain(CX + 12, RZ1 + 1)) + 0.6), CAP - 7);
    k.box(brick, CX - HALF, rBase - 0.2, RZ0, CX + HALF, EAVE, RZ1, 'bnt');
    k.cap(flatRoof, rRing, EAVE - 0.25);
    const rSeen: Keep = (_, z) => z > RZ0 + 1;
    foundation(k, rRing, rBase, false, rSeen);
    entablature(k, rRing, CAP, 1, true);
    copperCornice(k, rRing, EAVE);
    k.solid(CX - HALF, -3, RZ0, CX + HALF, EAVE, RZ1);
    for (const e of [rear.S, rear.E, rear.W]) {
      const u0 = e.side === 'E' ? 2.2 : 0, u1 = e.side === 'W' ? e.len - 2.2 : e.len;
      const n = Math.round((u1 - u0) / 3.7), bw = (u1 - u0) / n, host = hosts.find((h) => h.side === e.side)!;
      k.on(e, () => {
        for (let i = 0; i < n; i++) {
          const c = u0 + (i + 0.5) * bw, p = e.at(c);
          blindBay(k, c, bw, rBase, CAP, host.clear(host.u(p[0], p[1]), bw * 0.6, 1.5));
          tilePanel(k, c, (ATT + EAVE) / 2, 1.8, 0.8);
            if (k.mid && i === n - 1) k.box(brick, u1 - 0.45, rBase, 0, u1, CAP, 0.22, 'bnt');
        }
        if (k.mid) {
          dentils(k, e.side === 'E' ? 1.5 : 0.2, e.side === 'W' ? e.len - 1.5 : e.len - 0.2, CAP + 1.8, 0.22, 0.18, 0.4);
        }
      });
    }
    for (const h of hosts) for (const d of h.doors) stoop(d, 0.3);
    if (k.mid) for (const x of [-8, 0, 8]) k.cbox(paleRoof, CX + x, EAVE - 0.25, 195, 3, 0.6, 2.4);

    for (const sg of [-1, 1]) {
      const NB = 12, nb = k.pick(NB, 8, 4);
      const wing = (o: number, n = nb): XZ[] => {
        const pts: XZ[] = [[CX + sg * (HALF - 0.6), WZ0 - o]];
        const rr = BOWR + o, aa = Math.asin(Math.min(1, ((WZ1 - WZ0) / 2 + o) / rr));
        for (let i = 0; i <= n; i++) { const t = -aa + (2 * aa * i) / n; pts.push([CX + sg * (BOWX + Math.cos(t) * rr), WC + Math.sin(t) * rr]); }
        pts.push([CX + sg * (HALF - 0.6), WZ1 + o]);
        return pts;
      };
      const W = wing(0), wsc = 0.85, top = CAP + 2.65 * wsc;
      const out: Keep = (x) => Math.abs(x - CX) > HALF - 0.5;
      sweep(k, brick, W, [[0, FL - 0.2], [0, CAP]], false, out);
      foundation(k, W, FL, false, out);
      entablature(k, W, CAP, wsc, false, false, out);
      const eave = wing(0.6), ridge = top + 2.5;
      const inner: XZ[] = [[CX + sg * (HALF - 0.6), WZ0 + 3.8]];
      for (let i = 0; i <= nb; i++) { const t = -bowA + (2 * bowA * i) / nb; inner.push([CX + sg * (BOWX - 1.5 + Math.cos(t) * (BOWR - 2.2)), WC + Math.sin(t) * 2.6]); }
      inner.push([CX + sg * (HALF - 0.6), WZ1 - 3.8]);
      for (let i = 0; i < inner.length - 1; i++) {
        const A = eave[i], B = eave[i + 1], C = inner[i + 1], D = inner[i];
        k.polyTo(paleRoof, [[A[0], top, A[1]], [B[0], top, B[1]], [C[0], ridge, C[1]], [D[0], ridge, D[1]]], [0, 1, 0]);
      }
      k.cap(paleRoof, inner, ridge);
      k.solidPrism(wing(0, NB), -3, top);

      const frontLen = BOWX + Math.cos(bowA) * BOWR - HALF;
      const belt = L(5.95);
      for (const dir of [-1, 1]) k.face(CX + sg * (HALF + frontLen / 2 - 0.1), dir < 0 ? WZ0 : WZ1, 0, dir, () => {
        if (dir > 0) { blindBay(k, 0, 3.6, FL, CAP, true); return; }
        k.relief(trim, -1.7, belt - 0.15, 1.7, belt + 0.15, 0.14);
        stonePanel(k, 0, L(7.0), 3.0, L(9.0) - L(7.0), 'lozenge');
        tilePanel(k, 0, L(4.95), 1.9, 0.6);
        recess(k, 0, 1.15, L(0.9), L(3.6));
      });
      const wdoor = wingDoors.get(sg);
      for (const f of [-0.62, 0, 0.62]) {
        const t = f * bowA, ca = sg * Math.cos(t), sa = Math.sin(t), rr = BOWR * Math.cos(bowA / nb);
        k.face(CX + sg * BOWX + ca * rr, WC + sa * rr, ca, sa, () => {
          sashWindow(k, 0, L(6.6), 1.4, L(8.9) - L(6.6), 0.12);
          if (k.mid) k.relief(trim, -0.9, L(8.9), 0.9, L(8.9) + 0.25, 0.2);
          if (k.hi) for (const q of [-1, 1]) k.box(brick, q * 0.7, L(6.6), 0, q * 0.95, L(8.9), 0.14, 'bnt');
          if (k.mid) { lozenge(k, inlayDark, 0, L(4.95), 0.45, 0.45, 0.07); lozenge(k, inlay, 0, L(4.95), 0.32, 0.32, 0.1); }
          k.relief(trim, -1.0, belt - 0.15, 1.0, belt + 0.15, 0.18, -0.05);
          if (!(f === 0 && wdoor)) recess(k, 0, 0.7, L(1.0), L(3.7));
        });
      }
      if (k.hi) for (const e of edgesOf(W)) if (e.len > 1 || Math.abs(e.at(0)[0] - CX) > HALF + 0.5) k.on(e, () => dentils(k, 0, e.len, CAP + 1.8 * wsc, 0.22 * wsc, 0.18 * wsc, 0.32));
      const wg = wdoor ? Math.min(Math.max(k.terrain(...wdoor.at(1.6, 3)), -2.5), 4) : 0, sill = Math.max(wg + 0.45, Math.min(FL, wg + 1.0));
      if (wdoor) k.on(wdoor, () => {
        k.box(brick, 0, -3, -0.7, 3.2, sill + 3.1, 0, 'bn');
        k.solid(0, -3, -0.7, 3.2, sill + 3.1, 0);
        if (k.mid) {
          k.box(trim, -0.15, sill + 3.0, -0.7, 3.35, sill + 3.25, 0.45, 'n');
          k.extrude(trim, [[-0.15, sill + 3.25], [3.35, sill + 3.25], [1.6, sill + 4.1]], -0.7, 0.45);
        }
        k.steps(stair, 1.6, 2.8, sill, 1.1, 0.33);
      });
      if (wdoor) k.door(wdoor.doors[0], { w: 1.7, h: 2.6, y: sill, leaf: oak, trim });
    }

    k.box(brick, CX - HALF, -3, BACK + 0.35, CX + HALF, EAVE, SOUTH, 'bt');
    for (const sg of [-1, 1]) {
      k.box(brick, CX + sg * LOG, FL - 0.1, FZ + 0.2, CX + sg * HALF, CAP, BACK + 0.35, 'bst');
      k.solid(CX + sg * LOG, -3, FZ, CX + sg * HALF, CAP, BACK + 0.35);
    }
    k.solid(CX - HALF, -3, BACK, CX + HALF, EAVE, SOUTH);

    const breaks: [number, number][] = [[-HALF, -10.5], [-4.3, -2.0], [2.0, 4.3], [10.5, HALF]];
    const upper: XZ[] = [[CX - HALF, SOUTH]];
    breaks.forEach(([a, b], i) => {
      if (i > 0) upper.push([CX + a, FZ]);
      upper.push([CX + a, FZ - 0.3], [CX + b, FZ - 0.3]);
      if (i < 3) upper.push([CX + b, FZ]);
    });
    upper.push([CX + HALF, SOUTH]);
    const U = k.lo ? rect(CX - HALF, FZ - 0.2, CX + HALF, SOUTH) : upper;
    k.cap(tint(trim, 0.9), U, CAP, true);
    entablature(k, U, CAP, 1, true);
    sweep(k, brick, U, [[0, ATT - 0.05], [0, EAVE]]);
    copperCornice(k, U, EAVE);
    k.cap(flatRoof, U, EAVE - 0.3);
    for (const sg of [-1, 1]) {
      const pr = rect(Math.min(CX + sg * LOG, CX + sg * HALF), FZ, Math.max(CX + sg * LOG, CX + sg * HALF), SOUTH);
      foundation(k, pr, FL);
    }

    for (const sg of [-1, 1]) k.face(CX + sg * (LOG + HALF) / 2, FZ + 0.2, 0, -1, () => {
      const hw = (HALF - LOG) / 2, w = 1.6, lo0 = L(0.75), lo1 = L(3.3), up0 = L(7.0), up1 = L(9.35);
      skin(k, brick, -1.5, 1.5, FL, CAP, [[-w / 2, lo0, w / 2, lo1], [-w / 2, up0, w / 2, up1]], 0.16);
      if (k.mid) for (const q of [-1, 1]) k.box(brick, q * 1.5, FL - 0.1, 0, q * hw, CAP, 0.3, 'bnt');
      sashWindow(k, 0, lo0, w, lo1 - lo0, 0.16);
      sashWindow(k, 0, up0, w, up1 - up0, 0.16);
      k.relief(trim, -1.5, L(5.8), 1.5, L(6.1), 0.14, 0.16);
      tilePanel(k, 0, L(4.95), 1.7, 0.6, 0.16);
      if (k.mid) {
        k.relief(brickArch, -1.0, lo1, 1.0, lo1 + 0.5, 0.05, 0.16);
        k.extrude(trim, [[-0.2, lo1 + 0.05], [0.2, lo1 + 0.05], [0.3, lo1 + 0.7], [-0.3, lo1 + 0.7]], 0.16, 0.3);
        k.relief(trim, -1.3, up1, 1.3, up1 + Math.max(0.2, CAP - up1), 0.1, 0.16);
      }
      if (k.hi) {
        k.panel(inlayDark, -0.8, FL - 1.3, 0.8, FL - 0.6, 0.16);
        for (let i = 0; i < 5; i++) k.panel(tint(base, 0.8), -0.75, FL - 1.24 + i * 0.13, 0.75, FL - 1.19 + i * 0.13, 0.19);
      }
    });

    const AR = 1.6, SP = L(3.45), doorZ = BACK + 0.35, D = 0.35;
    k.face(CX, doorZ, 0, -1, () => {
      if (k.mid) k.arcade(brick, -LOG, LOG, FL, CAP, [-BAY, 0, BAY].map((c): [number, number, number] => [c, AR * 2, SP - FL + AR]), D);
      else k.panel(brick, -LOG, FL, LOG, CAP, D);
      for (const c of [-BAY, 0, BAY]) {
        const gz = k.lo ? D + 0.05 : 0.04;
        k.archPanel(fan, c, FL, AR * 2 + 0.02, SP - FL + AR, gz);
        k.panel(lobby, c - AR, FL, c + AR, SP, gz + 0.03);
        k.at(0, 0, D, 0, () => {
          const by = L(5.9);
          k.relief(trim, c - 2.6, by, c + 2.6, by + 0.3, 0.1);
          stonePanel(k, c, L(6.95), 2.8, L(9.0) - L(6.95), 'ring');
          if (k.lo) return;
          if (k.hi) k.archRing(brickArch, c, SP, AR, 0.42, 0.05);
          for (const q of [-1, 1]) k.relief(trim, c + q * AR, SP - 0.15, c + q * (AR + 0.5), SP + 0.15, 0.1);
          k.extrude(trim, [[c - 0.24, SP + AR - 0.15], [c + 0.24, SP + AR - 0.15], [c + 0.36, by + 0.42], [c - 0.36, by + 0.42]], 0, 0.24);
          k.relief(trim, c - 0.12, CAP - 0.45, c + 0.12, CAP, 0.3);
          if (k.hi) {
            k.relief(trimShade, c - 0.1, SP + AR + 0.05, c + 0.1, by + 0.25, 0.05, 0.24);
            k.cbox(globe, c, CAP - 0.75, 0.55, 0.3, 0.4, 0.3, '');
            k.cbox(M.iron, c, CAP - 0.35, 0.55, 0.42, 0.1, 0.42, '');
          }
        });
        if (k.lo) { k.panel(oak, c - AR, SP - 0.15, c + AR, SP + 0.1, gz + 0.08); continue; }
        const z = 0.07, lw = (AR * 2) / 3;
        k.relief(oak, c - AR, SP - 0.22, c + AR, SP + 0.08, 0.14, z);
        for (let i = 0; i <= 3; i++) { const x = c - AR + i * lw; k.relief(oak, x - 0.07, FL, x + 0.07, SP - 0.22, 0.12, z); }
        for (let i = 0; i < 3; i++) {
          const a = c - AR + i * lw + 0.07, b = a + lw - 0.14;
          k.panel(oak, a, FL, b, FL + 0.35, z + 0.06);
          k.panel(oak, a, FL + 2.35, b, FL + 2.5, z + 0.06);
          k.panel(oak, a, SP - 0.34, b, SP - 0.22, z + 0.06);
          if (k.hi) {
            k.panel(oak, a, FL + 0.35, a + 0.1, SP - 0.3, z + 0.065); k.panel(oak, b - 0.1, FL + 0.35, b, SP - 0.3, z + 0.065);
            bar(k, M.iron, [a + 0.1, SP - 0.75], [(a + b) / 2, SP - 0.45], 0.04, z + 0.1); bar(k, M.iron, [(a + b) / 2, SP - 0.45], [b - 0.1, SP - 0.75], 0.04, z + 0.1);
            bar(k, M.bronze, [a + 0.12, FL + 1.0], [b - 0.12, FL + 1.0], 0.06, z + 0.12);
          }
        }
        for (const q of [-1, 1]) {
          const x = (q * AR) / 3;
          k.relief(oak, c + x - 0.07, SP, c + x + 0.07, SP + Math.sqrt(AR * AR - x * x), 0.1, z);
          if (k.hi) for (const o of [0.27, 1.05]) { const xx = q * o; k.panel(M.iron, c + xx - 0.025, SP, c + xx + 0.025, SP + Math.sqrt(AR * AR - o * o), z + 0.05); }
        }
        if (k.hi) for (let i = 0; i < 10; i++) {
          const p = (j: number, r: number): V3 => [c + Math.cos((j / 10) * Math.PI) * r, SP + Math.sin((j / 10) * Math.PI) * r, z + 0.08];
          k.quad(oak, p(i, AR - 0.1), p(i, AR + 0.02), p(i + 1, AR + 0.02), p(i + 1, AR - 0.1));
        }
        k.light([c, SP + 1, 1.5], 0xffc98a, 0.9, 10);
      }
    });
    for (const c of COLS) {
      const z = FZ + 0.85;
      column(k, CX + c, FL, z, rise);
      k.solidPrism(circle(CX + c, z, 0.62, 8), FL, CAP);
    }

    const faceAt = (x: number) => (breaks.some(([a, b]) => x > a && x < b) ? 0.3 : 0);
    k.face(CX, FZ, 0, -1, () => {
      const ac = (ATT + EAVE) / 2;
      for (const [x, w] of [[-12.65, 2.6], [-6.4, 3.3], [0, 3.2], [6.4, 3.3], [12.65, 2.6]]) k.at(0, 0, k.lo ? 0.2 : faceAt(x), 0, () => tilePanel(k, x, ac, w, 0.95));
      for (const x of [-9.9, -PAIR, PAIR, 9.9]) {
        const z = k.lo ? 0.25 : faceAt(x);
        if (Math.abs(x) > 9) { k.at(0, 0, z, 0, () => tilePanel(k, x, ac, 0.7, 0.8)); continue; }
        if (k.hi) k.box(tint(brickArch, 1.15), x - 0.5, ac - 0.5, z, x + 0.5, ac + 0.5, z + 0.06, 'n');
        disc(k, inlayGold, x, ac, 0.32, z + 0.06, z + 0.14, k.pick(14, 8, 4), inlayDark);
        if (k.hi) ring2(k, inlayDark, x, ac, 0.32, 0.4, z + 0.06, 0.05, 14);
      }
      if (k.mid) {
        for (const x of [-14.0, -11.3, 11.3, 14.0]) { ring2(k, trim, x, CAP + 1.27, 0.2, 0.36, 0.4, 0.1, k.pick(12, 6, 4)); if (k.hi) k.relief(trim, x - 0.12, CAP + 1.55, x + 0.12, CAP + 1.72, 0.12, 0.4); }
        let prev = -HALF;
        for (const [a, b] of breaks) {
          if (a > prev) dentils(k, prev + 0.15, a - 0.15, CAP + 1.8, 0.22, 0.18);
          dentils(k, a - 0.18, b + 0.18, CAP + 1.8, 0.22, 0.48);
          prev = b;
        }
        if (k.hi) {
          k.box(verd, -HALF, EAVE + 0.8, -0.4, HALF, EAVE + 1.05, -0.25, 'b');
          for (let x = -HALF + 0.3; x < HALF; x += 0.5) k.poly(verd, [[x - 0.2, EAVE + 1.05, -0.25], [x + 0.2, EAVE + 1.05, -0.25], [x, EAVE + 1.28, -0.25]]);
        }
        for (const x of [-14.0, -10.6, -PAIR, PAIR, 10.6, 14.0]) lyre(k, x, EAVE + 0.7, faceAt(x) + 0.1);
        if (k.hi) for (const x of [-12.3, -6.9, 0, 6.9, 12.3]) k.at(0, 0, faceAt(x), 0, () => {
          k.extrude(verd, [[x - 0.7, EAVE + 0.75], [x + 0.7, EAVE + 0.75], [x + 0.3, EAVE + 1.05], [x, EAVE + 1.45], [x - 0.3, EAVE + 1.05]], -0.2, 0.1, [], true);
          disc(k, verdDark, x, EAVE + 1.05, 0.14, 0.13, 0.13, 8);
        });
      }
    });
    if (k.mid) for (const sg of [-1, 1]) k.face(CX + sg * HALF, (FZ + SOUTH) / 2, sg, 0, () => {
      for (const x of [4, -1]) tilePanel(k, x * sg, (ATT + EAVE) / 2, 2.2, 0.8);
      dentils(k, -6.6, 6.9, CAP + 1.8, 0.22, 0.18, 0.32);
      for (const x of [6.2, 1.5]) lyre(k, x * sg, EAVE + 0.7, -0.1);
    });

    k.box(stair, CX - LOG - 0.2, -3, FZ, CX + LOG + 0.2, FL, doorZ, 'bsn');
    k.solid(CX - LOG - 0.2, -3, FZ, CX + LOG + 0.2, FL, doorZ);
    k.face(CX, FZ, 0, -1, () => {
      const treads = Math.max(1, Math.round((FL - g) / 0.16));
      const end = k.steps(stair, 0, SW, FL, LAND, Math.min(0.6, Math.max(0.36, (FZ - 140 - LAND) / treads)));
      const foot = k.terrain(0, end), ch = Math.max(end, LAND + 2);
      for (const q of [-1, 1]) {
        const cx = q * (SW / 2 + 0.75), ct = FL + 0.2, c0 = LAND - 0.3;
        k.box(base, cx - 0.75, -3, c0, cx + 0.75, ct, ch);
        k.box(trim, cx - 0.85, ct, c0 - 0.1, cx + 0.85, ct + 0.22, ch + 0.1, k.lo ? 'b' : '');
        k.solid(cx - 0.75, -3, c0, cx + 0.75, ct + 0.22, ch);
        const lz = ch - 0.9, ly = ct + 0.22;
        if (k.mid) {
          if (k.hi) k.panel(tint(base, 0.7), cx - 0.35, ct - 0.65, cx + 0.35, ct - 0.3, ch + 0.04);
          k.lathe(post, cx, ly, lz, [[0.28, 0], [0.26, 0.5], [0.14, 0.75], [0.17, 0.85], [0.09, 1.0], [0.07, 3.2], [0.16, 3.3]], 10);
          for (const [ox, oz] of k.hi ? [[1, 0], [-1, 0], [0, 1], [0, -1]] : [[1, 0], [-1, 0]]) {
            if (k.hi) k.beam(post, [cx, ly + 3.15, lz], [cx + ox * 0.36, ly + 3.4, lz + oz * 0.36], 0.06);
            k.ball(globe, cx + ox * 0.36, ly + 3.55, lz + oz * 0.36, 0.2, 0.2, 0.2, 10);
          }
          k.ball(globe, cx, ly + 3.9, lz, 0.21, 0.21, 0.21, 10);
        }
        k.light([cx, ly + 3.7, lz + 0.5], 0xffd9a0, 0.8, 12);
        if (end > LAND + 0.5) {
          const x = q * PAIR;
          if (k.mid) {
            k.beam(M.steel, [x, FL + 0.9, LAND], [x, foot + 0.9 + 0.1, end - 0.2], 0.06);
            for (const t of [0, 0.33, 0.67, 1]) { const zz = LAND + (end - 0.2 - LAND) * t, yy = FL + (foot + 0.1 - FL) * t; k.beam(M.steel, [x, yy - 0.2, zz], [x, yy + 0.9, zz], 0.05); }
          }
        }
      }
      const reach = Math.max(end + 3, FZ - 138.6), hwA = 13, nx = k.pick(10, 5, 2), nz = k.pick(5, 3, 1);
      const P = (i: number, j: number, liftY = 0.16): V3 => { const x = -hwA + (2 * hwA * i) / nx, z = (reach * j) / nz; return [x, k.terrain(x, z) + liftY, z]; };
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.quad(apron, P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j));
      if (k.mid) {
        for (let i = 0; i < nx; i++) k.quad(apron, P(i, nz, -0.3), P(i + 1, nz, -0.3), P(i + 1, nz), P(i, nz));
        for (let j = 0; j < nz; j++) {
          k.quad(apron, P(nx, j + 1, -0.3), P(nx, j, -0.3), P(nx, j), P(nx, j + 1));
          k.quad(apron, P(0, j, -0.3), P(0, j + 1, -0.3), P(0, j + 1), P(0, j));
        }
      }
    });
  },
} satisfies Model;
