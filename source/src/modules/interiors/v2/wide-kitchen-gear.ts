import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { Mesher, shade, type Mat, type UV } from '../mesher.ts';
import { drawGalley } from './tpl-e-gear.ts';
import { Pen } from './tpl-e-pen.ts';
import { paintBoard, paintNotice, type Notice } from './wide-kitchen-boards.ts';

export const PREFIX = 'wk_';

const STEEL = 0xbfc3c6, BRIGHT = 0xd4d7d9, MID = 0x9a9fa3, DARK = 0x5c6064, SEAM = 0x2c2f32, IRON = 0x2a2a2c;
const WHITE = 0xeceae4, MAPLE = 0xc49a64, COPPER = 0xb4683a, CRUST = 0xc0863e, DOUGH = 0xead6aa;
const HOT = [0xc8a258, 0x5a7a3c, 0x7a4a2e, 0xdcd2b8, 0xc07038, 0x94402c];
const COLD = [0x5e8a44, 0xb04434, 0xd0a444, 0x70405a, 0xdcd2bc, 0xc87a3c, 0x86a056];
const LABEL = [0xa83c30, 0x44744c, 0xc89438, 0x3e5e8a, 0xb8683a, 0x743a4a];
const LIDS = [0x4a6e90, 0x8e5446, 0x56785e, 0x8a8e90];
const RACKS = [0x3a6494, 0x6e7478, 0x3e7a5a];

type Draw = (p: Pen, w: number, h: number, d: number, c: Ctx) => void;
interface Ctx { art?: (what: Notice | 'board') => UV | undefined }

const each = (n: number, span: number, f: (x: number, i: number) => void) => { for (let i = 0; i < n; i++) f(((i + 0.5) / n - 0.5) * span, i); };
const grid = (nx: number, nz: number, w: number, d: number, f: (x: number, z: number, i: number) => void) => {
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) f(((i + 0.5) / nx - 0.5) * w, ((j + 0.5) / nz - 0.5) * d, i * nz + j);
};
const pick = (l: number[], i: number) => l[((i % l.length) + l.length) % l.length];

function box(p: Pen, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, d: number) { p.M.box(m, c, x, y, z, w, h, d, y < 0.005 ? 'b' : ''); }
const st = (p: Pen, x: number, y: number, z: number, w: number, h: number, d: number, c = STEEL) => box(p, 'metal', c, x, y, z, w, h, d);
function art(p: Pen, uv: UV | undefined, x: number, y: number, z: number, w: number, h: number) {
  if (uv) p.M.quad('sign', 0xffffff, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv);
  else p.face(WHITE, x, y, z, w, h);
}
function legs(p: Pen, w: number, d: number, top: number, inset = 0.06) {
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const x = i * (w / 2 - inset), z = j * (d / 2 - inset);
    p.cyl(MID, x, 0, z, 0.02, top, 0.02, 'metal', 8);
    if (p.fine) p.cyl(DARK, x, 0, z, 0.026, 0.04, 0.026, 'metal', 8);
  }
}
function casters(p: Pen, w: number, d: number) { for (const i of [-1, 1]) for (const j of [-1, 1]) box(p, 'paint', IRON, i * (w / 2 - 0.06), 0, j * (d / 2 - 0.06), 0.05, 0.1, 0.08); }

function table(p: Pen, w: number, d: number, top = 0.9, splash = true) {
  legs(p, w, d, top - 0.04);
  st(p, 0, top - 0.04, 0, w, 0.04, d, BRIGHT);
  st(p, 0, 0.2, 0, w - 0.1, 0.025, d - 0.1, MID);
  if (splash) st(p, 0, top, d / 2 - 0.012, w, 0.12, 0.024);
}
function cabinet(p: Pen, w: number, d: number, top = 0.9) {
  casters(p, w - 0.04, d - 0.06);
  const n = Math.max(1, Math.round(w / 0.7)), dw = (w - 0.06) / n, dh = top - 0.26;
  st(p, 0, 0.12, 0, w - 0.04, top - 0.16, d - 0.08, MID);
  st(p, 0, top - 0.04, 0, w, 0.04, d, BRIGHT);
  for (const s of [-1, 1]) {
    const f = s * (d / 2 - 0.04);
    const face = (c: number, x: number, y: number, o: number, fw: number, fh: number, m: Mat = 'paint') => (s < 0 ? p.face(c, x, y, f - o, fw, fh, m) : p.M.quad(m, c, [x - fw / 2, y, f + o], [fw, 0, 0], [0, fh, 0]));
    face(SEAM, 0, 0.16, 0.002, w - 0.06, dh + 0.02);
    each(n, w - 0.06, (x, i) => {
      st(p, x, 0.17, f + s * 0.01, dw - 0.02, dh, 0.02, i === n - 1 && n > 1 ? STEEL : BRIGHT);
      if (i === n - 1 && n > 1) {
        if (p.fine) for (let k = 0; k < 6; k++) face(DARK, x, 0.23 + k * 0.05, 0.023, dw * 0.55, 0.018);
        face(SEAM, x, 0.6, 0.023, 0.12, 0.06);
        face(0x7fd0ff, x, 0.618, 0.026, 0.07, 0.024, 'glow');
      } else st(p, x, 0.17 + dh - 0.1, f + s * 0.028, Math.min(0.3, dw - 0.15), 0.022, 0.02, MID);
    });
  }
}

