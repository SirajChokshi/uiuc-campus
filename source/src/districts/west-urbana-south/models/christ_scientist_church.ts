import { M, mat, type Kit, type Mat, type P2, type SignSpec, type V3, type WinOpts } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x94564a);
const white = mat('plain', 0xeeece6, { r: 0.6 });
const shadeW = mat('plain', 0xc9c7c0, { r: 0.6 });
const clap = mat('plain', 0xe4e3de);
const lap = mat('plain', 0xb4b3ae);
const vent = mat('plain', 0x6f7072);
const roof = mat('slate', 0x80858a);
const pane = mat('glass', 0x2e353c, { glow: 0.6 });
const stepM = mat('concrete', 0xb4b0a8);
const stone = mat('stone', 0xc8c2b4);
const board = mat('concrete', 0x7d6c5a);
const paper = mat('plain', 0xbdb8aa);
const railM = mat('plain', 0x8a4a3a, { r: 0.6 });
const patina = mat('metal', 0x86b8a0, { r: 0.65, m: 0.1 });
const patinaD = mat('metal', 0x6a9a84, { r: 0.65, m: 0.1 });

const W = 4.45, LEN = 27.2, BASE = 0.7, EAVE = 5.0, RISE = 2.7, OVER = 0.3;
const DROP = (OVER * RISE) / W;

function clapboard(k: Kit, hw = W, rise = RISE) {
  if (!k.mid) return;
  const step = k.hi ? 0.16 : 0.32;
  for (let y = 0.24; y < rise - 0.25; y += step) {
    const h = hw * (1 - y / rise) - 0.05;
    k.panel(lap, -h, EAVE + y, h, EAVE + y + (k.hi ? 0.022 : 0.035), 0.012);
  }
}

function rakes(k: Kit, hw: number, rise: number, over = OVER) {
  if (!k.mid) return;
  const s = rise / hw, x = hw + over, y0 = EAVE - over * s, t = 0.2;
  for (const d of [-1, 1]) {
    const pts: P2[] = d > 0 ? [[0, EAVE + rise - t], [x, y0 - t], [x, y0 + 0.02], [0, EAVE + rise + 0.02]] : [[-x, y0 - t], [0, EAVE + rise - t], [0, EAVE + rise + 0.02], [-x, y0 + 0.02]];
    k.extrude(white, pts, over - 0.06, over + 0.02, [], true);
  }
}

function cornice(k: Kit, hw: number, d = 0.3) {
  k.relief(white, -hw - 0.12, EAVE - 0.16, hw + 0.12, EAVE + 0.04, d);
  if (k.hi) k.relief(white, -hw - 0.04, EAVE - 0.24, hw + 0.04, EAVE - 0.16, d * 0.5);
}

function spread(k: Kit, spec: SignSpec, cx: number, cy: number, w: number, h: number, z: number, aspect: number) {
  const n = k.signs.length;
  k.sign(spec, cx, cy, w, h, z);
  if (k.signs.length > n) k.signs[n].aspect = aspect;
}

function handrail(k: Kit, x: number, y: number, z0: number, z1: number) {
  if (!k.mid) return;
  const h = 0.9, g = Math.min(0, k.terrain(x, z1));
  k.beam(M.iron, [x, y + h, z0], [x, g + h + 0.1, z1], 0.05);
  k.beam(M.iron, [x, y, z0], [x, y + h, z0], 0.045);
  k.beam(M.iron, [x, g - 0.1, z1], [x, g + h + 0.1, z1], 0.045);
  if (k.hi) k.beam(M.iron, [x, y + 0.45, z0], [x, g + 0.55, z1], 0.025);
}

const leafGlass = mat('glass', 0x3e4953, { glow: 0.35 });
const joint = mat('plain', 0x8a8882, { r: 0.7 });
const cove = mat('plain', 0xd9d7d0, { r: 0.6 });
const hardware = mat('plain', 0x3a3632, { r: 0.45, m: 0.5 });

