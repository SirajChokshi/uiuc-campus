import { M, mat, tint, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { frame, glass, glassDoors, lite } from './_shared.ts';

const brick = mat('brick', 0x7a4a40);
const base = mat('brick', 0x6a463e);
const buff = mat('brick', 0xcfb184);
const orange = mat('brick', 0xc39a6c);
const lime = mat('plain', 0xcac5b9, { r: 0.85 });
const ashlar = mat('rough', 0xbcb7ac);
const trim = mat('plain', 0xd9d6cc, { r: 0.6 });
const roof = mat('slate', 0x5f6166, { r: 0.8 });
const slate = mat('slate', 0x5b666b);
const rust = mat('plain', 0x74403a, { r: 0.6, m: 0.3 });

const CX = -508.95, CZ = -412.85, W = 27.4, D = 22, YAW = 0.018;
const TOPB = 2.35, EAVE = 10.1, RIDGE = 5.8, OVER = 0.9;
const BAY = 4, NOTCH = 2.6;

const strip = (k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d = 0.04) => (k.hi && d > 0.05 ? k.relief(m, x0, y0, x1, y1, d) : k.panel(m, x0, y0, x1, y1, d));

function belts(k: Kit, x0: number, x1: number) {
  if (k.lo) return;
  strip(k, buff, x0, 5.75, x1, 6.02, 0.02);
  strip(k, buff, x0, 6.72, x1, 6.86, 0.02);
}

function frieze(k: Kit, x0: number, x1: number, y = 8.72) {
  if (x1 - x0 < 0.6) return;
  if (k.lo) { k.panel(mat('plain', 0x9a7a62), x0, y, x1, y + 1.25, 0.05); return; }
  k.panel(buff, x0, y, x1, y + 0.13, 0.02); k.panel(buff, x0, y + 1.12, x1, y + 1.3, 0.02);
  if (!k.hi) { k.panel(mat('plain', 0x9a7a62), x0, y + 0.4, x1, y + 0.85, 0.02); return; }
  const n = Math.max(1, Math.round((x1 - x0) / 0.95)), w = (x1 - x0) / n, cy = y + 0.62, ry = 0.36, t = 0.1;
  for (let i = 0; i < n; i++) {
    const cx = x0 + w * (i + 0.5), rx = w / 2;
    const P = (j: number, o: number): V3 => { const a = [[1, 0], [0, 1], [-1, 0], [0, -1]][j % 4]; return [cx + a[0] * (rx - o), cy + a[1] * (ry - o), 0.03]; };
    for (let j = 0; j < 4; j++) k.quad(buff, P(j, 0), P(j + 1, 0), P(j + 1, t * 1.3), P(j, t * 1.3));
  }
}

function sash(k: Kit, cx: number, y: number, w: number, h: number) {
  if (!k.lo) k.panel(trim, cx - w / 2, y, cx + w / 2, y + h, 0.03);
  const i = k.lo ? 0 : 0.08;
  lite(k, cx, y + i, w - 2 * i, h - 2 * i, { cols: 1, rows: 2, frame: trim, lit: 0.2, z: 0.02 });
}

function quoins(k: Kit, x: number, dir: number, y0: number, y1: number, step = 0.28, a = 0.14, b = 0.26) {
  if (!k.hi) { k.panel(lime, Math.min(x, x + dir * b), y0, Math.max(x, x + dir * b), y1, 0.05); return; }
  for (let i = 0, y = y0; y < y1 - 0.05; i++, y += step) {
    const w = i % 2 ? a : b, e = x + dir * w;
    k.panel(lime, Math.min(x, e), y, Math.max(x, e), Math.min(y + step, y1), 0.04);
  }
}

function bank(k: Kit, cx: number, n: number) {
  const pitch = 1.44, w = 1.12, half = ((n - 1) * pitch + w) / 2, x0 = cx - half, x1 = cx + half;
  if (k.lo) {
    k.panel(lime, x0 - 0.2, 3.3, x1 + 0.2, 6.02, 0.05);
    k.panel(glass, x0 + 0.1, 3.5, x1 - 0.1, 5.7, 0.1);
    k.panel(mat('plain', 0x6c7076, { r: 0.4, m: 0.3 }), x0, 7.4, x1, 9.75, 0.1);
    return;
  }
  const each = (f: (x: number) => void) => { for (let i = 0; i < n; i++) f(x0 + w / 2 + i * pitch); };
  each((x) => { sash(k, x, 3.45, w, 2.3); sash(k, x, 7.45, w, 2.3); });
  strip(k, lime, x0 - 0.2, 3.28, x1 + 0.2, 3.45, 0.1); strip(k, lime, x0 - 0.2, 5.75, x1 + 0.2, 6.03, 0.08);
  strip(k, lime, x0 - 0.2, 7.3, x1 + 0.2, 7.45, 0.1);
  quoins(k, x0, -1, 3.45, 5.75); quoins(k, x1, 1, 3.45, 5.75);
  const b = 2.0;
  for (let i = -1; i <= 1; i++) sash(k, cx + i * 1.4, 0.85, 1.15, 1.2);
  strip(k, lime, cx - b - 0.2, 2.05, cx + b + 0.2, TOPB + 0.02, 0.1); strip(k, lime, cx - b - 0.1, 0.72, cx + b + 0.1, 0.85, 0.08);
  quoins(k, cx - b, -1, 0.85, 2.05); quoins(k, cx + b, 1, 0.85, 2.05);
}

function wall(k: Kit, e: Edge, top = EAVE, table = true) {
  k.wall(base, e, -3, TOPB); k.wall(brick, e, TOPB, top);
  if (table && k.mid) k.on(e, () => k.relief(lime, 0, TOPB - 0.12, e.len, TOPB + 0.06, 0.08));
}

function corner(k: Kit, x: number, dir: number) { if (k.mid) quoins(k, x, dir, 0.3, TOPB - 0.12, 0.4, 0.3, 0.5); }

function stars(k: Kit, cx: number, y: number, pitch = 1.12, w = 0.86, h = 2.2, z = 0) {
  const half = pitch + w / 2;
  strip(k, lime, cx - half - 0.2, y - 0.16, cx + half + 0.2, y, 0.1);
  strip(k, lime, cx - half - 0.25, y + h, cx + half + 0.25, y + h + 0.32, 0.08);
  if (k.hi) {
    k.relief(lime, cx - 0.25, y + h, cx + 0.25, y + h + 0.58, 0.12);
    for (const s of [-1, 1]) k.relief(lime, cx + s * (half + 0.35) - 0.2, y + h + 0.05, cx + s * (half + 0.35) + 0.2, y + h + 0.45, 0.1);
  }
  for (let i = -1; i <= 1; i++) starWin(k, cx + i * pitch, y, w, h, z);
}

function starWin(k: Kit, cx: number, y: number, w: number, h: number, z = 0) {
  if (!k.lo) k.panel(trim, cx - w / 2, y, cx + w / 2, y + h, z + 0.03);
  const i = k.lo ? 0 : 0.07, th = Math.min(w, h * 0.45), yt = y + h - th;
  lite(k, cx, y + i, w - 2 * i, h - 2 * i, { cols: 1, frame: trim, lit: 0.2, z: z + 0.02 });
  if (k.lo) return;
  k.panel(trim, cx - w / 2, yt - 0.05, cx + w / 2, yt + 0.04, z + 0.1);
  if (!k.hi) return;
  const a = cx - w / 2 + i, b = cx + w / 2 - i, c = yt + 0.04, d = y + h - i, my = (c + d) / 2, zz = z + 0.1, t = 0.025;
  k.panel(trim, cx - t, c, cx + t, d, zz); k.panel(trim, a, my - t, b, my + t, zz);
  const q = t * 2.4;
  k.quad(trim, [a, c, zz], [a + q, c, zz], [b, d, zz], [b - q, d, zz]);
  k.quad(trim, [b - q, c, zz], [b, c, zz], [a + q, d, zz], [a, d, zz]);
}

function eaves(k: Kit, x0: number, x1: number) {
  k.box(trim, x0, EAVE - 0.18, 0, x1, EAVE + 0.08, OVER, k.lo ? 'newb' : 'n');
  if (k.hi) for (let x = x0 + 1.2; x < x1 - 1; x += 1.1) k.box(trim, x - 0.07, EAVE - 0.4, 0, x + 0.07, EAVE - 0.18, OVER - 0.15, 'nt');
}

function dormer(k: Kit, cx: number, y: number, w = 4, h = 1.6, depth = 7, hipped = false) {
  k.box(slate, cx - w / 2, y - 0.8, -depth, cx + w / 2, y + h, 0, 'bnt');
  const rise = w * 0.42;
  if (hipped) k.hip(roof, cx - w / 2, -depth, cx + w / 2, 0, y + h, rise, 0.3);
  else {
    k.gable(roof, cx - w / 2, -depth, cx + w / 2, 0, y + h, rise, 'z', slate, 0.25);
    if (k.mid) for (const s of [-1, 1]) k.beam(trim, [cx + s * (w / 2 + 0.2), y + h - 0.2, 0.2], [cx, y + h + rise - 0.03, 0.2], 0.16, 0.2);
  }
  if (k.lo) { k.panel(glass, cx - w * 0.3, y + 0.2, cx + w * 0.3, y + h - 0.1, 0.08); return; }
  k.panel(trim, cx - 1.05, y, cx + 1.05, y + h, 0.02);
  for (const s of [-1, 1]) starWin(k, cx + s * 0.66, y + 0.15, 0.6, h - 0.3);
  k.panel(mat('plain', 0x6d6259), cx - 0.26, y + 0.15, cx + 0.26, y + h - 0.15, 0.05);
  if (k.hi) for (let yy = y + 0.25; yy < y + h - 0.2; yy += 0.14) k.panel(M.shadow, cx - 0.24, yy, cx + 0.24, yy + 0.05, 0.07);
}

function porch(k: Kit, c: number) {
  const x0 = c - BAY / 2, x1 = c + BAY / 2, R = 1.2, spring = 2.4, top = 5.5;
  const ceil = spring + R + 0.02, inner = tint(base, 0.85);
  for (const [a, b] of [[x0, c - R], [c + R, x1]]) { k.box(ashlar, a, -1, -0.6, b, spring, 0, 'bt'); k.panel(brick, a, spring, b, top, 0); }
  k.at(0, 0, -0.6, 0, () => k.arcade(brick, c - R, c + R, spring, top, [[c, R * 2, R]], 0.6));
  k.box(brick, x0, top - 0.1, -NOTCH, x1, top, 0, 'nsewb');
  k.quad(inner, [c - R, 0, -0.6], [c - R, 0, -NOTCH], [c - R, ceil, -NOTCH], [c - R, ceil, -0.6]);
  k.quad(inner, [c + R, 0, -NOTCH], [c + R, 0, -0.6], [c + R, ceil, -0.6], [c + R, ceil, -NOTCH]);
  k.quad(tint(trim, 0.7), [c - R, ceil, -NOTCH], [c + R, ceil, -NOTCH], [c + R, ceil, -0.6], [c - R, ceil, -0.6]);
  k.box(M.concrete, c - R, -1, -NOTCH, c + R, 0.3, 0.3, 'bn');
  k.panel(tint(base, 0.75), c - R, 0, c + R, ceil, -NOTCH);
  glassDoors(k, c, 0.3, 1.9, 2.8, trim, -NOTCH);
  k.archRing(orange, c, spring, 1.08, 0.36, 0.05);
  k.relief(lime, c - 0.16, spring + 1.1, c + 0.16, spring + 1.75, 0.12);
  strip(k, orange, x0, 4.95, x1, top, 0.06);
  k.relief(tint(lime, 1.04), c - 1.5, 4.45, c + 1.5, 4.85, 0.05);
  k.sign({ text: 'COLONEL WOLFE SCHOOL', fg: 0x77726a, bg: 0xd3cdbf, font: 'serif' }, c, 4.65, 2.9, 0.36, 0.07);
  if (k.mid) {
    k.relief(lime, x0, spring - 0.1, c - R + 0.1, spring + 0.08, 0.1, -0.6); k.relief(lime, c + R - 0.1, spring - 0.1, x1, spring + 0.08, 0.1, -0.6);
    if (k.hi) { for (let x = x0 + 0.2; x < x1; x += 0.4) k.cbox(brick, x, top, -0.15, 0.26, 0.6, 0.28, 'bt'); }
    else k.box(brick, x0, top, -0.3, x1, top + 0.6, 0, 'nb');
    k.box(brick, x0, top + 0.6, -0.3, x1, top + 0.9, 0, 'new');
    k.cbox(M.lamp, c, spring + R - 0.3, -1.4, 0.3, 0.3, 0.3, '');
    k.light([c, 2.8, 0.8]);
  }
}

function fireEscape(k: Kit, x: number, end: number) {
  if (k.lo) return;
  const y = 7.35, z0 = 0.1, z1 = 1.3;
  k.box(rust, x - 1, y - 0.1, z0, x + 1.2, y, z1, 'n');
  for (const z of [0.35, 1.25]) {
    k.beam(rust, [x + 1.2, y, z], [end, 0.1, z], 0.06, 0.22);
    k.beam(rust, [x + 1.2, y + 1, z], [end, 1.1, z], 0.05);
  }
  k.rail(rust, [x - 1, y, z1], [x + 1.2, y, z1]); k.rail(rust, [x - 1, y, z0], [x - 1, y, z1]);
  if (!k.hi) { k.quad2(tint(rust, 0.8), [x + 1.2, y, 0.35], [end, 0.1, 0.35], [end, 0.1, 1.25], [x + 1.2, y, 1.25]); return; }
  for (let i = 1; i < 32; i++) { const t = i / 32, px = x + 1.2 + (end - x - 1.2) * t, py = y + (0.1 - y) * t; k.box(rust, px - 0.12, py - 0.03, 0.35, px + 0.12, py, 1.25, 'b'); }
  for (let i = 1; i < 6; i++) { const t = i / 6, px = x + 1.2 + (end - x - 1.2) * t, py = y + (0.1 - y) * t; k.beam(rust, [px, py, 1.25], [px, py + 1, 1.25], 0.04); }
}

export default {
  key: 'campustown_north_wolfe_school',
  name: 'Colonel Wolfe School',
  ids: ['osm:way/523946030'],
  match: /(?!)/,
  ref: [-522.9, -424.1, -495, -401.6],
  height: EAVE,
  ownCollision: true,
  view: [-0.5, -1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    const F = frame(k, CX, CZ, W, D, YAW), { x0, x1, z0, z1 } = F;
    F.run(() => {
      const h = BAY / 2;
      const o = 0.9;
      k.solidPrism([[x0, z1], [-h, z1], [-h, z1 - 1.2], [h, z1 - 1.2], [h, z1], [x1, z1], [x1, z0], [o, z0], [o, z0 + 1.6], [-o, z0 + 1.6], [-o, z0], [x0, z0]], -3, EAVE);

      const flank = (e: Edge, side: 'l' | 'r') => {
        wall(k, e);
        k.on(e, () => {
          const L = e.len, c = L / 2 + (side === 'l' ? 0.2 : -0.2);
          belts(k, 0, L); bank(k, c, 5);
          frieze(k, 0, c - 3.7); frieze(k, c + 3.7, L);
          corner(k, side === 'l' ? 0 : L, side === 'l' ? 1 : -1);
        });
      };
      const N = F.side('N'), S = F.side('S'), E = F.side('E'), Wf = F.side('W');
      for (const e of [N, S]) { flank(F.edge(...e.at(0), ...e.at(e.len / 2 - h)), 'l'); flank(F.edge(...e.at(e.len / 2 + h), ...e.at(e.len)), 'r'); }

      k.on(N, () => {
        const c = W / 2;
        eaves(k, -OVER, c - h + 0.3); eaves(k, c + h - 0.3, W + OVER);
        k.box(brick, c - h, 5.5, -NOTCH, c - h + 0.01, EAVE, 0, 'nswtb');
        k.box(brick, c + h - 0.01, 5.5, -NOTCH, c + h, EAVE, 0, 'nsetb');
        k.panel(brick, c - h, 5, c + h, EAVE + 1.6, -NOTCH);
        k.at(0, 0, -NOTCH, 0, () => { stars(k, c, 6.6, 1.0, 0.8, 2.4); belts(k, c - h, c + h); });
        porch(k, c);
        k.quad(tint(trim, 0.8), [c - h, EAVE, -NOTCH], [c + h, EAVE, -NOTCH], [c + h, EAVE, 0], [c - h, EAVE, 0]);
        fireEscape(k, c + h + 1.2, c + h + 9);
        k.at(0, 0, -1, 0, () => { dormer(k, c - 7.7, 11.0); dormer(k, c + 7.7, 11.0); });
        k.at(0, 0, -3.2, 0, () => dormer(k, c, 12.0, 4, 1.5, 8, true));
      });

      k.on(S, () => {
        const c = W / 2;
        eaves(k, -OVER, W + OVER);
        k.box(brick, c - h, -3, -1.2, c - h + 0.01, EAVE, 0, 'nswtb'); k.box(brick, c + h - 0.01, -3, -1.2, c + h, EAVE, 0, 'nsetb');
        k.at(0, 0, -1.2, 0, () => {
          k.panel(base, c - h, -3, c + h, TOPB, 0); k.panel(brick, c - h, TOPB, c + h, EAVE, 0);
          belts(k, c - h, c + h); frieze(k, c - h, c + h); stars(k, c, 5.75);
          if (k.mid) { strip(k, lime, c - h, TOPB - 0.12, c - 0.8, TOPB + 0.06, 0.06); strip(k, lime, c + 0.8, TOPB - 0.12, c + h, TOPB + 0.06, 0.06); }
          k.panel(trim, c - 0.85, 0.3, c + 0.85, 3.75, 0.03);
          glassDoors(k, c, 0.3, 1.6, 3.3, trim);
          strip(k, lime, c - 1.05, 3.75, c + 1.05, 4.08, 0.1);
          k.box(M.concrete, c - 1.2, -1, 0, c + 1.2, 0.3, 1.0, 'bn');
        });
      });

      wall(k, E);
      k.on(E, () => {
        const c = D / 2;
        eaves(k, -OVER, D + OVER); belts(k, 0, D); bank(k, c - 5.6, 4); bank(k, c + 5.6, 4);
        frieze(k, 0, c - 8.6); frieze(k, c - 2.6, c + 2.6); frieze(k, c + 8.6, D);
        corner(k, 0, 1); corner(k, D, -1);
        k.panel(trim, c - 0.75, 0, c + 0.75, 2.9, 0.04); k.panel(trim, c - 0.65, 7.2, c + 0.65, 9.5, 0.04);
        glassDoors(k, c, 0, 1.3, 2.75, trim);
        if (k.mid) k.panel(glass, c - 0.45, 8.2, c + 0.45, 9.3, 0.07);
        k.at(0, 0, -0.5, 0, () => dormer(k, c, 11.0, 5, 1.5, 8));
      });

      wall(k, Wf);
      k.on(Wf, () => {
        const c = D / 2, P = 13.6, o = 0.6;
        eaves(k, -OVER, c - h); eaves(k, c + h, D + OVER);
        k.box(brick, c - h, -3, -7, c + h, P, o, 'b');
        k.box(lime, c - h - 0.05, P, -7, c + h + 0.05, P + 0.12, o + 0.05, 'b');
        for (const s of [-1, 1]) {
          const m = c + s * 6.2, a = s < 0 ? 0 : c + h, b = s < 0 ? c - h : D;
          belts(k, a, b); bank(k, m, 4);
          frieze(k, a, m - 3.0); frieze(k, m + 3.0, b);
        }
        corner(k, 0, 1); corner(k, D, -1);
        k.at(0, 0, o, 0, () => {
          k.panel(buff, c - h, 10.2, c + h, 10.75, 0.04); frieze(k, c - h, c + h, 11.5);
          if (k.mid) k.panel(mat('plain', 0x8f8c84), c - h, P - 0.45, c + h, P, 0.04);
          stars(k, c, 6.1, 0.95, 0.72, 2.2);
          k.panel(tint(lime, 0.92), c - 1.6, 4.0, c + 1.6, 5.2, 0.05);
          k.panel(tint(brick, 0.8), c - 1.2, 0.2, c + 1.2, 3.1, 0.05);
          if (k.hi) { k.panel(lime, c - 0.15, 1.6, c + 0.15, 2.4, 0.08); k.panel(tint(lime, 0.8), c - 1.2, 0.1, c + 1.2, 0.4, 0.08); }
        });
      });

      k.hip(roof, x0, z0, x1, z1, EAVE + 0.08, RIDGE, OVER, 9.2);
      k.box(brick, -8.2, 13, 1.9, -7.0, 17.6, 2.8, 'b', M.shadow);
      if (k.mid) k.box(lime, -8.27, 17.3, 1.83, -6.93, 17.45, 2.87);
    });
  },
} satisfies Model;