function tote(p: Pen, x: number, y: number, z: number, w: number, h: number, d: number, lid: number) {
  p.soft(0xd8d6cc, x, y, z, w, h, d, 0.03, 'gloss');
  box(p, 'gloss', lid, x, y + h, z, w + 0.02, 0.03, d + 0.02);
}
function pot(p: Pen, x: number, y: number, z: number, r = 0.16, h = 0.26, fill?: number, c = STEEL) {
  p.cyl(c, x, y, z, r, h, r, 'metal', 14);
  if (fill !== undefined) p.cyl(fill, x, y + h, z, r - 0.012, 0.005, r - 0.012, 'gloss', 14);
  else { p.cyl(BRIGHT, x, y + h, z, r + 0.006, 0.025, r * 0.6, 'metal', 14); p.cyl(IRON, x, y + h + 0.025, z, 0.022, 0.025); }
  if (p.fine) for (const s of [-1, 1]) st(p, x + s * (r + 0.02), y + h - 0.06, z, 0.04, 0.02, 0.1, MID);
}
function bowl(p: Pen, x: number, y: number, z: number, r = 0.15, fill?: number) {
  p.cyl(STEEL, x, y, z, r * 0.55, r * 0.75, r, 'metal', 14);
  p.cyl(fill ?? DARK, x, y + r * 0.75, z, r - 0.012, 0.004, r - 0.012, fill === undefined ? 'metal' : 'paint', 14);
}
function pan(p: Pen, c: number, x: number, y: number, z: number, w = 0.3, d = 0.46, h = 0.08) {
  st(p, x, y, z, w, h, d);
  st(p, x, y + h - 0.008, z, w + 0.015, 0.008, d + 0.015, BRIGHT);
  p.top(shade(c, 0.7), x, y + h + 0.003, z, w - 0.03, d - 0.03);
  if (!p.fine) return;
  const nx = Math.max(2, Math.round((w - 0.04) / 0.065)), nz = Math.max(2, Math.round((d - 0.04) / 0.065));
  grid(nx, nz, w - 0.05, d - 0.05, (a, b, i) => p.M.ball('paint', shade(c, 0.8 + p.r(i, x * 5) * 0.35), x + a + (p.r(i, 1) - 0.5) * 0.02, y + h + 0.004, z + b + (p.r(i, 2) - 0.5) * 0.02, 0.036, 0.018, 0.034, 6));
}
function stack(p: Pen, x: number, y: number, z: number, n: number, w = 0.5, d = 0.36) { for (let i = 0; i < n; i++) st(p, x, y + i * 0.035, z, w, 0.03, d, i % 2 ? MID : STEEL); }
function plates(p: Pen, x: number, y: number, z: number, h = 0.16, r = 0.13) {
  p.cyl(WHITE, x, y, z, r, h, r, 'gloss', 14);
  if (p.fine) for (let k = 0.03; k < h - 0.01; k += 0.04) p.cyl(0xc9c7c0, x, y + k, z, r + 0.002, 0.006, r + 0.002, 'gloss', 14);
}
function dish(p: Pen, x: number, y: number, z: number, i: number) {
  p.cyl(WHITE, x, y, z, 0.1, 0.018, 0.135, 'gloss', 14);
  p.ball(pick([0x8a4a2a, 0xc88a40, 0x7a3a24], i), x - 0.03, y + 0.035, z, 0.06, 0.025, 0.045);
  p.ball(0xe6d6a8, x + 0.05, y + 0.035, z + 0.03, 0.04, 0.028, 0.04);
  p.ball(0x4e8a36, x + 0.04, y + 0.03, z - 0.05, 0.04, 0.02, 0.03);
}
function can(p: Pen, x: number, y: number, z: number, c: number) {
  p.cyl(c, x, y, z, 0.078, 0.175, 0.078, 'gloss', 12);
  p.cyl(0xe8dcc0, x, y + 0.06, z, 0.08, 0.055, 0.08, 'gloss', 12);
  p.cyl(STEEL, x, y + 0.175, z, 0.074, 0.004, 0.074, 'metal', 12);
}
function cambro(p: Pen, x: number, y: number, z: number, fill: number, lid: number, h = 0.22) {
  p.soft(fill, x, y, z, 0.17, h, 0.17, 0.025, 'gloss');
  box(p, 'gloss', lid, x, y + h, z, 0.185, 0.025, 0.185);
  if (p.fine) p.face(WHITE, x, y + h * 0.4, z - 0.088, 0.09, 0.05);
}
function rackOf(p: Pen, x: number, y: number, z: number, c: number, what: number, s = 0.46) {
  box(p, 'gloss', c, x, y, z, s, 0.02, s);
  for (const k of [-1, 1]) { box(p, 'gloss', c, x + k * (s / 2 - 0.01), y, z, 0.02, 0.1, s); box(p, 'gloss', c, x, y, z + k * (s / 2 - 0.01), s, 0.1, 0.02); }
  if (what % 3 === 0) for (let i = 0; i < (p.fine ? 7 : 3); i++) box(p, 'gloss', WHITE, x + ((i + 0.5) / (p.fine ? 7 : 3) - 0.5) * (s - 0.1), y + 0.02, z, 0.022, 0.2, 0.24);
  else if (what % 3 === 1) grid(p.fine ? 4 : 2, p.fine ? 4 : 2, s - 0.08, s - 0.08, (a, b) => p.cyl(0xc8d8dc, x + a, y + 0.02, z + b, 0.04, 0.13, 0.035, 'gloss', 8));
  else grid(3, 3, s - 0.1, s - 0.1, (a, b) => p.cyl(WHITE, x + a, y + 0.02, z + b, 0.045, 0.1, 0.04, 'gloss', 8));
}
function under(p: Pen, w: number, d: number, k: number) {
  const a = w * 0.23, bw = Math.min(0.52, w * 0.38), bd = Math.min(0.42, d - 0.2);
  if (k % 2) { tote(p, -a, 0.225, 0, bw, 0.28, bd, pick(LIDS, k)); stack(p, a, 0.225, 0, 4, bw, bd); }
  else { pot(p, -a, 0.225, 0, 0.17, 0.28); tote(p, a, 0.225, 0, bw, 0.24, bd, pick(LIDS, k + 1)); }
}
function hungPan(p: Pen, x: number, top: number, z: number, r: number, c: number, m: Mat = 'metal') {
  const y = top - 0.16 - r;
  box(p, m, c, x, y + r - 0.01, z, 0.025, 0.17, 0.015);
  p.disc(c, x, y, z - 0.03, r, m, p.fine ? 16 : 8);
  p.disc(shade(c, 0.75), x, y, z - 0.034, r * 0.8, m, p.fine ? 16 : 8);
  p.M.quad(m, shade(c, 0.8), [x - r * 0.7, y - r * 0.7, z], [r * 1.4, 0, 0], [0, r * 1.4, 0]);
}

