import type { VehicleKind } from './api.ts';
import { heldHelm } from './cabinfit/helm.ts';
import { Body, type Cabin, type Shell } from './body.ts';
import { decal, label, plate, text } from './decals.ts';
import { at, L, lamp, lerp, M, MeshBuilder, solid, type Mat, type P3 } from './mesh.ts';
import { SPECS } from './specs.ts';

export interface CarLook {
  shell: Shell;
  head: [number, number, number, number];
  grille: [number, number, number];
  tail: [number, number, number, number];
  tailBar?: boolean;
  rows?: number;
  chrome?: boolean;
  extra?: (b: MeshBuilder, body: Body) => void;
}

const sh = (k: VehicleKind, o: Omit<Shell, 'l' | 'w' | 'axles' | 'r'>): Shell => { const s = SPECS[k]; return { l: s.l - 0.1, w: s.w, axles: s.axles, r: s.r, ...o }; };

export function interior(b: MeshBuilder, body: Body, c: Cabin, seat: P3, rows: number) {
  const [sx, sy, sz] = seat, belt = body.top(sz), floor = body.bot(sz) + 0.12, w = body.sx(sz, belt) - 0.08;
  const dz = c.z0 + 0.35;
  b.box(0, belt - 0.12, dz, w * 2, 0.26, 0.5, M.cabin, 0.06);
  b.box(sx, belt + 0.03, dz + 0.12, 0.34, 0.1, 0.16, M.cabin, 0.03);
  b.box(0, belt - 0.02, dz + 0.26, 0.26, 0.15, 0.02, M.gloss);
  b.box(0, floor + 0.25, sz, 0.22, 0.4, 1.1, M.cabin, 0.03);
  b.with(at(sx, belt - 0.02, sz - 0.42, 0, Math.PI / 2, 0), () => b.with(at(0, 0, 0, 0, 0, -0.4), () => {
    const was = b.rig; b.rig = heldHelm(b.xf.elements);
    b.lathe([[-0.018, 0.17], [0, 0.19], [0.018, 0.17], [0, 0.155], [-0.018, 0.17]], M.black, 16);
    b.box(0, 0, 0, 0.05, 0.1, 0.12, M.black); b.box(0, 0, 0, 0.02, 0.04, 0.34, M.black);
    b.rig = was;
  }));
  const chair = (x: number, z: number, cw: number) => {
    b.box(x, sy - 0.1, z - 0.05, cw, 0.14, 0.5, M.seat, 0.05);
    b.with(at(x, sy + 0.22, z + 0.24, 0.25), () => { b.box(0, 0, 0, cw, 0.6, 0.12, M.seat, 0.05); });
    for (const o of cw > 0.8 ? [-0.38, 0.38] : [0]) b.box(x + o, sy + 0.62, z + 0.35, 0.24, 0.17, 0.1, M.seat, 0.04);
  };
  chair(sx, sz, 0.5); chair(-sx, sz, 0.5);
  for (let i = 1; i < rows; i++) chair(0, Math.min(sz + 0.85 * i, c.z3 - 0.5), w * 2 - 0.1);
  b.box(0, c.roof - 0.13, c.z1 + 0.08, 0.22, 0.06, 0.03, M.black);
  b.both((s) => b.box(s * (w + 0.02), (floor + belt) / 2, (c.z0 + c.z3) / 2, 0.04, belt - floor, (c.z3 - c.z0) * 0.8, M.cabin));
}

export function lightBar(b: MeshBuilder, y: number, z: number, w: number, a: Mat, c: Mat) {
  b.box(0, y + 0.03, z, w, 0.05, 0.26, M.black, 0.02);
  b.box(-w / 4 - 0.04, y + 0.09, z, w / 2 - 0.08, 0.09, 0.28, a, 0.03);
  b.box(w / 4 + 0.04, y + 0.09, z, w / 2 - 0.08, 0.09, 0.28, c, 0.03);
  b.box(0, y + 0.09, z, 0.16, 0.09, 0.27, M.rev);
}