function block(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number, skip = '', z0 = 0) {
  if (!k.mid) return k.relief(m, x0, y0, x1, y1, d - z0, z0);
  k.box(m, x0, y0, z0, x1, y1, d, 'n' + skip + (k.hi ? '' : 'b'));
}

function pier(k: Kit, m: Mat, x0: number, x1: number, rows: [number, number, number][]) {
  for (let i = 0; i < rows.length - 1; i++) {
    const [ya, ga, da] = rows[i], [yb, gb, db] = rows[i + 1];
    const a0 = x0 - ga, a1 = x1 + ga, b0 = x0 - gb, b1 = x1 + gb, up = (da - db) * 4 + (ga - gb) * 4;
    k.polyTo(m, [[a0, ya, da], [a1, ya, da], [b1, yb, db], [b0, yb, db]], [0, up, 0.5]);
    k.polyTo(m, [[a1, ya, da], [a1, ya, 0], [b1, yb, 0], [b1, yb, db]], [0.5, up, 0]);
    k.polyTo(m, [[a0, ya, 0], [a0, ya, da], [b0, yb, db], [b0, yb, 0]], [-0.5, up, 0]);
  }
}

function bevel(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, b: number, f: number, z: number) {
  const i0 = x0 + b, j0 = y0 + b, i1 = x1 - b, j1 = y1 - b, s = f > z ? 1 : -1;
  k.polyTo(m, [[x0, y0, f], [x1, y0, f], [i1, j0, z], [i0, j0, z]], [0, s, 1]);
  k.polyTo(m, [[x0, y1, f], [x1, y1, f], [i1, j1, z], [i0, j1, z]], [0, -s, 1]);
  k.polyTo(m, [[x0, y0, f], [x0, y1, f], [i0, j1, z], [i0, j0, z]], [s, 0, 1]);
  k.polyTo(m, [[x1, y0, f], [x1, y1, f], [i1, j1, z], [i1, j0, z]], [-s, 0, 1]);
}

const LEAF = 0.1, GLASS = 0.04;

function leaf(k: Kit, x0: number, x1: number, y0: number, y1: number, rows: number, foot: number, rail: number) {
  const a = x0 + 0.14, c = x1 - 0.14, gh = (y1 - y0 - foot - rows * rail) / rows, b = 0.045;
  k.panel(white, x0, y0, a, y1, LEAF); k.panel(white, c, y0, x1, y1, LEAF);
  if (k.hi && foot > 0.25) {
    const p0 = a + 0.02, p1 = c - 0.02, q0 = y0 + 0.07, q1 = y0 + foot - 0.06, f = LEAF + 0.025;
    k.panel(white, a, y0, c, q0, LEAF); k.panel(white, a, q1, c, y0 + foot, LEAF);
    k.panel(white, a, q0, p0, q1, LEAF); k.panel(white, p1, q0, c, q1, LEAF);
    bevel(k, shadeW, p0, q0, p1, q1, 0.04, LEAF, f);
    k.panel(white, p0 + 0.04, q0 + 0.04, p1 - 0.04, q1 - 0.04, f);
  } else k.panel(white, a, y0, c, y0 + foot, LEAF);
  for (let i = 0; i < rows; i++) {
    const y = y0 + foot + i * (gh + rail), t = y + gh;
    k.panel(white, a, t, c, t + rail, LEAF);
    if (k.hi) {
      bevel(k, shadeW, a, y, c, t, b, LEAF, GLASS);
      k.panel(leafGlass, a + b, y + b, c - b, t - b, GLASS);
    } else k.panel(leafGlass, a, y, c, t, GLASS);
  }
}