function goods(p: Pen, x: number, y: number, z: number, k: number, span: number) {
  switch (((k % 6) + 6) % 6) {
    case 0: plates(p, x - span * 0.22, y, z, 0.16, 0.12); plates(p, x + span * 0.22, y, z, 0.1, 0.12); break;
    case 1: for (const o of [-1, 0, 1]) can(p, x + o * 0.165, y, z, pick(LABEL, k)); break;
    case 2: cambro(p, x - 0.12, y, z, pick([0xe0dccc, 0xcdb088, 0xa87a58], k), pick(LIDS, k), 0.2); cambro(p, x + 0.12, y, z, pick([0xc0a080, 0xe4e2d8, 0x9a9a70], k + 1), pick(LIDS, k + 1), 0.16); break;
    case 3: bowl(p, x - 0.1, y, z, 0.14); bowl(p, x - 0.1, y + 0.05, z, 0.13); pot(p, x + 0.16, y, z, 0.1, 0.14); break;
    case 4: for (let i = 0; i < 4; i++) p.bottle(pick([0xa08a40, 0x4a5428, 0x6a3024, 0x3a2a20], k + (i >> 1)), x + (i - 1.5) * 0.11, y, z, 0.24, 0x2a2a2a, 0.033); break;
    default: for (let i = 0; i < 4; i++) p.jar(pick([0xb8743a, 0x8a3a24, 0x6a7a3a, 0xc8a050], k + i), x + (i - 1.5) * 0.12, y, z, 0.045, 0.15, 0x3a3a3a);
  }
}
function bracketShelf(p: Pen, w: number, d: number, y: number) {
  st(p, 0, y, 0, w, 0.03, d, BRIGHT);
  st(p, 0, y, d / 2 - 0.01, w, 0.08, 0.02);
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.18);
    st(p, x, y - 0.22, d / 2 - 0.015, 0.03, 0.22, 0.03, MID);
    p.rod(MID, [x, y - 0.2, d / 2 - 0.02], [x, y, -d / 2 + 0.05], 0.025, 'metal');
  }
}