export function doorSeams(k: VehicleKind, look: CarLook, body: Body) {
  const s = SPECS[k], c = look.shell.cab!, rest = c.doors ?? c.pillars;
  let d0 = Math.max(c.z0 + 0.12, s.axles[0] + body.archR + 0.06);
  if (rest[0] - d0 < 0.9) d0 = Math.max(c.z0 + 0.12, rest[0] - 1.05);
  const doors = [d0, ...rest];
  if (c.pillars.length === 1 && (look.rows ?? 2) > 1) doors.push(Math.min(c.pillars[0] + 0.95, look.shell.bed ? c.z3 - 0.06 : s.axles[1] - body.archR * 0.6));
  if (doors.length === 1) doors.push(c.z2 - 0.05);
  return doors;
}

export function buildCar(b: MeshBuilder, glass: MeshBuilder, k: VehicleKind, look: CarLook) {
  const s = SPECS[k], body = new Body(look.shell), c = look.shell.cab!, lod = b.lod;
  body.build(b, glass);
  const hw = s.w / 2;
  const [h0, h1, hy0, hy1] = look.head, [g0, gy0, gy1] = look.grille, [t0, t1, ty0, ty1] = look.tail;
  const both = (dir: number, x0: number, x1: number, y0: number, y1: number, m: Mat | ((sd: number) => Mat), off = 0.01, skew = 0) => b.both((sd) => {
    const f = (y: number) => (x: number) => y + skew * ((Math.abs(x) - x0) / (x1 - x0));
    body.endPatch(b, dir, sd > 0 ? x0 : -x1, sd > 0 ? x1 : -x0, f(y0), f(y1), typeof m === 'function' ? m(sd) : m, off);
  });
  const ind = (sd: number) => (sd > 0 ? M.indR : M.indL);
  body.endPatch(b, -1, -g0 * hw, g0 * hw, gy0, gy1, M.gloss, 0.01, undefined, undefined, 2);
  both(-1, h0 * hw, h1 * hw, hy0, hy1, M.lens, 0.012, 0.03);
  const fb = body.bot(body.zf), rb = body.bot(body.zr);
  if (lod < 2) {
    both(-1, h0 * hw + 0.03, h1 * hw - 0.03, hy1 - 0.035, hy1 - 0.012, M.drl, 0.02, 0.03);
    both(-1, lerp(h0, h1, 0.15) * hw, lerp(h0, h1, 0.45) * hw, hy0 + 0.02, hy1 - 0.045, M.head, 0.02, 0.03);
    both(-1, lerp(h0, h1, 0.55) * hw, lerp(h0, h1, 0.85) * hw, hy0 + 0.02, hy1 - 0.045, M.head, 0.02, 0.03);
    both(-1, h1 * hw - 0.06, h1 * hw - 0.01, hy0 + 0.005, hy0 + 0.03, ind, 0.024, 0);
    body.endPatch(b, -1, -hw * 0.55, hw * 0.55, fb + 0.06, fb + 0.17, M.black, 0.01);
    body.endPatch(b, 1, -hw * 0.85, hw * 0.85, rb + 0.01, rb + 0.12, M.black, 0.01);
  } else both(-1, h0 * hw, h1 * hw, hy0 + 0.02, hy1 - 0.02, M.head, 0.03);
  if (lod === 0) {
    for (let y = gy0 + 0.03; y < gy1 - 0.01; y += 0.04) body.endPatch(b, -1, -g0 * hw + 0.02, g0 * hw - 0.02, y, y + 0.012, look.chrome ? M.chrome : M.gunmetal, 0.018);
    body.endPatch(b, -1, -0.06, 0.06, (gy0 + gy1) / 2 - 0.035, (gy0 + gy1) / 2 + 0.035, M.chrome, 0.026);
    body.endPatch(b, -1, -0.15, 0.15, fb + 0.08, fb + 0.23, M.white, 0.03, plate(), 1);
    b.both((sd) => { const z = body.ez(0.5, rb + 0.06, 1); b.tube([[sd * 0.5, rb + 0.05, z - 0.2], [sd * 0.5, rb + 0.05, z + 0.03]], 0.035, M.chrome, 10); });
  }
  both(1, t0 * hw, t1 * hw, ty0, ty1, M.tail, 0.014, 0.015);
  if (look.tailBar) body.endPatch(b, 1, -t0 * hw, t0 * hw, ty1 - 0.05, ty1 - 0.02, M.tail, 0.014);
  if (lod < 2) {
    both(1, t0 * hw + 0.02, t0 * hw + 0.14, ty0 + 0.015, ty0 + 0.05, M.rev, 0.022);
    both(1, t1 * hw - 0.14, t1 * hw - 0.03, ty0 + 0.015, ty0 + 0.05, ind, 0.022);
    const py = Math.max(rb + 0.16, Math.min(ty0 - 0.17, rb + 0.3));
    body.endPatch(b, 1, -0.15, 0.15, py, py + 0.15, M.white, 0.02, plate(), 1);
  }
  const doors = doorSeams(k, look, body), d0 = doors[0];
  b.both((sd) => {
    const mz = c.z0 + 0.28, my = body.top(mz) + 0.07, mx = body.sx(mz, body.top(mz));
    if (lod < 2) {
      b.box(sd * (mx + 0.08), my, mz, 0.2, 0.12, 0.1, M.paint, 0.04);
      b.box(sd * (mx + 0.08), my, mz + 0.052, 0.16, 0.09, 0.01, M.chrome);
      b.box(sd * mx, my - 0.05, mz, 0.1, 0.05, 0.07, M.black);
    }
    if (lod > 0) return;
    for (const z of doors) {
      const yb = Math.max(body.bot(z) + 0.08, body.archY(z) + 0.05);
      body.sidePatch(b, sd, z - 0.006, z + 0.006, yb, body.top(z) - 0.01, M.seam, 0.004, undefined, 1, 6);
    }
    for (let i = 1; i < doors.length; i++) {
      const z = doors[i] - 0.16, y = body.top(z) - 0.13;
      b.box(sd * (body.sx(z, y) + 0.008), y, z, 0.025, 0.03, 0.15, look.chrome ? M.chrome : M.paint, 0.01);
    }
    const zl = doors[doors.length - 1];
    if (zl < s.axles[1] - body.archR) body.sidePatch(b, sd, d0, zl, (z) => body.bot(z) + 0.08, (z) => body.bot(z) + 0.092, M.seam, 0.004);
    body.sidePatch(b, sd, s.axles[0] - body.archR - 0.2, s.axles[0] - body.archR - 0.1, s.r + 0.2, s.r + 0.24, ind(sd), 0.006, undefined, 1);
  });
  if (lod === 0) {
    interior(b, body, c, s.seat, look.rows ?? 2);
    for (const x of [-0.35, 0.2]) { const z = c.z0 - 0.02; b.tube([[x - 0.25, body.ty(x, z) + 0.04, z - 0.04], [x + 0.25, body.ty(x, z) + 0.06, z - 0.02]], 0.01, M.black, 4); }
  }
  look.extra?.(b, body);
  return body;
}