function pilasters(k: Kit, x0: number, x1: number, y0: number, y1: number) {
  const d = 0.4, mid = (x0 + x1) / 2;
  if (!k.mid) return block(k, white, x0, y0, x1, y1, d);
  if (!k.hi) return pier(k, white, x0, x1, [[y0, 0.03, d + 0.03], [y0 + 0.24, 0.03, d + 0.03], [y0 + 0.24, 0, d], [y1 - 0.3, 0, d], [y1 - 0.3, 0.03, d + 0.03], [y1, 0.03, d + 0.03]]);
  const lo = y0 + 0.34, hi = y1 - 0.34;
  pier(k, white, x0, x1, [[y0, 0.04, d + 0.04], [y0 + 0.22, 0.04, d + 0.04], [y0 + 0.22, 0.03, d + 0.03], [y0 + 0.27, 0.025, d + 0.025], [lo, 0, d]]);
  pier(k, white, x0, x1, [[hi, 0, d], [hi + 0.015, 0.02, d + 0.02], [hi + 0.05, 0.02, d + 0.02], [hi + 0.065, 0, d], [y1 - 0.15, 0, d], [y1 - 0.08, 0.035, d + 0.035], [y1, 0.035, d + 0.035]]);
  const g = 0.016, q = d - 0.02;
  k.panel(white, x0, lo, mid - g, hi, d); k.panel(white, mid + g, lo, x1, hi, d);
  k.polyTo(lap, [[mid - g, lo, d], [mid, lo, q], [mid, hi, q], [mid - g, hi, d]], [1, 0, 1]);
  k.polyTo(cove, [[mid, lo, q], [mid + g, lo, d], [mid + g, hi, d], [mid, hi, q]], [-1, 0, 1]);
  k.polyTo(white, [[x0, lo, 0], [x0, lo, d], [x0, hi, d], [x0, hi, 0]], [-1, 0, 0]);
  k.polyTo(white, [[x1, lo, d], [x1, lo, 0], [x1, hi, 0], [x1, hi, d]], [1, 0, 0]);
  k.panel(joint, mid - 0.01, hi + 0.065, mid + 0.01, y1 - 0.15, d + 0.012);
}