function speedRack(p: Pen, w: number, h: number, d: number, fill: (y: number, i: number) => void) {
  casters(p, w, d);
  for (const i of [-1, 1]) for (const j of [-1, 1]) st(p, i * (w / 2 - 0.015), 0.1, j * (d / 2 - 0.015), 0.03, h - 0.1, 0.03, MID);
  st(p, 0, 0.1, 0, w, 0.03, d, MID); st(p, 0, h - 0.03, 0, w, 0.03, d, MID);
  for (let y = 0.28, i = 0; y < h - 0.12; y += p.fine ? 0.17 : 0.34, i++) if ((i + p.seed) % 5 !== 4) { st(p, 0, y, 0, w - 0.07, 0.02, d - 0.05, BRIGHT); fill(y + 0.02, i); }
}

const DRAW = {
   
  bench(p, w, _h, d) { table(p, w, d, 0.9, false); under(p, w, d, p.seed); },
  block(p, w, _h, d) {
    legs(p, w, d, 0.82, 0.08);
    st(p, 0, 0.2, 0, w - 0.14, 0.025, d - 0.14, MID);
    box(p, 'wood', MAPLE, 0, 0.82, 0, w, 0.08, d);
    under(p, w, d, p.seed + 1);
  },
  low(p, w, _h, d) { cabinet(p, w, d); },
  steam(p, w, _h, d) {
    cabinet(p, w, d);
    const n = Math.max(2, Math.floor(w / 0.36));
    each(n, w - 0.1, (x, i) => pan(p, pick(HOT, i + p.seed), x, 0.9, -0.03, (w - 0.1) / n - 0.035, d - 0.28, 0.03));
    st(p, 0, 0.9, d / 2 - 0.03, w, 0.14, 0.04);
  },
  pass(p, w, h, d) {
    cabinet(p, w, d);
    const z = d / 2 - 0.16;
    for (const s of [-1, 1]) p.cyl(MID, s * (w / 2 - 0.06), 0.9, d / 2 - 0.05, 0.018, h - 0.9, 0.018, 'metal', 8);
    st(p, 0, h - 0.03, z, w, 0.03, 0.32, BRIGHT);
    st(p, 0, h - 0.09, z, w - 0.2, 0.06, 0.12, MID);
    p.M.quad('glow', 0xff8a3a, [-w / 2 + 0.12, h - 0.093, z - 0.04], [w - 0.24, 0, 0], [0, 0, 0.08]);
    st(p, 0, h - 0.06, z - 0.17, w - 0.1, 0.03, 0.02, MID);
    each(5, w - 0.4, (x, i) => { if ((i + p.seed) % 4) box(p, 'paint', 0xf4f2ea, x, h - 0.18, z - 0.183, 0.08, 0.13, 0.004); });
    grid(3, 2, w - 0.5, 0.56, (x, zz, i) => dish(p, x - 0.15, 0.9, zz, i + p.seed));
    plates(p, w / 2 - 0.2, 0.9, -0.1, 0.16);
  },
  make(p, w, _h, d) {
    cabinet(p, w, d, 0.88);
    st(p, 0, 0.88, d / 2 - 0.2, w, 0.12, 0.4);
    const n = Math.max(3, Math.floor(w / 0.2));
    each(n, w - 0.08, (x, i) => { for (const [j, z] of [[0, d / 2 - 0.29], [1, d / 2 - 0.12]]) box(p, 'paint', pick(COLD, i + j * 3 + p.seed), x, 1.0, z, (w - 0.08) / n - 0.035, 0.02, 0.14); });
    st(p, 0, 1.0, d / 2 - 0.012, w, 0.1, 0.024);
    box(p, 'paint', 0xe8e4d8, 0, 0.88, -d / 2 + 0.18, w - 0.1, 0.015, 0.32);
    bowl(p, -w * 0.25, 0.895, -d / 2 + 0.18, 0.12, 0x6a8a48);
    for (let i = 0; i < 3; i++) p.ball(pick(COLD, i + p.seed), w * 0.15 + i * 0.1, 0.935, -d / 2 + 0.18, 0.045, 0.04, 0.045);
  },
  dishes(p, w, _h, d) {
    table(p, w, d, 0.9, false);
    const c = pick(RACKS, p.seed);
    for (let i = 0; i < 3; i++) box(p, 'gloss', shade(c, i % 2 ? 0.85 : 1), -w * 0.23, 0.225 + i * 0.11, 0, 0.46, 0.1, 0.46);
    tote(p, w * 0.23, 0.225, 0, 0.5, 0.2, 0.4, 0x6e7478);
    rackOf(p, -w * 0.3, 0.9, -0.03, c, p.seed); rackOf(p, -w * 0.3 + 0.5, 0.9, -0.03, c, p.seed + 1);
    plates(p, w * 0.37, 0.9, -0.14, 0.16, 0.12); plates(p, w * 0.37, 0.9, 0.14, 0.1, 0.12);
  },

   
  hand(p, w, h, d, c) {
    const b = d / 2;
    st(p, 0, 0.7, 0.02, w - 0.08, 0.12, d - 0.08, MID);
    st(p, 0, 0.82, 0, w, 0.05, d, BRIGHT);
    p.top(DARK, 0, 0.873, -0.02, w - 0.1, d - 0.14, 'metal');
    st(p, 0, 0.86, b - 0.015, w, 0.3, 0.03);
    for (const s of [-1, 1]) st(p, s * (w / 2 - 0.01), 0.86, 0.04, 0.02, 0.14, d - 0.1);
    p.cyl(MID, 0, 0.4, 0.05, 0.02, 0.28, 0.02, 'metal', 8);
    st(p, 0, 0.4, (b + 0.05) / 2, 0.04, 0.04, b - 0.05, MID);
    st(p, 0, 0.94, b - 0.08, 0.03, 0.16, 0.03, BRIGHT); st(p, 0, 1.07, b - 0.15, 0.03, 0.03, 0.16, BRIGHT);
    box(p, 'gloss', 0x3a3e44, w / 2 - 0.07, 1.0, b - 0.07, 0.1, 0.16, 0.08);
    if (h < 1.8) return;
    box(p, 'gloss', 0xe8e8e4, 0, 1.24, b - 0.1, 0.3, 0.36, 0.2);
    p.face(0x3a3e44, 0, 1.4, b - 0.203, 0.2, 0.12, 'gloss');
    box(p, 'paint', 0xc8b090, 0, 1.17, b - 0.12, 0.2, 0.08, 0.01);
    art(p, c.art?.('wash'), 0, h - 0.22, b - 0.012, Math.min(w, 0.46), 0.2);
  },
  washer(p, w, h, d) {
    legs(p, w, d, 0.86);
    st(p, 0, 0.84, 0, w, 0.04, d, BRIGHT);
    const m = Math.min(0.66, w - 0.1), x = w / 2 - m / 2 - 0.05;
    st(p, x, 0.3, 0, m, 0.54, d - 0.06);
    p.face(SEAM, x, 0.6, -d / 2 + 0.027, 0.3, 0.12);
    p.face(0x60d090, x - 0.06, 0.64, -d / 2 + 0.024, 0.08, 0.04, 'glow');
    st(p, x, 0.88, 0, m, 0.62, d - 0.08, BRIGHT);
    p.face(SEAM, x, 0.95, -d / 2 + 0.037, m - 0.04, 0.015);
    st(p, x, 1.5, 0.05, m - 0.12, Math.max(0.05, h - 1.5), d - 0.3);
    st(p, x, 1.2, -d / 2 + 0.01, m - 0.06, 0.03, 0.03, MID);
    st(p, 0, 0.88, d / 2 - 0.015, w, 0.25, 0.03);
    const rest = w - m - 0.15;
    if (rest > 0.5) {
      const rx = -w / 2 + rest / 2 + 0.03;
      rackOf(p, rx, 0.88, -0.03, pick(RACKS, p.seed), p.seed);
      p.jug(0x3a6ab0, rx - 0.1, 0, 0.1, WHITE); p.jug(0xd86a8a, rx + 0.12, 0, 0.1, WHITE);
    }
  },
  ice(p, w, h, d) {
    legs(p, w, d, 0.15);
    box(p, 'gloss', 0x8e9498, 0, 0.15, 0.02, w, 0.95, d - 0.04);
    box(p, 'gloss', 0x4a4e52, 0, 0.72, -d / 2 + 0.03, w - 0.12, 0.32, 0.03);
    st(p, 0, 0.76, -d / 2 + 0.01, 0.3, 0.025, 0.02);
    st(p, 0, 1.1, 0.03, w, h - 1.1, d - 0.06);
    if (p.fine) for (let i = 0; i < 6; i++) p.face(DARK, 0, 1.2 + i * 0.05, -d / 2 + 0.057, w - 0.2, 0.022);
    p.face(0x3a6494, 0, h - 0.14, -d / 2 + 0.057, w * 0.4, 0.05);
  },
  hold(p, w, h, d) {
    casters(p, w, d);
    st(p, 0, 0.1, 0.02, w, h - 0.1, d - 0.04);
    const f = -d / 2 + 0.04;
    p.face(SEAM, 0, 0.16, f - 0.002, w - 0.06, h - 0.42);
    st(p, 0, 0.17, f - 0.012, w - 0.08, h - 0.44, 0.024, BRIGHT);
    p.face(0x6a4a30, -0.04, 0.5, f - 0.027, w - 0.3, h - 1.0, 'gloss');
    if (p.fine) for (let y = 0.6; y < h - 0.55; y += 0.16) p.face(0xb08a60, -0.04, y, f - 0.03, w - 0.34, 0.02);
    st(p, w / 2 - 0.1, 0.8, f - 0.035, 0.025, 0.4, 0.02, MID);
    p.face(SEAM, 0, h - 0.2, f - 0.003, w - 0.2, 0.12);
    p.face(0xff8a50, -0.1, h - 0.16, f - 0.006, 0.12, 0.04, 'glow');
  },
  trays(p, w, h, d) { speedRack(p, w, h, d, (y, i) => { if ((i + p.seed) % 3) p.top(pick([0xb07a40, 0xc8a060, 0x7a5a3a], i >> 1), 0, y + 0.003, 0, w - 0.14, d - 0.12); }); },
  buns(p, w, h, d) { speedRack(p, w, h, d, (y) => grid(p.fine ? 3 : 2, p.fine ? 3 : 2, w - 0.14, d - 0.14, (x, z) => p.ball(CRUST, x, y + 0.03, z, 0.055, 0.035, 0.055, 'paint', 6))); },
  dolly(p, w, h, d) {
    casters(p, w, d);
    box(p, 'gloss', DARK, 0, 0.1, 0, w, 0.05, d);
    const c = pick(RACKS, p.seed), n = Math.floor((h - 0.3) / 0.11);
    for (let i = 0; i < n; i++) box(p, 'gloss', shade(c, i % 2 ? 0.82 : 1), 0, 0.15 + i * 0.11, 0, w - 0.04, 0.1, d - 0.04);
    rackOf(p, 0, 0.15 + n * 0.11, 0, c, p.seed, Math.min(w, d) - 0.04);
  },
  crates(p, w, _h, d) {
    st(p, 0, 0.12, 0, w, 0.04, d, MID);
    for (const i of [-1, 1]) for (const j of [-1, 1]) st(p, i * (w / 2 - 0.04), 0, j * (d / 2 - 0.04), 0.04, 0.12, 0.04, DARK);
    const n = w > 0.8 ? 2 : 1;
    each(n, w, (x, i) => p.crate(pick([0xa8442e, 0x5e8a44, 0xc87a3c, 0xa88450], p.seed + i), x, 0.16, 0, w / n - 0.06, d - 0.06, 0.22, 0x9a7448));
  },
  store(p, w, h, d) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.cyl(STEEL, i * (w / 2 - 0.02), 0, j * (d / 2 - 0.02), 0.016, h, 0.016, 'metal', 8);
    const n = Math.max(1, Math.floor(w / 0.58)), span = (w - 0.06) / n;
    [0.18, 0.64, 1.1, 1.56].forEach((y, t) => {
      if (y > h) return;
      st(p, 0, y - 0.03, 0, w - 0.02, 0.03, d - 0.02, MID);
      each(n, w - 0.06, (x, i) => {
        const k = p.seed + t * 2 + i;
        if (t === 0) {
          if (k % 2) { box(p, 'paint', 0xa87c4c, x, y, 0, span - 0.1, 0.3, d - 0.08); p.face(pick(LABEL, k), x, y + 0.1, -(d - 0.08) / 2 - 0.003, span * 0.5, 0.1); }
          else { p.sack(0xd8c8a0, pick(LABEL, k), x, y, 0, span - 0.08, 0.14, d - 0.08); p.sack(0xcbb890, pick(LABEL, k), x, y + 0.14, 0, span - 0.1, 0.13, d - 0.1); }
        } else goods(p, x, y, -0.05, k, span);
      });
    });
  },
  wares(p, w, h, d) {
    for (const i of [-1, 1]) for (const j of [-1, 1]) p.cyl(STEEL, i * (w / 2 - 0.02), 0, j * (d / 2 - 0.02), 0.016, h, 0.016, 'metal', 8);
    const n = Math.max(1, Math.floor(w / 0.58)), span = (w - 0.06) / n;
    [0.18, 0.64, 1.1, 1.56].forEach((y, t) => {
      st(p, 0, y - 0.03, 0, w - 0.02, 0.03, d - 0.02, MID);
      each(n, w - 0.06, (x, i) => {
        const k = (p.seed + t + i) % 3;
        if (k === 0) goods(p, x, y, 0, 0, span);
        else if (k === 1) rackOf(p, x, y, 0, pick(RACKS, p.seed), t + i, Math.min(0.44, d - 0.04));
        else if (t === 0) pot(p, x, y, 0, 0.17, 0.28);
        else stack(p, x, y, 0, 5, span - 0.12, d - 0.1);
      });
    });
  },

   
  ledge(p, w, h, d) {
    const n = Math.max(1, Math.floor(w / 0.6)), span = (w - 0.06) / n;
    for (const [t, y] of [[0, 0.2], [1, 0.62]]) {
      if (y + 0.3 > h + 0.01) break;
      bracketShelf(p, w, d, y);
      each(n, w - 0.06, (x, i) => goods(p, x, y + 0.03, 0, p.seed + t * 3 + i, span));
    }
  },
  dishledge(p, w, h, d) {
    const n = Math.max(1, Math.floor(w / 0.6)), span = (w - 0.06) / n;
    for (const [t, y] of [[0, 0.2], [1, 0.62]]) {
      if (y + 0.3 > h + 0.01) break;
      bracketShelf(p, w, d, y);
      each(n, w - 0.06, (x, i) => goods(p, x, y + 0.03, 0, (i + t + p.seed) % 2 ? 3 : 0, span));
    }
  },
  rail(p, w, h, d) {
    const z = d / 2 - 0.06, y = h - 0.04;
    st(p, 0, y, z, w, 0.03, 0.03, BRIGHT);
    for (const s of [-1, 1]) st(p, s * (w / 2 - 0.05), y, z + 0.03, 0.03, 0.03, 0.06, MID);
    const n = Math.max(2, Math.floor(w / 0.34));
    each(n, w - 0.1, (x, i) => {
      const k = (i + p.seed) % 4;
      if (k === 3) for (const o of [-0.08, 0, 0.08]) { st(p, x + o, y - 0.3, z, 0.015, 0.3, 0.012, BRIGHT); box(p, 'metal', MID, x + o, y - 0.4, z, 0.06, 0.1, 0.015); }
      else hungPan(p, x, y, z, k === 1 ? 0.11 : 0.14, k === 0 ? COPPER : k === 1 ? BRIGHT : 0x3a3a3c, k === 2 ? 'gloss' : 'metal');
    });
  },
  board(p, w, h, d, c) {
    st(p, 0, 0, 0, w, h, d, BRIGHT);
    art(p, c.art?.('board'), 0, 0.035, -d / 2 - 0.004, w - 0.07, h - 0.07);
    st(p, 0, -0.01, -d / 2 - 0.03, w * 0.7, 0.02, 0.06, MID);
    for (let i = 0; i < 3; i++) box(p, 'gloss', [0xb8342a, 0x345e98, IRON][i], -0.2 + i * 0.18, 0.01, -d / 2 - 0.03, 0.12, 0.018, 0.018);
  },
  safety(p, w, h, d, c) {
    const z = d / 2;
    box(p, 'gloss', 0xeeeeea, -w * 0.22, h - 0.42, z - 0.06, 0.4, 0.36, 0.12);
    p.face(0x2e8a4a, -w * 0.22, h - 0.27, z - 0.123, 0.2, 0.06); p.face(0x2e8a4a, -w * 0.22, h - 0.34, z - 0.125, 0.06, 0.2);
    const x = w * 0.25;
    p.cyl(0xc0241c, x, 0.05, z - 0.09, 0.075, 0.45, 0.075, 'gloss', 12);
    p.cyl(0xc0241c, x, 0.5, z - 0.09, 0.075, 0.05, 0.03, 'gloss', 12);
    box(p, 'paint', IRON, x, 0.55, z - 0.09, 0.12, 0.05, 0.04);
    p.face(WHITE, x, 0.2, z - 0.168, 0.08, 0.14);
    art(p, c.art?.('fire'), x, h - 0.3, z - 0.012, 0.3, 0.26);
    box(p, 'gloss', 0xb8241c, -w * 0.22, 0.1, z - 0.04, 0.28, 0.36, 0.08);
    p.face(WHITE, -w * 0.22, 0.3, z - 0.083, 0.2, 0.08);
  },
  chart(p, w, h, d, c) {
    box(p, 'paint', SEAM, 0, 0, 0, w, h, d);
    art(p, c.art?.('chart'), 0, 0.025, -d / 2 - 0.004, w - 0.05, h - 0.05);
  },
  mat(p, w, h, d) {
    box(p, 'paint', 0x3a3a3a, 0, 0, 0, w, h, d);
    if (p.fine) for (let x = -w / 2 + 0.08; x < w / 2 - 0.05; x += 0.08) p.top(0x2a2a2a, x, h + 0.002, 0, 0.035, d - 0.1);
  },
} satisfies Record<string, Draw>;