const sedanShell = (k: VehicleKind) => sh(k, {
  top: [[-2.4, 0.7], [-2.1, 0.8], [-1.0, 0.93], [0.5, 0.97], [1.7, 1.03], [2.4, 1.0]],
  bot: [[-2.4, 0.24], [-1.9, 0.2], [1.9, 0.21], [2.4, 0.3]],
  nose: [0.45, 0.72], tail: [0.35, 0.78],
  cab: { z0: -1.0, z1: -0.2, z2: 0.85, z3: 1.65, roof: 1.4, taper: 0.66, pillars: [0.35], g0: 1.3, g1: 0.8 },
});
const suvShell = (k: VehicleKind, o: Partial<Shell> = {}) => {
  const s = SPECS[k], e = s.l / 2;
  return sh(k, {
    top: [[-e, 0.95], [-e + 0.3, 1.04], [-1.05, 1.13], [1.0, 1.17], [e, 1.2]],
    bot: [[-e, 0.36], [-e + 0.5, 0.3], [e - 0.5, 0.3], [e, 0.4]],
    nose: [0.4, 0.76], tail: [0.3, 0.82], tuck: 0.06, flare: 0.025, clad: M.black, cladH: 0.14,
    cab: { z0: -1.08, z1: -0.4, z2: e - 0.55, z3: e - 0.12, roof: s.h - 0.06, taper: 0.72, pillars: [0.3, 1.25], g0: e - 0.4, g1: e - 0.7, drop: 0.02, bow: 0.1 },
    ...o,
  });
};

export const RED_A = lamp(0xff1010, L.emA), BLUE_B = lamp(0x1040ff, L.emB), RED_B = lamp(0xff1010, L.emB);