function entrance(k: Kit) {
  const top = EAVE - 0.68, cap = top - 0.14, D0 = 0.8, P0 = 1.2, P1 = 1.96, leafTop = BASE + 2.4, head = BASE + 3.0, back = 0.12;
  if (!k.mid) {
    k.panel(white, -P0, BASE, P0, cap, 0.03);
    for (const s of [-1, 1]) k.panel(leafGlass, s * 0.4 - 0.24, BASE + 0.3, s * 0.4 + 0.24, head - 0.12, 0.06);
  }
  pilasters(k, P0, P1, BASE, cap); pilasters(k, -P1, -P0, BASE, cap);
  if (k.hi) {
    pier(k, white, -P1, P1, [[cap, 0.035, 0.435], [cap + 0.06, 0.08, 0.48], [top, 0.08, 0.48]]);
    k.polyTo(cove, [[-P0, cap, back], [P0, cap, back], [P0, cap, 0.435], [-P0, cap, 0.435]], [0, -1, 0]);
    k.polyTo(white, [[-P1 - 0.08, top, 0], [P1 + 0.08, top, 0], [P1 + 0.08, top, 0.48], [-P1 - 0.08, top, 0.48]], [0, 1, 0]);
  } else block(k, white, -P1 - 0.07, cap, P1 + 0.07, top, 0.47);
  if (k.mid) {
    const A = D0 + 0.16, B = D0 + 0.1;
    k.panel(white, -P0, BASE, -A, cap, back); k.panel(white, A, BASE, P0, cap, back); if (k.hi) {
      const f0 = head + 0.22, f1 = cap - 0.06, w = A - 0.1;
      k.panel(white, -A, head + 0.16, A, f0, back); k.panel(white, -A, f1, A, cap, back);
      k.panel(white, -A, f0, -w, f1, back); k.panel(white, w, f0, A, f1, back);
      bevel(k, shadeW, -w, f0, w, f1, 0.03, back, back - 0.03);
      k.panel(white, -w + 0.03, f0 + 0.03, w - 0.03, f1 - 0.03, back - 0.03);
    } else k.panel(white, -A, head + 0.16, A, cap, back);
    for (const [o, i, d, z] of [[A, B, 0.16, back], [B, D0, 0.21, 0.16]]) {
      block(k, white, -o, BASE, -i, head + i - D0, d, 'bt', z); block(k, white, i, BASE, o, head + i - D0, d, 'bt', z);
      block(k, white, -o, head + i - D0, o, head + o - D0, d, 'b', z);
      k.polyTo(cove, [[-i, head + i - D0, z], [i, head + i - D0, z], [i, head + i - D0, d], [-i, head + i - D0, d]], [0, -1, 0]);
    }
    for (const s of [-1, 1]) k.polyTo(cove, [[s * D0, BASE, LEAF], [s * D0, BASE, 0.16], [s * D0, head, 0.16], [s * D0, head, LEAF]], [-s, 0, 0]);
    k.polyTo(cove, [[-D0, head, LEAF], [D0, head, LEAF], [D0, head, 0.16], [-D0, head, 0.16]], [0, -1, 0]);
    const j = 0.012;
    leaf(k, -D0, -j, BASE, leafTop, 4, 0.36, 0.13);
    leaf(k, j, D0, BASE, leafTop, 4, 0.36, 0.13);
    k.panel(joint, -j, BASE, j, leafTop, LEAF - 0.01);
    bevel(k, shadeW, -D0, leafTop, D0, leafTop + 0.1, 0.025, LEAF, LEAF + 0.035);
    k.panel(white, -D0 + 0.025, leafTop + 0.025, D0 - 0.025, leafTop + 0.075, LEAF + 0.035);
    leaf(k, -D0, 0, leafTop + 0.1, head, 1, 0.09, 0.11);
    leaf(k, 0, D0, leafTop + 0.1, head, 1, 0.09, 0.11);
  }
  if (k.hi) {
    k.panel(joint, -0.008, leafTop + 0.1, 0.008, head, LEAF + 0.012);
    block(k, M.steel, -D0, BASE, D0, BASE + 0.025, 0.18, 'bew', LEAF);
    for (const s of [-1, 1]) {
      const x = s * 0.082, y = BASE + 0.95;
      for (const e of [0, 0.2]) k.box(hardware, x - 0.015, y + e, LEAF, x + 0.015, y + e + 0.03, LEAF + 0.05, 'n');
      k.box(hardware, x - 0.014, y - 0.02, LEAF + 0.05, x + 0.014, y + 0.25, LEAF + 0.075, '');
      k.box(hardware, x - 0.022, y + 0.33, LEAF, x + 0.022, y + 0.38, LEAF + 0.02, 'n');
      for (const h of [0.3, 1.2, 2.05]) k.box(hardware, s * (D0 - 0.012) - 0.012, BASE + h, LEAF, s * (D0 - 0.012) + 0.012, BASE + h + 0.11, LEAF + 0.025, 'n');
    }
    const z = 0.36, y = BASE + 2.72;
    k.box(M.iron, -0.012, y + 0.3, z - 0.012, 0.012, cap, z + 0.012, 'bt');
    k.cone(M.iron, 0, y + 0.24, z, 0.12, 0.1, 6, true);
    k.lathe(M.lamp, 0, y, z, [[0.055, 0], [0.095, 0.24]], 6, { flat: true });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.2832; k.beam(M.iron, [Math.cos(a) * 0.057, y, z + Math.sin(a) * 0.057], [Math.cos(a) * 0.097, y + 0.24, z + Math.sin(a) * 0.097], 0.015); }
    k.lathe(M.iron, 0, y - 0.06, z, [[0.0, 0], [0.065, 0.06]], 6, { flat: true });
    k.light([0, top - 0.5, 1.5], 0xffd9a0, 0.6, 8);
  }
  const end = k.steps(stepM, 0.2, 2.6, BASE, 1.3, 0.32);
  for (const x of [-1.02, 1.42]) handrail(k, x, BASE, 1.25, end - 0.1);

  const x0 = -5.6, x1 = -1.1, z0 = 0.15, z1 = 1.3;
  k.quad(stepM, [x0, 0.05, z1], [x1, BASE, z1], [x1, BASE, z0], [x0, 0.05, z0]);
  k.quad(railM, [x0, -0.5, z1], [x1, -0.5, z1], [x1, BASE, z1], [x0, 0.05, z1]);
  k.solidQuad([x0, 0.05, z1], [x1, BASE, z1], [x1, BASE, z0], [x0, 0.05, z0]);
  k.rail(railM, [x0, 0.05, z1 - 0.05], [x1, BASE, z1 - 0.05], 0.9);
  k.rail(railM, [x0, 0.05, z0 + 0.05], [x1, BASE, z0 + 0.05], 0.9);
}