export type Piece = keyof typeof DRAW;

export const SIZE: Record<Piece, [number, number, number]> = {
  bench: [1.52, 0.9, 0.76], block: [1.52, 0.9, 0.76], low: [1.5, 0.9, 0.72], steam: [1.52, 1.04, 0.76], pass: [1.52, 1.5, 0.76], make: [1.52, 1.1, 0.76],
  dishes: [1.52, 1.12, 0.76],
  hand: [0.52, 1.9, 0.42], washer: [1.5, 1.65, 0.76], ice: [0.76, 1.8, 0.72], hold: [0.7, 1.75, 0.72], trays: [0.6, 1.75, 0.7], buns: [0.6, 1.75, 0.7],
  dolly: [0.52, 1.2, 0.52], crates: [0.95, 0.45, 0.44], store: [1.22, 1.9, 0.47], wares: [1.22, 1.9, 0.47],
  ledge: [1.4, 0.95, 0.32], dishledge: [1.4, 0.95, 0.32], rail: [1.4, 0.55, 0.14],
  board: [2.0, 1.1, 0.03], safety: [1.0, 1.0, 0.18], chart: [0.7, 0.9, 0.02], mat: [1.5, 0.012, 0.8],
};

export function drawKitchen(stage: Stage) {
  const { M, plan, atlas } = stage, k = stage.low ? 0.6 : 1;
  for (const it of plan.items as Item[]) {
    if (it.kind !== 'custom' || it.model || !it.src?.startsWith(PREFIX)) continue;
    const what = it.src.slice(PREFIX.length), m = new Mesher();
    if (what.startsWith('gear_')) { if (!drawGalley(m, { ...it, fix: `tple:${what.slice(5)}` }, !stage.low)) continue; }
    else if (Object.hasOwn(DRAW, what)) {
      const c: Ctx = {
        art: (a) => (!atlas ? undefined : a === 'board'
          ? atlas.add(`wk|board|${it.tint}`, Math.round(640 * k), Math.round(340 * k), (g, W, H) => { g.scale(W / 640, H / 340); paintBoard(g, it.tint); })
          : atlas.add(`wk|${a}`, ...NOTICE[a], (g, W, H) => { g.scale(W / NOTICE[a][0], H / NOTICE[a][1]); paintNotice(g, a); })),
      };
      (DRAW[what as Piece] as Draw)(new Pen(m, !stage.low, Math.abs(it.tint)), it.w, it.h, it.d, c);
    } else continue;
    M.place(it.x, it.y, it.z, it.yaw).add(m);
  }
  M.place();
}
const NOTICE: Record<Notice, [number, number]> = { wash: [230, 100], fire: [120, 104], chart: [260, 340] };