export function carLook(k: VehicleKind): CarLook | null {
  switch (k) {
    case 'taxi':
    case 'sedan': return { shell: sedanShell(k), head: [0.5, 0.95, 0.6, 0.71], grille: [0.46, 0.5, 0.68], tail: [0.45, 0.95, 0.84, 0.96], chrome: true,
      extra: (b) => { if (b.lod === 0) b.box(0, 1.43, 0.75, 0.05, 0.06, 0.16, M.gloss, 0.02); } };
    case 'hatchback': return { shell: sh(k, {
      top: [[-2.05, 0.72], [-1.8, 0.82], [-1.0, 0.95], [1.0, 1.02], [2.05, 1.05]],
      bot: [[-2.05, 0.25], [-1.7, 0.21], [1.7, 0.22], [2.05, 0.3]],
      nose: [0.4, 0.74], tail: [0.28, 0.8],
      cab: { z0: -1.02, z1: -0.25, z2: 1.45, z3: 1.92, roof: 1.44, taper: 0.7, pillars: [0.38], g0: 1.6, g1: 1.3, drop: 0.03 } }),
      head: [0.5, 0.95, 0.62, 0.73], grille: [0.44, 0.52, 0.68], tail: [0.55, 0.95, 0.86, 1.02],
      extra: (b) => b.box(0, 1.42, 1.55, 1.1, 0.04, 0.25, M.paint, 0.015) };
    case 'suv': return { shell: suvShell(k), head: [0.55, 0.95, 0.82, 0.94], grille: [0.5, 0.64, 0.92], tail: [0.55, 0.96, 0.98, 1.14], chrome: true,
      extra: (b) => { if (b.lod < 2) b.both((sd) => b.box(sd * 0.58, 1.72, 0.75, 0.04, 0.05, 1.9, M.alloy, 0.015)); } };
    case 'police': {
      const navy = solid(0x13294b, 0.38, 0.4, 1);
      return { shell: suvShell(k, { cuts: [-0.95, 1.27], side: (z) => (z > -0.95 && z < 1.27 ? null : navy) }),
        head: [0.55, 0.95, 0.84, 0.96], grille: [0.5, 0.66, 0.94], tail: [0.7, 0.96, 0.95, 1.18],
        extra: (b, body) => {
          lightBar(b, 1.75, 0.0, 1.25, RED_A, BLUE_B);
          const z = body.zf - 0.16;
          b.both((sd) => b.box(sd * 0.4, 0.7, z, 0.07, 0.6, 0.1, M.black, 0.02));
          b.box(0, 0.62, z, 1.2, 0.07, 0.07, M.black); b.box(0, 0.86, z, 0.85, 0.06, 0.07, M.black);
          if (b.lod === 2) return;
          b.box(-0.2, 0.8, body.zf - 0.09, 0.14, 0.04, 0.03, RED_A); b.box(0.2, 0.8, body.zf - 0.09, 0.14, 0.04, 0.03, BLUE_B);
          const d = decal('police', 768, 192, (g, w, h) => {
            g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
            g.fillStyle = '#e84a27'; g.fillRect(0, h - 26, w, 26);
            text(g, 'POLICE', w / 2, 70, 120, '#13294b', { maxW: w - 40, weight: '900' });
            text(g, 'UNIVERSITY OF ILLINOIS', w / 2, 145, 34, '#13294b', { maxW: w - 80 });
          });
          b.both((sd) => body.sidePatch(b, sd, -0.8, 1.0, 0.52, 0.97, M.paint, 0.016, d, 8, 3));
          body.endPatch(b, 1, -0.5, 0.5, 0.98, 1.12, M.white, 0.02, label('POLICE', '#fff', '#13294b', 384, 64), 6);
          if (b.lod === 0) { b.tube([[-1.02, 1.25, -0.95], [-0.95, 1.2, -0.95]], 0.07, M.chrome, 10); b.tube([[0.3, 1.75, 1.6], [0.3, 2.1, 1.65]], 0.008, M.black, 4); }
        } };
    }
    case 'pickup': return { shell: sh(k, {
      top: [[-2.9, 1.18], [-2.6, 1.26], [-1.4, 1.32], [0.8, 1.34], [2.9, 1.34]],
      bot: [[-2.9, 0.45], [-2.4, 0.4], [2.4, 0.42], [2.9, 0.5]],
      nose: [0.3, 0.84], tail: [0.12, 0.93], tuck: 0.05, flare: 0.03, crown: 0.03,
      bed: [0.85, 2.75, 0.92],
      cab: { z0: -1.45, z1: -0.85, z2: 0.62, z3: 0.75, roof: 1.87, taper: 0.78, pillars: [-0.05], g0: 0.62, g1: 0.55, drop: 0.01, bow: 0.08 } }),
      head: [0.6, 0.96, 0.98, 1.17], grille: [0.56, 0.74, 1.16], tail: [0.82, 0.98, 0.95, 1.3], chrome: true,
      extra: (b, body) => {
        b.box(0, 0.55, body.zr + 0.04, 1.9, 0.2, 0.2, M.chrome, 0.04);
        b.box(0, 0.56, body.zf - 0.03, 1.85, 0.22, 0.2, M.chrome, 0.05);
        if (b.lod < 2) b.both((sd) => b.box(sd * 0.98, 0.36, -0.2, 0.14, 0.05, 2.2, M.black));
      } };
    case 'van': return { shell: sh(k, {
      top: [[-2.8, 1.05], [-2.5, 1.15], [-1.95, 1.3], [2.8, 1.35]],
      bot: [[-2.8, 0.36], [-2.4, 0.32], [2.8, 0.38]],
      nose: [0.4, 0.8], tail: [0.12, 0.94], tuck: 0.04, clad: M.black, cladH: 0.18,
      cab: { z0: -2.0, z1: -1.35, z2: 2.62, z3: 2.72, roof: 2.4, taper: 0.86, pillars: [], g0: -0.8, g1: -0.8, doors: [-0.75], drop: 0.0, bow: 0.1, solidRear: true } }),
      head: [0.58, 0.96, 0.88, 1.04], grille: [0.54, 0.7, 1.02], tail: [0.84, 0.98, 0.8, 1.3], rows: 1,
      extra: (b, body) => {
        if (b.lod === 2) return;
        for (const x of [-0.42, 0.42]) b.box(x, 1.85, 2.79, 0.66, 0.5, 0.02, M.glass);
        b.box(0, 1.4, 2.8, 0.012, 1.7, 0.02, M.seam);
        b.box(0, 0.45, body.zr + 0.05, 1.95, 0.18, 0.16, M.black, 0.03);
      } };
    case 'sports': return { shell: sh(k, {
      top: [[-2.25, 0.55], [-1.9, 0.68], [-0.8, 0.8], [0.6, 0.86], [1.6, 0.92], [2.25, 0.9]],
      bot: [[-2.25, 0.16], [-1.8, 0.15], [1.8, 0.16], [2.25, 0.26]],
      plan: [[-2.25, 0.97], [-0.2, 0.95], [1.3, 1.0], [2.25, 0.98]],
      nose: [0.6, 0.62], tail: [0.35, 0.8], flare: 0.04, crown: 0.04, tuck: 0.1,
      cab: { z0: -0.75, z1: 0.0, z2: 0.6, z3: 1.75, roof: 1.2, taper: 0.6, pillars: [], g0: 1.05, g1: 0.55, roofMat: M.gloss, trim: M.gloss, bow: 0.14 } }),
      head: [0.5, 0.95, 0.47, 0.56], grille: [0.5, 0.24, 0.42], tail: [0.4, 0.95, 0.74, 0.84], tailBar: true, rows: 1,
      extra: (b, body) => {
        b.box(0, 1.08, 2.0, 1.7, 0.035, 0.3, M.gloss, 0.015);
        b.both((sd) => {
          b.box(sd * 0.5, 1.0, 1.98, 0.04, 0.16, 0.16, M.gloss);
          b.box(sd * 0.86, 1.07, 2.0, 0.03, 0.12, 0.34, M.gloss);
          if (b.lod < 2) { body.sidePatch(b, sd, 0.55, 0.88, 0.45, (z) => 0.6 + (z - 0.55) * 0.5, M.black, 0.012, undefined, 3, 2); body.sidePatch(b, sd, -0.9, 0.88, 0.15, 0.22, M.gloss, 0.03); }
        });
        b.box(0, 0.16, body.zf + 0.15, 1.6, 0.03, 0.4, M.gloss);
      } };
    default: return null;
  }
}