function front(k: Kit) {
  k.relief(white, -4.15, EAVE - 0.56, 4.15, EAVE - 0.2, 0.04);
  const words: [string, number, number][] = [['FIRST   CHURCH', -4.1, -0.62], ['OF   CHRIST', -0.3, 1.92], ['SCIENTIST', 2.2, 4.1]];
  for (const [text, x0, x1] of words) spread(k, { text, fg: 0x2c343a, bg: null, font: 'serif' }, (x0 + x1) / 2, EAVE - 0.39, x1 - x0 + 0.1, 0.5, 0.06, text.length * 0.5);
  entrance(k);
  clapboard(k);
  cornice(k, W);
  if (!k.mid) return;
  rakes(k, W, RISE);
  const vy = EAVE + 1.85, hw = 0.72, vh = (hw * RISE) / W;
  k.poly(vent, [[-hw, vy, 0.03], [hw, vy, 0.03], [0, vy + vh, 0.03]]);
  if (k.hi) {
    for (let i = 1; i < 5; i++) { const y = (vh * i) / 5, h = hw * (1 - i / 5); k.panel(shadeW, -h, vy + y, h, vy + y + 0.03, 0.04); }
    k.relief(white, -hw - 0.08, vy - 0.07, hw + 0.08, vy, 0.05);
  }
}

const sash = (w: number, h: number, cols = 3, rows = 4): WinOpts => ({ w, h, frame: white, trim: null, cols, rows, lit: 0.2 });
const tall = sash(1.0, 2.2, 3, 6), small = sash(0.75, 1.3, 3, 4);

function cased(k: Kit, x: number, y: number, o: WinOpts) {
  const hw = o.w! / 2, h = o.h!, cols = o.cols ?? 1, rows = o.rows ?? 2;
  if (k.mid) {
    k.panel(white, x - hw - 0.1, y - 0.06, x + hw + 0.1, y + h + 0.1, 0.02);
    if (k.hi) {
      k.relief(stone, x - hw - 0.14, y - 0.12, x + hw + 0.14, y - 0.02, 0.12);
      k.relief(white, x - hw - 0.12, y + h + 0.08, x + hw + 0.12, y + h + 0.16, 0.06);
    }
  }
  k.win(x, y, { ...o, cols: 1, rows: 1 });
  if (!k.mid) return;
  const mid = y + h / 2;
  k.panel(white, x - hw, mid - 0.035, x + hw, mid + 0.035, 0.07);
  if (!k.hi) return;
  for (let i = 1; i < cols; i++) { const u = x - hw + (2 * hw * i) / cols; k.panel(white, u - 0.014, y, u + 0.014, y + h, 0.06); }
  for (let i = 1; i < rows; i++) { const v = y + (h * i) / rows; if (Math.abs(v - mid) > 0.05) k.panel(white, x - hw, v - 0.014, x + hw, v + 0.014, 0.062); }
}

function glazedDoor(k: Kit, x: number, y: number, w = 0.95, h = 2.1) {
  k.panel(white, x - w / 2 - 0.12, y, x + w / 2 + 0.12, y + h + 0.12, 0.03);
  if (!k.mid) return;
  k.panel(lap, x - w / 2, y + h, x + w / 2, y + h + 0.02, 0.04);
  const cols = k.hi ? 3 : 1, rows = k.hi ? 3 : 1, gw = w - 0.35, gh = 0.95;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = x - gw / 2 + (i * gw) / cols, b = y + 0.95 + (j * gh) / rows;
    k.panel(pane, a + 0.02, b + 0.02, a + gw / cols - 0.02, b + gh / rows - 0.02, 0.05);
  }
  if (k.hi) {
    k.box(M.iron, x + w / 2 - 0.12, y + 0.95, 0.03, x + w / 2 - 0.07, y + 1.0, 0.1, 'n');
    k.panel(shadeW, x - gw / 2, y + 0.2, x + gw / 2, y + 0.22, 0.04);
    k.panel(shadeW, x - gw / 2, y + 0.75, x + gw / 2, y + 0.77, 0.04);
  }
}

function downspout(k: Kit, x: number, top = EAVE - DROP - 0.15) {
  if (!k.mid) return;
  k.box(white, x - 0.05, -0.3, 0.03, x + 0.05, top - 0.2, 0.11, 'bnt');
  if (k.hi) k.beam(white, [x, top - 0.22, 0.07], [x, top + 0.02, OVER - 0.06], 0.09);
}

const VW = 4.2, VX = -W - 1.9, VZ = -15.4, VRISE = 2.45;

function vestibule(k: Kit) {
  clapboard(k, VW, VRISE);
  glazedDoor(k, 2.4, 0.8, 1.0, 2.2);
  cased(k, -1.6, 1.7, tall);
  const end = k.steps(stepM, 2.4, 2.0, 0.8, 0.6, 0.32);
  for (const s of [-1, 1]) k.rail(M.iron, [2.4 + s * 0.95, 0.8, 0.5], [2.4 + s * 0.95, 0, end], 0.9);
  if (!k.mid) return;
  rakes(k, VW, VRISE);
  for (const s of [-1, 1]) {
    k.relief(white, s * (VW - 0.7), EAVE - 0.2, s * (VW + 0.1), EAVE, 0.28);
    k.box(white, s * (VW - 0.15) - 0.05, -0.3, 0.02, s * (VW - 0.15) + 0.05, EAVE - 0.2, 0.1, 'bnt');
  }
}

function crossRoof(k: Kit) {
  const s = VRISE / VW, w = VW + OVER, y0 = EAVE - OVER * s, x0 = VX - OVER, back = -0.2;
  for (const d of [-1, 1]) {
    const a: V3 = [x0, y0, VZ + d * w], b: V3 = [back, y0, VZ + d * w], c: V3 = [back, EAVE + VRISE, VZ], e: V3 = [x0, EAVE + VRISE, VZ];
    k.polyTo(roof, [a, b, c, e], [0, 1, d]);
    if (k.mid) {
      k.polyTo(shadeW, [a, b, c, e].map(([x, y, z]): V3 => [x, y - 0.04, z]), [0, -1, -d]);
      k.box(white, VX, y0 - 0.16, VZ + d * w - (d > 0 ? OVER : 0), -W, y0, VZ + d * w + (d > 0 ? 0 : OVER), 'et');
    }
  }
  k.polyTo(clap, [[VX, EAVE, VZ - VW], [VX, EAVE, VZ + VW], [VX, EAVE + VRISE, VZ]], [-1, 0, 0]);
}

function hood(k: Kit, x0: number, x1: number, y: number, d: number) {
  const H = 0.95;
  const prof: P2[] = k.mid ? [[0, d], [0.12, d * 0.74], [0.3, d * 0.56], [0.58, d * 0.42], [H, d * 0.34]] : [[0, d], [H, d * 0.3]];
  const at = (j: number, side: number): V3 => { const [h, o] = prof[j]; return [side < 0 ? x0 - o * 0.45 : x1 + o * 0.45, y + h, o]; };
  for (let j = 0; j < prof.length - 1; j++) {
    const a = at(j, -1), b = at(j, 1), c = at(j + 1, 1), e = at(j + 1, -1);
    k.polyTo(patina, [a, b, c, e], [0, 1, 1]);
    k.polyTo(patina, [b, [b[0], b[1], 0], [c[0], c[1], 0], c], [1, 1, 0]);
    k.polyTo(patina, [a, [a[0], a[1], 0], [e[0], e[1], 0], e], [-1, 1, 0]);
    if (k.hi) for (let i = 0; i <= 9; i++) {
      const t = i / 9, p = (u: V3, v: V3): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + 0.012, u[2] + 0.012];
      k.beam(patinaD, p(a, b), p(e, c), 0.035);
    }
  }
  const a = at(0, -1), b = at(0, 1), n = prof.length - 1, t0 = at(n, -1), t1 = at(n, 1);
  k.polyTo(white, [a, b, [b[0], y, 0], [a[0], y, 0]], [0, -1, 0]);
  k.polyTo(patina, [t0, t1, [t1[0], t1[1], 0], [t0[0], t0[1], 0]], [0, 1, 0]);
  if (k.mid) k.box(patinaD, a[0], y - 0.07, d - 0.05, b[0], y + 0.01, d + 0.01, '');
}

function walk(k: Kit, m: Mat, x0: number, x1: number, z0: number, z1: number) {
  const n = 8, p = (x: number, z: number, dy = 0.04): V3 => [x, k.terrain(x, z) + dy, z];
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
    k.polyTo(m, [p(x0, a), p(x1, a), p(x1, b), p(x0, b)], [0, 1, 0]);
    for (const [x, s] of [[x0, -1], [x1, 1]]) k.polyTo(m, [p(x, a), p(x, b), p(x, b, -0.3), p(x, a, -0.3)], [s, 0, 0]);
  }
}

function readingRoom(k: Kit) {
  const x0 = -27.0, x1 = -25.05, d = 0.62, c = 0.52, y0 = 0.85, y1 = 2.3;
  glazedDoor(k, -24.35, 0.1);
  k.box(stepM, -25.15, -0.6, 0, -23.55, 0.1, 1.3, 'bn');
  k.prism(white, [[x0, 0], [x0 + c, d], [x1 - c, d], [x1, 0]], y0, y1, white, true);
  k.solid(x0, y0, 0, x1, y1, d);
  k.panel(pane, x0 + c + 0.08, y0 + 0.14, x1 - c - 0.08, y1 - 0.14, d + 0.01);
  for (const s of [-1, 1]) k.at(s < 0 ? x0 + c / 2 : x1 - c / 2, 0, d / 2, s * Math.atan2(d, c), () => k.panel(pane, -0.31, y0 + 0.14, 0.31, y1 - 0.14, 0.01));
  hood(k, -26.75, -23.75, y1, 1.0);
  cased(k, -26.0, 3.4, sash(1.0, 1.1, 4, 4));
  cased(k, -22.2, 3.05, sash(0.85, 1.3, 4, 4));
  cased(k, -22.2, 1.3, sash(0.65, 0.9, 3, 3));
  if (!k.mid) return;
  for (const x of [-27.08, -19.9]) downspout(k, x);
  if (k.hi) {
    k.relief(paper, -23.6, 1.45, -23.1, 2.1, 0.03);
    k.relief(board, -23.6, 1.1, -23.1, 1.35, 0.03);
  }
  walk(k, stepM, -24.95, -23.75, 1.3, 5.2);
  const g = k.terrain(-23.42, 4.23);
  k.at(0.45, g, 0, 0, () => {
    k.box(board, -23.9, -0.3, 4.2, -23.84, 1.55, 4.26);
    k.box(board, -23.9, 1.42, 4.2, -23.84, 1.48, 4.95, '');
    k.box(white, -23.9, 1.0, 4.32, -23.84, 1.38, 4.92, '');
    for (const s of [-1, 1]) k.at(-23.87, 0, 4.62, (s * Math.PI) / 2, () => k.sign({ text: 'Reading Room\nSunday School', fg: 0x3a3a3a, bg: 0xf2f0ea, font: 'bold' }, 0, 1.19, 0.58, 0.34, 0.04));
  });
}

function noticeBoard(k: Kit) {
  for (const s of [-1, 1]) k.box(white, s * 0.95 - 0.07, -0.8, -0.07, s * 0.95 + 0.07, 2.05, 0.07);
  k.box(white, -0.95, 0.7, -0.06, 0.95, 2.0, 0.06, '');
  k.solid(-1.0, -0.5, -0.07, 1.0, 2.0, 0.07);
  if (!k.mid) return;
  k.box(white, -1.08, 2.05, -0.12, 1.08, 2.12, 0.12, '');
  k.panel(board, -0.8, 0.82, 0.8, 1.62, 0.07);
  if (k.hi) for (const [x, y, w, h] of [[-0.6, 1.28, 0.17, 0.22], [-0.3, 1.3, 0.17, 0.22], [0.05, 1.26, 0.22, 0.17], [0.42, 1.3, 0.17, 0.22], [-0.5, 0.96, 0.22, 0.16], [-0.08, 0.94, 0.17, 0.22], [0.3, 0.98, 0.17, 0.2]]) {
    k.panel(paper, x, y, x + w, y + h, 0.08);
    for (let i = 1; i < 5; i++) k.panel(vent, x + 0.03, y + (h * i) / 5, x + w - 0.03, y + (h * i) / 5 + 0.008, 0.085);
  }
  spread(k, { text: 'FIRST CHURCH OF CHRIST SCIENTIST', fg: 0x3d4a52, bg: null, font: 'serif' }, 0, 1.8, 1.75, 0.14, 0.08, 14);
}

const model: Model = {
  key: 'christ_scientist_church',
  name: 'First Church of Christ Scientist',
  ref: [1178.3, 18.3, 1189.5, 45.7],
  match: /(?!)/,
  ids: ['osm:way/904628673'],
  view: [0, -1],
  ownCollision: true,
  height: EAVE,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(1182.75, 0, 18.4, Math.PI + 0.022, () => {
      k.box(brick, -W, -3, -LEN, W, EAVE, 0, 'bt');
      k.box(brick, VX, -3, VZ - VW, -W, EAVE, VZ + VW, 'bte');
      k.solid(-W, -3, -LEN, W, EAVE, 0);
      k.solid(VX, -3, VZ - VW, -W, EAVE, VZ + VW);
      k.gable(roof, -W, -LEN, W, 0, EAVE, RISE, 'z', clap, OVER);
      crossRoof(k);
      const eave = (sd: number, z0: number, z1: number) => k.box(white, sd * W, EAVE - DROP - 0.16, z0, sd * (W + OVER), EAVE - DROP + 0.01, z1, sd > 0 ? 'wt' : 'et');
      eave(1, -LEN - OVER, OVER);
      eave(-1, -LEN - OVER, VZ - VW);
      eave(-1, VZ + VW, OVER);
      front(k);
      k.at(-6.2, 0, 7, 0, () => noticeBoard(k));
      k.at(W, 0, 0, Math.PI / 2, () => {
        for (let i = 0; i < 4; i++) cased(k, 3.2 + i * 5, 1.6, tall);
        for (const x of [22.4, 25.2]) { cased(k, x, 1.0, small); cased(k, x, 3.0, sash(0.75, 1.2)); }
        for (const x of [0.2, 13.6, LEN - 0.2]) downspout(k, x);
      });
      k.at(VX, 0, VZ, -Math.PI / 2, () => vestibule(k));
      k.at(-W, 0, 0, -Math.PI / 2, () => {
        for (const d of [2.6, 5.6, 8.6]) cased(k, -d, 1.6, tall);
        downspout(k, -0.2);
        readingRoom(k);
      });
      k.at(0, 0, -LEN, Math.PI, () => {
        clapboard(k);
        rakes(k, W, RISE);
        for (const x of [-2.7, -0.9, 0.9, 2.7]) cased(k, x, 0.9, small);
        for (const x of [-2.4, 0, 2.4]) cased(k, x, 3.05, sash(0.75, 1.2));
        if (k.mid) {
          for (const sd of [-1, 1]) k.relief(white, sd * (W - 0.7), EAVE - 0.2, sd * (W + 0.1), EAVE, 0.28);
          k.panel(white, -0.4, EAVE + 0.65, 0.4, EAVE + 1.45, 0.03);
          k.panel(vent, -0.32, EAVE + 0.73, 0.32, EAVE + 1.37, 0.04);
          if (k.hi) for (let i = 1; i < 8; i++) k.panel(shadeW, -0.32, EAVE + 0.73 + i * 0.08, 0.32, EAVE + 0.76 + i * 0.08, 0.05);
        }
      });
    });
  },
};
export default model;
